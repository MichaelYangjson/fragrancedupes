/**
 * Affiliate program rules.
 *
 * What an affiliate earns is set by an admin at Settings → Users → Affiliates
 * (read with `getAffiliateRewardRule(configs)`); the defaults below apply
 * until those settings are saved. A paid order belongs to an affiliate when
 * the buyer used their coupon code, or signed up through their invite link.
 *
 * - Mode: cash as a percentage of the amount paid, cash as a fixed amount per
 *   payment, or credits granted to the affiliate's account.
 * - Scope: the buyer's first payment only, every payment (subscription
 *   renewals included), or the first N payments.
 * - Coupons are a separate discount for the buyer (up to the max percent);
 *   they don't change the affiliate's reward.
 * - A refunded order revokes its reward (credits are taken back as far as
 *   they are unspent).
 * - Cash rewards wait `holdDays` before they can be withdrawn, so a refund
 *   or chargeback in that window is revoked before any payout. Each reward
 *   keeps the hold it was earned with (`affiliate_reward.available_at`).
 */

export const AFFILIATE_REWARD_MODES = [
  'cash_percent',
  'cash_fixed',
  'credits',
] as const;
export type AffiliateRewardMode = (typeof AFFILIATE_REWARD_MODES)[number];

export const AFFILIATE_REWARD_SCOPES = ['first', 'every', 'first_n'] as const;
export type AffiliateRewardScope = (typeof AFFILIATE_REWARD_SCOPES)[number];

export type AffiliateRewardRule = {
  mode: AffiliateRewardMode;
  /** cash_percent: % of the amount paid (an affiliate may have their own). */
  percent: number;
  /** cash_fixed: per payment, minor units, by order currency. */
  fixedUsd: number;
  fixedCny: number;
  /** credits: per payment, and how long they last (0 = never expire). */
  credits: number;
  creditsValidDays: number;
  scope: AffiliateRewardScope;
  /** first_n: how many of the buyer's payments earn. */
  times: number;
  /** Largest buyer discount an affiliate's coupon may give, %. */
  couponMaxPercent: number;
  /** Days after the payment before a cash reward can be withdrawn. */
  holdDays: number;
  /** Smallest withdrawable balance, minor units, by currency. */
  minWithdrawUsd: number;
  minWithdrawCny: number;
  /** URL parameter that carries an invite code (`?ref=<code>`). */
  inviteParam: string;
};

export const DEFAULT_AFFILIATE_REWARD_RULE: AffiliateRewardRule = {
  mode: 'cash_percent',
  percent: 20,
  fixedUsd: 500, // $5
  fixedCny: 3000, // ¥30
  credits: 1000,
  creditsValidDays: 0,
  scope: 'first',
  times: 3,
  couponMaxPercent: 10,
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
  const mode = (AFFILIATE_REWARD_MODES as readonly string[]).includes(
    c.affiliate_reward_mode || ''
  )
    ? (c.affiliate_reward_mode as AffiliateRewardMode)
    : d.mode;
  const scope = (AFFILIATE_REWARD_SCOPES as readonly string[]).includes(
    c.affiliate_reward_scope || ''
  )
    ? (c.affiliate_reward_scope as AffiliateRewardScope)
    : d.scope;
  return {
    mode,
    percent: intSetting(c.affiliate_reward_percent, d.percent, 0, 100),
    // Entered in major units (5 = $5); stored as minor units.
    fixedUsd: intSetting(
      c.affiliate_reward_fixed_usd,
      d.fixedUsd,
      0,
      100_000_000,
      100
    ),
    fixedCny: intSetting(
      c.affiliate_reward_fixed_cny,
      d.fixedCny,
      0,
      100_000_000,
      100
    ),
    credits: intSetting(c.affiliate_reward_credits, d.credits, 0, 100_000_000),
    creditsValidDays: intSetting(
      c.affiliate_reward_credits_valid_days,
      d.creditsValidDays,
      0,
      36_500
    ),
    scope,
    times: intSetting(c.affiliate_reward_times, d.times, 1, 1000),
    couponMaxPercent: intSetting(
      c.affiliate_coupon_max_percent,
      d.couponMaxPercent,
      0,
      90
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

/** Effective cash percent for one affiliate (their own, else the rule's). */
export function getAffiliateCommissionPercent(
  row: { commissionPercent?: number | null } | null | undefined,
  rule: AffiliateRewardRule
): number {
  const own = row?.commissionPercent;
  return own && own > 0 ? Math.min(own, 100) : rule.percent;
}

/** Whether the buyer's payment number `prior + 1` earns a reward. */
export function paymentEarnsReward(
  rule: AffiliateRewardRule,
  priorPayments: number
): boolean {
  if (rule.scope === 'every') return true;
  if (rule.scope === 'first_n') return priorPayments < rule.times;
  return priorPayments === 0;
}

/** Fixed cash reward for an order currency (other currencies use USD's). */
export function fixedRewardFor(
  rule: AffiliateRewardRule,
  currency: string
): number {
  return currency.toUpperCase() === 'CNY' ? rule.fixedCny : rule.fixedUsd;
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
