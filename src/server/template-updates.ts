import { authenticateAdmin, canOperate } from '@/server/admin/auth';
import { adminErrorResponse } from '@/server/admin/execute';
import { AdminError } from '@/server/admin/types';

import { envConfigs } from '@/config';
import {
  TEMPLATE_NAME,
  TEMPLATE_UPDATES_API,
  TEMPLATE_VERSION,
} from '@/config/template';
import { respData } from '@/lib/resp';
import { baseLocale, locales } from '@/paraglide/runtime.js';

export type TemplateUpdate = {
  version: string;
  title: string;
  date: string;
  url: string;
};

const CACHE_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const MAX_ITEMS = 100;

// Per-locale cache (per process / Worker isolate). The release list changes
// a few times a month, so an hour is plenty.
const cache = new Map<string, { at: number; items: TemplateUpdate[] }>();

function appHost(): string {
  try {
    return new URL(envConfigs.app_url).host || 'unknown';
  } catch {
    return 'unknown';
  }
}

function withUtm(link: URL): URL {
  link.searchParams.set('utm_source', appHost());
  link.searchParams.set('utm_medium', 'admin');
  link.searchParams.set('utm_campaign', 'template_updates');
  return link;
}

/** The full changelog page on the ShipAny site, in the admin's language. */
function changelogUrl(locale: string): string {
  const prefix = locale === baseLocale ? '' : `/${locale}`;
  const link = new URL(`${prefix}/updates`, TEMPLATE_UPDATES_API);
  link.searchParams.set('template', TEMPLATE_NAME);
  return withUtm(link).toString();
}

/**
 * Keep only well-formed items, and only links back to the updates site
 * itself, tagged so the site can see where the visit came from.
 */
function sanitize(raw: unknown): TemplateUpdate[] {
  const items = (raw as { data?: { items?: unknown } })?.data?.items;
  if (!Array.isArray(items)) throw new Error('Unexpected response');
  const origin = new URL(TEMPLATE_UPDATES_API).origin;
  const out: TemplateUpdate[] = [];
  for (const item of items.slice(0, MAX_ITEMS)) {
    const { version, title, date, url } = (item ?? {}) as Record<
      string,
      unknown
    >;
    if (
      typeof version !== 'string' ||
      !/^[0-9A-Za-z.+-]{1,32}$/.test(version) ||
      typeof title !== 'string' ||
      typeof date !== 'string' ||
      typeof url !== 'string'
    )
      continue;
    let link: URL;
    try {
      link = new URL(url);
    } catch {
      continue;
    }
    if (link.origin !== origin) continue;
    out.push({
      version,
      title: title.slice(0, 200),
      date: date.slice(0, 10),
      url: withUtm(link).toString(),
    });
  }
  return out;
}

export async function fetchUpdates(locale: string): Promise<TemplateUpdate[]> {
  const hit = cache.get(locale);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.items;
  const api = new URL(TEMPLATE_UPDATES_API);
  api.searchParams.set('template', TEMPLATE_NAME);
  api.searchParams.set('locale', locale);
  const res = await fetch(api, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const items = sanitize(await res.json());
  cache.set(locale, { at: Date.now(), items });
  return items;
}

/** GET /api/admin/template-updates?locale=zh — admins only. */
export async function getTemplateUpdates(request: Request) {
  try {
    const actor = await authenticateAdmin(request);
    if (!canOperate(actor, 'admin.*')) throw new AdminError('Forbidden', 403);
    const requested = new URL(request.url).searchParams.get('locale') || '';
    const locale = (locales as readonly string[]).includes(requested)
      ? requested
      : baseLocale;
    let items: TemplateUpdate[] = [];
    let error = false;
    try {
      items = await fetchUpdates(locale);
    } catch {
      error = true; // the site is unreachable: the page links to it instead
    }
    return respData({
      template: TEMPLATE_NAME,
      current: TEMPLATE_VERSION,
      changelogUrl: changelogUrl(locale),
      items,
      error,
    });
  } catch (e) {
    return adminErrorResponse(e);
  }
}
