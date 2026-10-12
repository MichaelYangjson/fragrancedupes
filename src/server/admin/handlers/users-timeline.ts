import { and, asc, desc, eq, gte, isNotNull, lte, ne } from 'drizzle-orm';

import { db } from '@/core/db';
import {
  aiTask,
  credit,
  order,
  subscription,
  ticket,
  user,
} from '@/config/db/schema';
import { respData, respErr } from '@/lib/resp';

import type { AdminHandlerContext } from '../types';

/**
 * A user's activity timeline, assembled from the records the app already
 * keeps (sign-up, orders, subscriptions, credits, AI tasks, tickets). No event
 * table: every project gets its full history on upgrade.
 *
 * Order: `order=asc` (oldest first, reads as the user's journey) or `desc`
 * (default, newest first). Events sort by (at, key) in that direction.
 * Paging: `cursor` is the last event's `<ms>~<key>`; each source is read from
 * that time onward and the merge drops anything not strictly past the cursor.
 */

export type TimelineKind =
  | 'signup'
  | 'order_created'
  | 'order_paid'
  | 'order_failed'
  | 'order_refunded'
  | 'subscription_started'
  | 'subscription_canceled'
  | 'credits_granted'
  | 'credits_consumed'
  | 'task_created'
  | 'task_succeeded'
  | 'task_failed'
  | 'ticket_opened';

export interface TimelineEvent {
  key: string;
  at: string;
  kind: TimelineKind;
  /** Plain-data detail; the UI formats it. */
  detail: Record<string, string | number | null>;
  /** Admin page to open for this record, when there is one. */
  ref?: { type: 'order' | 'ticket'; id: string };
}

const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 50;

function parseCursor(raw: string | null): { at: Date; key: string } | null {
  if (!raw) return null;
  const sep = raw.indexOf('~');
  const ms = Number(raw.slice(0, sep));
  if (sep < 0 || !Number.isFinite(ms) || ms <= 0) return null;
  return { at: new Date(ms), key: raw.slice(sep + 1) };
}

const toDate = (v: unknown) => (v instanceof Date ? v : new Date(v as any));

