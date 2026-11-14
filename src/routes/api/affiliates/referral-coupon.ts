import { createFileRoute } from '@tanstack/react-router';
import { getPricingReferralCoupon } from '@/server/affiliates';
import { userFeatureEnabled } from '@/server/user-features';

import { getAuth } from '@/core/auth';
import { respData } from '@/lib/resp';

/**
 * The coupon the pricing page should prefill: the recorded inviter's
 * (`locked`: checkout applies it unless the buyer enters another code) or
 * the clicked invite link's. `{ coupon: null }` when neither applies.
 */
async function GET({ request }: { request: Request }) {
  try {
    if (!(await userFeatureEnabled('affiliates_enabled')))
      return respData({ coupon: null });
    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    const coupon = await getPricingReferralCoupon(request, session?.user?.id);
    return respData({
      coupon: coupon
        ? {
            code: coupon.code,
            discount_percent: coupon.discountPercent,
            locked: coupon.locked,
          }
        : null,
    });
  } catch {
    return respData({ coupon: null });
  }
}

export const Route = createFileRoute('/api/affiliates/referral-coupon')({
  server: { handlers: { GET } },
});
