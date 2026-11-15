/**
 * Affiliate program rules.
 *
 * Kept deliberately simple. An affiliate earns cash: a percentage of the
 * buyer's FIRST payment (default 20%, at most 50%; an admin may give one
 * affiliate their own percent within the same cap). Renewals and later
 * payments earn nothing. A paid order belongs to the affiliate whose coupon
 * it used, else to the buyer's inviter.
 *
 * Coupons share the commission with the buyer: an affiliate sets what share
 * of their commission (0–100%) becomes the buyer's discount. With 20% and a
 * 30% share, a $1000 first purchase costs $940 and earns the affiliate $140.
 *
 * A refunded order revokes its reward. Cash waits `holdDays` before it can be
 * withdrawn (`affiliate_reward.available_at`), so a refund in that window is
 * revoked before any payout.
 */

/** The highest commission percent (the rule's, or one affiliate's own). */
export const AFFILIATE_MAX_COMMISSION_PERCENT = 50;

export type AffiliateRewardRule = {
  /** % of the buyer's first payment (an affiliate may have their own). */
  percent: number;
  /** Days after the payment before a cash reward can be withdrawn. */
  holdDays: number;
  /** Smallest withdrawable balance, minor units, by currency. */
  minWithdrawUsd: number;
  minWithdrawCny: number;
  /** URL parameter that carries an invite code (`?ref=<code>`). */
  inviteParam: string;
};

export const DEFAULT_AFFILIATE_REWARD_RULE: AffiliateRewardRule = {
  percent: 20,
  holdDays: 30,
  minWithdrawUsd: 5000, // $50
  minWithdrawCny: 30000, // ¥300
  inviteParam: 'ref',
};

/**
 * Invite parameter names an admin may choose: a letter, then letters,
 * digits, `_` or `-`. `utm_*` stays with UTM attribution.
 */
export function isValidInviteParam(name: string): boolean {
  return /^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(name) && !/^utm_/i.test(name);
}

/**
 * Words an affiliate's own invite or coupon code may not contain (setting
 * `affiliate_reserved_codes`, one per line), e.g. brand names. Compared
 * without case, `-` or `_`, so `Ship-Any2025` hits `shipany`.
 */
export function parseReservedInviteWords(text: string | undefined): string[] {
  const words = (text || '')
    .split(/\r?\n/)
    .map(normalizeInviteWord)
    .filter(Boolean);
  return [...new Set(words)].slice(0, 1000);
}

function normalizeInviteWord(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[-_\s]/g, '');
}

export function isReservedInviteCode(code: string, words: string[]): boolean {
  const normalized = normalizeInviteWord(code);
  return words.some((word) => normalized.includes(word));
}

/** Cookie that remembers an invite link click until sign-up. */
export const AFFILIATE_INVITE_COOKIE = 'ivt';
export const AFFILIATE_INVITE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

/** Invite codes ride in URLs, so they are limited to URL-safe characters. */
export const AFFILIATE_INVITE_CODE_PATTERN = /^[A-Za-z0-9_-]{3,32}$/;

function intSetting(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
  scale = 1
): number {
  if (value === undefined || value.trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * scale)));
}

/** The admin's reward settings, validated, with defaults for unset ones. */
export function getAffiliateRewardRule(
  configs: Record<string, string | undefined> | undefined
): AffiliateRewardRule {
  const c = configs || {};
  const d = DEFAULT_AFFILIATE_REWARD_RULE;
  return {
    percent: intSetting(
      c.affiliate_reward_percent,
      d.percent,
      0,
      AFFILIATE_MAX_COMMISSION_PERCENT
    ),
    holdDays: intSetting(c.affiliate_hold_days, d.holdDays, 0, 3650),
    minWithdrawUsd: intSetting(
      c.affiliate_min_withdraw_usd,
      d.minWithdrawUsd,
      0,
      100_000_000,
      100
    ),
    minWithdrawCny: intSetting(
      c.affiliate_min_withdraw_cny,
      d.minWithdrawCny,
      0,
      100_000_000,
      100
    ),
    inviteParam: isValidInviteParam((c.affiliate_invite_param || '').trim())
      ? c.affiliate_invite_param!.trim()
      : d.inviteParam,
  };
}

/** Effective commission percent for one affiliate (their own, else the rule's). */
export function getAffiliateCommissionPercent(
  row: { commissionPercent?: number | null } | null | undefined,
  rule: AffiliateRewardRule
): number {
  const own = row?.commissionPercent;
  return Math.min(
    own && own > 0 ? own : rule.percent,
    AFFILIATE_MAX_COMMISSION_PERCENT
  );
}

/**
 * The buyer's discount from a coupon, in minor units: `sharePercent` of the
 * affiliate's commission on `amount` (the price before the discount).
 */
export function couponDiscountFor(
  amount: number,
  commissionPercent: number,
  sharePercent: number
): number {
  const share = Math.min(Math.max(sharePercent, 0), 100);
  return Math.floor((Math.max(0, amount) * commissionPercent * share) / 10_000);
}

/** Smallest withdrawable balance for a currency (others use USD's). */
export function minWithdrawFor(
  rule: AffiliateRewardRule,
  currency: string
): number {
  return currency.toUpperCase() === 'CNY'
    ? rule.minWithdrawCny
    : rule.minWithdrawUsd;
}

/** When a cash reward earned at `now` becomes withdrawable (null = now). */
export function rewardAvailableAt(
  rule: AffiliateRewardRule,
  now = new Date()
): Date | null {
  return rule.holdDays > 0
    ? new Date(now.getTime() + rule.holdDays * 86_400_000)
    : null;
}

/** A percentage of an amount in minor units (rounded down). */
export function percentOf(amount: number, percent: number): number {
  return Math.floor((Math.max(0, amount) * Math.max(0, percent)) / 100);
}
