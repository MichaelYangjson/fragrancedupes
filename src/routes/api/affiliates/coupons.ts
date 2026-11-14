import { createFileRoute } from '@tanstack/react-router';
import { affiliateRouteUser } from '@/server/affiliates';

import {
  getAffiliateBudgetPercent,
  getAffiliateTier,
} from '@/config/affiliates';
import {
  createCoupon,
  deleteCoupon,
  findAffiliateUserByUserId,
  isAffiliateApproved,
  listAffiliateCoupons,
  setDefaultCoupon,
  updateCoupon,
} from '@/modules/affiliates/service';
import { respData, respErr } from '@/lib/resp';

/** The affiliate's coupon codes and the budget they split. */
async function GET({ request }: { request: Request }) {
  const gate = await affiliateRouteUser(request);
  if ('response' in gate) return gate.response;
  try {
    const [affiliate, coupons] = await Promise.all([
      findAffiliateUserByUserId(gate.user.id),
      listAffiliateCoupons({ userId: gate.user.id }),
    ]);
    return respData({
      affiliate: affiliate
        ? {
            role: affiliate.role,
            approved: isAffiliateApproved(affiliate),
            budgetPercent: getAffiliateBudgetPercent(affiliate),
            minDiscountPercent: getAffiliateTier(affiliate.role)
              .minDiscountPercent,
          }
        : null,
      coupons,
    });
  } catch (error) {
    console.error('list coupons failed', error);
    return respErr('Internal error');
  }
}

async function POST({ request }: { request: Request }) {
  const gate = await affiliateRouteUser(request, { rateLimitMs: 500 });
  if ('response' in gate) return gate.response;
  try {
    const body = await request.json().catch(() => ({}));
    const result = await createCoupon({
      userId: gate.user.id,
      couponCode: String(body.couponCode || ''),
      discountPercent: Number(body.discountPercent),
    });
    if (!result.ok) return respErr(result.error || 'save_failed');
    return respData({ ok: true });
  } catch (error) {
    console.error('create coupon failed', error);
    return respErr('Internal error');
  }
}

/** Edit a coupon's code/split, or `setDefault: true`. */
async function PUT({ request }: { request: Request }) {
  const gate = await affiliateRouteUser(request, { rateLimitMs: 500 });
  if ('response' in gate) return gate.response;
  try {
    const body = await request.json().catch(() => ({}));
    const couponId = String(body.id || '');
    if (!couponId) return respErr('id_required');
    const result = body.setDefault
      ? await setDefaultCoupon({ userId: gate.user.id, couponId })
      : await updateCoupon({
          userId: gate.user.id,
          couponId,
          couponCode: String(body.couponCode || ''),
          discountPercent: Number(body.discountPercent),
        });
    if (!result.ok) return respErr(result.error || 'save_failed');
    return respData({ ok: true });
  } catch (error) {
    console.error('update coupon failed', error);
    return respErr('Internal error');
  }
}

async function DELETE({ request }: { request: Request }) {
  const gate = await affiliateRouteUser(request, { rateLimitMs: 500 });
  if ('response' in gate) return gate.response;
  try {
    const couponId = new URL(request.url).searchParams.get('id') || '';
    if (!couponId) return respErr('id_required');
    const result = await deleteCoupon({ userId: gate.user.id, couponId });
    if (!result.ok) return respErr(result.error || 'delete_failed');
    return respData({ ok: true });
  } catch (error) {
    console.error('delete coupon failed', error);
    return respErr('Internal error');
  }
}

export const Route = createFileRoute('/api/affiliates/coupons')({
  server: { handlers: { GET, POST, PUT, DELETE } },
});