export async function GET({ request }: AdminHandlerContext) {
  try {
    const url = new URL(request.url);
    const userId = url.searchParams.get('userId');
    if (!userId) return respErr('Missing userId');
    const limit = Math.min(
      Math.max(Number(url.searchParams.get('limit')) || DEFAULT_LIMIT, 1),
      MAX_LIMIT
    );
    const ascending = url.searchParams.get('order') === 'asc';
    const cursor = parseCursor(url.searchParams.get('cursor'));
    const from = (col: any) =>
      cursor ? (ascending ? gte : lte)(col, cursor.at) : undefined;
    const by = (col: any) => (ascending ? asc(col) : desc(col));

    const [
      [profile],
      ordersCreated,
      ordersPaid,
      ordersFailed,
      ordersRefunded,
      subsStarted,
      subsCanceled,
      credits,
      tasksCreated,
      tasksFinished,
      tickets,
    ] = await Promise.all([
      db()
        .select({
          id: user.id,
          createdAt: user.createdAt,
          utmSource: user.utmSource,
          referrer: user.referrer,
          country: user.country,
        })
        .from(user)
        .where(and(eq(user.id, userId), from(user.createdAt)))
        .limit(1),
      db()
        .select({
          id: order.id,
          orderNo: order.orderNo,
          at: order.createdAt,
          amount: order.amount,
          currency: order.currency,
          provider: order.paymentProvider,
          product: order.productName,
          plan: order.planName,
          paymentType: order.paymentType,
        })
        .from(order)
        .where(and(eq(order.userId, userId), from(order.createdAt)))
        .orderBy(by(order.createdAt))
        .limit(limit),
      db()
        .select({
          id: order.id,
          orderNo: order.orderNo,
          at: order.paidAt,
          amount: order.paymentAmount,
          orderAmount: order.amount,
          currency: order.paymentCurrency,
          orderCurrency: order.currency,
          provider: order.paymentProvider,
          product: order.productName,
        })
        .from(order)
        .where(
          and(
            eq(order.userId, userId),
            isNotNull(order.paidAt),
            from(order.paidAt)
          )
        )
        .orderBy(by(order.paidAt))
        .limit(limit),
      db()
        .select({
          id: order.id,
          orderNo: order.orderNo,
          at: order.updatedAt,
          product: order.productName,
        })
        .from(order)
        .where(
          and(
            eq(order.userId, userId),
            eq(order.status, 'failed'),
            from(order.updatedAt)
          )
        )
        .orderBy(by(order.updatedAt))
        .limit(limit),
      db()
        .select({
          id: order.id,
          orderNo: order.orderNo,
          at: order.refundedAt,
          amount: order.refundAmount,
          currency: order.currency,
        })
        .from(order)
        .where(
          and(
            eq(order.userId, userId),
            isNotNull(order.refundedAt),
            from(order.refundedAt)
          )
        )
        .orderBy(by(order.refundedAt))
        .limit(limit),
      db()
        .select({
          id: subscription.id,
          at: subscription.createdAt,
          plan: subscription.planName,
          product: subscription.productName,
          interval: subscription.interval,
          amount: subscription.amount,
          currency: subscription.currency,
        })
        .from(subscription)
        .where(
          and(eq(subscription.userId, userId), from(subscription.createdAt))
        )
        .orderBy(by(subscription.createdAt))
        .limit(limit),
      db()
        .select({
          id: subscription.id,
          at: subscription.canceledAt,
          plan: subscription.planName,
          reason: subscription.canceledReason,
        })
        .from(subscription)
        .where(
          and(
            eq(subscription.userId, userId),
            isNotNull(subscription.canceledAt),
            from(subscription.canceledAt)
          )
        )
        .orderBy(by(subscription.canceledAt))
        .limit(limit),
      db()
        .select({
          id: credit.id,
          at: credit.createdAt,
          type: credit.transactionType,
          scene: credit.transactionScene,
          credits: credit.credits,
          description: credit.description,
          orderNo: credit.orderNo,
        })
        .from(credit)
        .where(
          and(
            eq(credit.userId, userId),
            ne(credit.status, 'deleted'),
            from(credit.createdAt)
          )
        )
        .orderBy(by(credit.createdAt))
        .limit(limit),
      db()
        .select({
          id: aiTask.id,
          at: aiTask.createdAt,
          mediaType: aiTask.mediaType,
          model: aiTask.model,
          cost: aiTask.costCredits,
        })
        .from(aiTask)
        .where(and(eq(aiTask.userId, userId), from(aiTask.createdAt)))
        .orderBy(by(aiTask.createdAt))
        .limit(limit),
      db()
        .select({
          id: aiTask.id,
          at: aiTask.updatedAt,
          status: aiTask.status,
          mediaType: aiTask.mediaType,
          model: aiTask.model,
        })
        .from(aiTask)
        .where(
          and(
            eq(aiTask.userId, userId),
            ne(aiTask.status, 'pending'),
            ne(aiTask.status, 'processing'),
            from(aiTask.updatedAt)
          )
        )
        .orderBy(by(aiTask.updatedAt))
        .limit(limit),
      db()
        .select({ id: ticket.id, at: ticket.createdAt, title: ticket.title })
        .from(ticket)
        .where(and(eq(ticket.userId, userId), from(ticket.createdAt)))
        .orderBy(by(ticket.createdAt))
        .limit(limit),
    ]);

    const events: TimelineEvent[] = [];
    const push = (
      kind: TimelineKind,
      id: string,
      at: unknown,
      detail: TimelineEvent['detail'],
      ref?: TimelineEvent['ref']
    ) => {
      if (!at) return;
      events.push({
        key: `${kind}:${id}`,
        at: toDate(at).toISOString(),
        kind,
        detail,
        ref,
      });
    };

    if (profile)
      push('signup', profile.id, profile.createdAt, {
        source: profile.utmSource || null,
        referrer: profile.referrer || null,
        country: profile.country || null,
      });
    for (const o of ordersCreated)
      push(
        'order_created',
        o.id,
        o.at,
        {
          orderNo: o.orderNo,
          product: o.product || o.plan || null,
          amount: o.amount,
          currency: o.currency,
          provider: o.provider,
          paymentType: o.paymentType,
        },
        { type: 'order', id: o.orderNo }
      );
    for (const o of ordersPaid)
      push(
        'order_paid',
        o.id,
        o.at,
        {
          orderNo: o.orderNo,
          product: o.product || null,
          amount: o.amount ?? o.orderAmount,
          currency: o.currency || o.orderCurrency,
          provider: o.provider,
        },
        { type: 'order', id: o.orderNo }
      );
    for (const o of ordersFailed)
      push(
        'order_failed',
        o.id,
        o.at,
        { orderNo: o.orderNo, product: o.product || null },
        { type: 'order', id: o.orderNo }
      );
    for (const o of ordersRefunded)
      push(
        'order_refunded',
        o.id,
        o.at,
        { orderNo: o.orderNo, amount: o.amount, currency: o.currency },
        { type: 'order', id: o.orderNo }
      );
    for (const s of subsStarted)
      push('subscription_started', s.id, s.at, {
        product: s.plan || s.product || null,
        interval: s.interval,
        amount: s.amount,
        currency: s.currency,
      });
    for (const s of subsCanceled)
      push('subscription_canceled', s.id, s.at, {
        product: s.plan || null,
        reason: s.reason || null,
      });
    for (const c of credits)
      push(
        c.type === 'consume' ? 'credits_consumed' : 'credits_granted',
        c.id,
        c.at,
        {
          credits: Math.abs(c.credits),
          scene: c.scene || null,
          description: c.description || null,
          orderNo: c.orderNo || null,
        }
      );
    for (const t of tasksCreated)
      push('task_created', t.id, t.at, {
        mediaType: t.mediaType,
        model: t.model,
        cost: t.cost,
      });
    for (const t of tasksFinished)
      push(
        t.status === 'success' ? 'task_succeeded' : 'task_failed',
        t.id,
        t.at,
        { mediaType: t.mediaType, model: t.model, status: t.status }
      );
    for (const t of tickets)
      push(
        'ticket_opened',
        t.id,
        t.at,
        { title: t.title },
        {
          type: 'ticket',
          id: t.id,
        }
      );

    // Negative when `a` comes first in the requested order.
    const compare = (
      a: readonly [number, string],
      b: readonly [number, string]
    ) => {
      const c = a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
      return ascending ? c : -c;
    };
    const sortKey = (e: { at: string; key: string }) =>
      [new Date(e.at).getTime(), e.key] as const;
    const page = events
      .filter(
        (e) =>
          !cursor || compare([cursor.at.getTime(), cursor.key], sortKey(e)) < 0
      )
      .sort((a, b) => compare(sortKey(a), sortKey(b)))
      .slice(0, limit);

    // Every source returned up to `limit` rows, so the merged page is exact.
    // A full page may have more behind it; a short one is the end.
    const last = page[page.length - 1];
    return respData({
      items: page,
      nextCursor:
        page.length === limit && last
          ? `${new Date(last.at).getTime()}~${last.key}`
          : null,
    });
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}
