import { getAuth } from '@/core/auth';
import {
  AFFILIATE_INVITE_CODE_PATTERN,
  AFFILIATE_INVITE_COOKIE,
  couponDiscountFor,
  getAffiliateRewardRule,
} from '@/config/affiliates';
import { isUserFeatureOn } from '@/config/user-features';
import {
  findAffiliateUserByInviteCode,
  getInviteLinkCouponForPurchase,
  getReferralCouponForPurchase,
  isAffiliateApproved,
  validateCouponForPurchase,
  type CouponValidation,
} from '@/modules/affiliates/service';
import { getAllConfigs } from '@/modules/config/service';
import { getCookieFromHeader } from '@/lib/cookie';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respErr } from '@/lib/resp';

import { userFeatureEnabled } from './user-features';

/**
 * Providers that charge exactly the amount we send. Creem charges the price
 * set on its own product, so an in-house discount can't apply there.
 */
const FIXED_PRICE_PROVIDERS = new Set(['creem']);

/** The invite code a visitor clicked (cookie set by src/server.ts), if valid. */
export function inviteCodeFromRequest(request: Request): string {
  let value =
    getCookieFromHeader(
      request.headers.get('cookie'),
      AFFILIATE_INVITE_COOKIE
    ) || '';
  try {
    value = decodeURIComponent(value);
  } catch {
    return '';
  }
  return AFFILIATE_INVITE_CODE_PATTERN.test(value) ? value : '';
}

/**
 * The URL parameter that carries an invite code (admin setting, default
 * `ref`), or null while the program is off.
 */
export async function activeInviteParam(): Promise<string | null> {
  try {
    const configs = await getAllConfigs();
    if (!isUserFeatureOn(configs, 'affiliates_enabled')) return null;
    return getAffiliateRewardRule(configs).inviteParam;
  } catch {
    return null;
  }
}

/**
 * Whether a visitor's `?<param>=<code>` is a real invite: an approved
 * affiliate's code. Other values (e.g. `?ref=producthunt`) must not replace
 * an invite the visitor already clicked.
 */
export async function isLiveInviteCode(code: string): Promise<boolean> {
  if (!AFFILIATE_INVITE_CODE_PATTERN.test(code)) return false;
  try {
    return isAffiliateApproved(await findAffiliateUserByInviteCode(code));
  } catch {
    return false;
  }
}

export function couponErrorMessage(error?: string) {
  if (error === 'own_code') return 'Cannot use your own coupon';
  if (error === 'first_payment_only')
    return 'Coupons apply to your first purchase only';
  if (error === 'one_time_only')
    return 'Coupons apply to one-time purchases only';
  return 'Invalid coupon code';
}

/**
 * The affiliate discount for a checkout. A code the buyer entered wins;
 * without one, a buyer invited by an affiliate gets their inviter's coupon.
 * An entered code that doesn't validate is an error (never silently charge
 * the full price); a missing referral coupon is not.
 *
 * Only a first payment earns a commission, so only it gets a discount, and
 * only on a one-time purchase: a subscription's discount would carry into
 * renewals that earn nothing.
 */
export async function resolveCheckoutDiscount(params: {
  couponCode?: unknown;
  userId: string;
  providerKey: string;
  amount: number;
  currency: string;
  productType?: string;
}): Promise<
  | { discount?: { code: string; amount: number; currency: string } }
  | { error: string }
> {
  const entered =
    typeof params.couponCode === 'string' ? params.couponCode.trim() : '';
  if (FIXED_PRICE_PROVIDERS.has(params.providerKey)) {
    return entered
      ? { error: 'Coupons are not available with this payment method' }
      : {};
  }
  if (params.productType === 'subscription') {
    return entered ? { error: couponErrorMessage('one_time_only') } : {};
  }

  let validation: CouponValidation | null;
  if (entered) {
    validation = await validateCouponForPurchase({
      couponCode: entered,
      buyerUserId: params.userId,
    });
    if (!validation.ok) return { error: couponErrorMessage(validation.error) };
  } else {
    validation = await getReferralCouponForPurchase({
      buyerUserId: params.userId,
    });
  }
  if (!validation?.ok) return {};

  const amount = couponDiscountFor(
    params.amount,
    validation.commissionPercent,
    validation.sharePercent
  );
  // Never discount to nothing: providers reject a zero charge.
  if (amount <= 0 || amount >= params.amount) return {};
  return {
    discount: {
      code: validation.couponCode,
      amount,
      currency: params.currency.toLowerCase(),
    },
  };
}

/**
 * The coupon the pricing page should show: the recorded inviter's (locked:
 * checkout applies it anyway) or the clicked invite link's (a prefill).
 */
export async function getPricingReferralCoupon(
  request: Request,
  buyerUserId?: string
) {
  const referral = buyerUserId
    ? await getReferralCouponForPurchase({ buyerUserId })
    : null;
  if (referral)
    return {
      code: referral.couponCode,
      discountPercent: referral.discountPercent,
      locked: true,
    };
  const inviteCode = inviteCodeFromRequest(request);
  const fromLink = inviteCode
    ? await getInviteLinkCouponForPurchase({ inviteCode, buyerUserId })
    : null;
  return fromLink
    ? {
        code: fromLink.couponCode,
        discountPercent: fromLink.discountPercent,
        locked: false,
      }
    : null;
}

/**
 * Common gate for /api/affiliates/* user routes: the program is on and the
 * caller is signed in. Returns the user, or the error response to send.
 */
export async function affiliateRouteUser(
  request: Request,
  { rateLimitMs }: { rateLimitMs?: number } = {}
): Promise<
  { user: { id: string; email: string; name: string } } | { response: Response }
> {
  if (rateLimitMs) {
    const limited = enforceMinIntervalRateLimit(request, {
      intervalMs: rateLimitMs,
      keyPrefix: 'affiliates',
    });
    if (limited) return { response: limited };
  }
  if (!(await userFeatureEnabled('affiliates_enabled')))
    return { response: respErr('Affiliate program is not available') };
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session?.user) return { response: respErr('Unauthorized') };
  if (rateLimitMs) {
    const limited = enforceMinIntervalRateLimit(request, {
      intervalMs: rateLimitMs,
      keyPrefix: 'affiliates',
      extraKey: session.user.id,
    });
    if (limited) return { response: limited };
  }
  return { user: session.user };
}
