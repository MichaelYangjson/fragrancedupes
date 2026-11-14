/**
 * Affiliate program economics. Edit to fit your pricing, then redeploy.
 *
 * Each approved affiliate has a per-order budget, a percentage of the price,
 * that they split between the buyer and themselves with their coupon codes:
 * the buyer gets `discountPercent` off, the affiliate earns
 * `budget − discountPercent` of the price as commission. Whatever the split,
 * the site keeps `100 − budget` percent, so AFFILIATE_BUDGET_MAX_PERCENT is
 * the most any order can give away.
 *
 * Commission is paid on the first payment of an order (one-time purchases and
 * the first period of a subscription), in the currency the buyer paid in.
 * Renewals earn nothing. A refunded order revokes its commission.
 */

export type AffiliateTier = {
  /** Default per-order budget, % of the price. */
  budgetPercent: number;
  /** Smallest buyer discount a coupon may give, %. */
  minDiscountPercent: number;
};

// Tiers are assigned by an admin at /admin/affiliates; new affiliates start at
// the first one. Add, rename or re-price them here (label keys:
// `affiliates.tier.<name>` in messages/{en,zh}.json).
export const AFFILIATE_TIERS: Record<string, AffiliateTier> = {
  starter: { budgetPercent: 20, minDiscountPercent: 5 },
  advanced: { budgetPercent: 30, minDiscountPercent: 10 },
  premium: { budgetPercent: 40, minDiscountPercent: 15 },
};

export const DEFAULT_AFFILIATE_TIER = 'starter';

/** Hard cap on any affiliate's budget, including admin overrides. */
export const AFFILIATE_BUDGET_MAX_PERCENT = 50;

/**
 * Smallest balance (minor units) that can be withdrawn, per currency.
 * Currencies not listed use `default`.
 */
export const AFFILIATE_MIN_WITHDRAW: Record<string, number> = {
  USD: 5000, // $50
  CNY: 30000, // ¥300
  default: 5000,
};

/** How long an invite link click is remembered before sign-up. */
export const AFFILIATE_INVITE_COOKIE = 'ivt';
export const AFFILIATE_INVITE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

/** Invite codes ride in URLs, so they are limited to URL-safe characters. */
export const AFFILIATE_INVITE_CODE_PATTERN = /^[A-Za-z0-9_-]{3,32}$/;

export function getAffiliateTier(role?: string | null): AffiliateTier {
  return (
    AFFILIATE_TIERS[role || DEFAULT_AFFILIATE_TIER] ||
    AFFILIATE_TIERS[DEFAULT_AFFILIATE_TIER]
  );
}

/** Effective budget % of an affiliate (admin override, else tier default). */
export function getAffiliateBudgetPercent(row: {
  budgetPercent?: number | null;
  role?: string | null;
}): number {
  const budget =
    row.budgetPercent && row.budgetPercent > 0
      ? row.budgetPercent
      : getAffiliateTier(row.role).budgetPercent;
  return Math.max(0, Math.min(budget, AFFILIATE_BUDGET_MAX_PERCENT));
}

/** Discount for a price at a percentage, in minor units (rounded down). */
export function percentOf(amount: number, percent: number): number {
  return Math.floor((Math.max(0, amount) * Math.max(0, percent)) / 100);
}
