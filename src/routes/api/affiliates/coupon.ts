import { createFileRoute } from '@tanstack/react-router';
import { couponErrorMessage } from '@/server/affiliates';
import { userFeatureEnabled } from '@/server/user-features';

import { getAuth } from '@/core/auth';
import { validateCouponForPurchase } from '@/modules/affiliates/service';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respErr } from '@/lib/resp';

// Public coupon check for the pricing page (before sign-in too). Returns only
// the buyer's discount, never the owner or the commission split. Checkout
// validates again.
async function GET({ request }: { request: Request }) {
  const limited = enforceMinIntervalRateLimit(request, {
    intervalMs: 1000,
    keyPrefix: 'coupon-validate',
  });
  if (limited) return limited;

  try {
    if (!(await userFeatureEnabled('affiliates_enabled')))
      return respErr('Invalid coupon code');
    const code = (new URL(request.url).searchParams.get('code') || '').trim();
    if (!code || code.length > 64) return respErr('Invalid coupon code');

    const session = await getAuth().api.getSession({
      headers: request.headers,
    });
    const result = await validateCouponForPurchase({
      couponCode: code,
      buyerUserId: session?.user?.id,
    });
    if (!result.ok) return respErr(couponErrorMessage(result.error));
    return respData({
      code: result.couponCode,
      discount_percent: result.discountPercent,
    });
  } catch {
    return respErr('Invalid coupon code');
  }
}

export const Route = createFileRoute('/api/affiliates/coupon')({
  server: { handlers: { GET } },
});
