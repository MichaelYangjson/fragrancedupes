import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { and, eq } from 'drizzle-orm';

// Isolated SQLite database; no application modules load before the env is set.
const directory = await mkdtemp(join(tmpdir(), 'shipany-affiliates-test-'));
Object.assign(process.env, {
  DATABASE_PROVIDER: 'sqlite',
  DATABASE_URL: `file:${directory}/test.db`,
  AUTH_SECRET: 'isolated-affiliates-test-secret-not-a-real-credential',
  NODE_ENV: 'test',
  VITE_APP_URL: 'http://localhost:3000',
});
execFileSync(
  process.execPath,
  [
    'node_modules/drizzle-kit/bin.cjs',
    'push',
    '--dialect=sqlite',
    '--schema=./src/config/db/schema.sqlite.ts',
    `--url=${process.env.DATABASE_URL}`,
    '--force',
  ],
  { stdio: 'pipe', env: process.env }
);

const { db } = await import('../src/core/db');
const schema = await import('../src/config/db/schema');
const { settleCheckoutOrder, refundOrder } =
  await import('../src/modules/payment/service');
const { saveConfigs } = await import('../src/modules/config/service');
const affiliates = await import('../src/modules/affiliates/service');

const {
  affiliateInvite,
  affiliateReward,
  affiliateWithdraw,
  credit,
  order,
  user,
} = schema;

after(async () => {
  await rm(directory, { recursive: true, force: true });
});

// aff: an approved affiliate. pending: an affiliate still under review.
before(async () => {
  await db()
    .insert(user)
    .values(
      ['aff', 'pending', 'b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7'].map(
        (id) => ({ id, name: id, email: `${id}@example.test` })
      )
    );
  await affiliates.applyAffiliate({
    userId: 'aff',
    userEmail: 'aff@example.test',
    reason: 'blog',
    autoApprove: true,
  });
  await affiliates.applyAffiliate({
    userId: 'pending',
    userEmail: 'pending@example.test',
    reason: 'blog',
  });
});

/** Admin settings → reward rule. Unset keys fall back to the defaults. */
async function setRule(values: Record<string, string>) {
  await saveConfigs({
    affiliates_enabled: 'true',
    affiliate_reward_mode: '',
    affiliate_reward_percent: '',
    affiliate_reward_fixed_usd: '',
    affiliate_reward_fixed_cny: '',
    affiliate_reward_credits: '',
    affiliate_reward_credits_valid_days: '',
    affiliate_reward_scope: '',
    affiliate_reward_times: '',
    affiliate_coupon_max_percent: '',
    affiliate_min_withdraw_usd: '',
    affiliate_min_withdraw_cny: '',
    // No hold unless a test sets one, so balances move at once.
    affiliate_hold_days: '0',
    ...values,
  });
}

async function invite(buyer: string) {
  const [link] = await affiliates.listInviteCodes({ userId: 'aff' });
  await affiliates.handleInviteNewUser({
    newUserId: buyer,
    inviteCode: link.code,
  });
}

let seq = 0;
/** Create an order and settle it as paid; returns its orderNo. */
async function pay(
  userId: string,
  values: Partial<typeof order.$inferInsert> = {}
) {
  const orderNo = `ORD-${++seq}`;
  await db()
    .insert(order)
    .values({
      id: orderNo,
      orderNo,
      userId,
      status: 'created',
      amount: 9000,
      currency: 'usd',
      paymentType: 'one-time',
      paymentProvider: 'stripe',
      paymentSessionId: `cs_${orderNo}`,
      checkoutInfo: '{}',
      ...values,
    });
  const [row] = await db()
    .select()
    .from(order)
    .where(eq(order.orderNo, orderNo));
  const session = {
    paymentStatus: 'paid',
    paymentResult: { id: row.paymentSessionId },
    // A Stripe-reported discount must not replace the recorded coupon.
    paymentInfo: { paidAt: new Date(), discountCode: 'STRIPE_PROMO' },
  };
  // Webhook + callback racing: settles once.
  await settleCheckoutOrder(row, session, 'stripe');
  await settleCheckoutOrder(row, session, 'stripe');
  return orderNo;
}

async function rewardOf(orderNo: string) {
  const rows = await db()
    .select()
    .from(affiliateReward)
    .where(eq(affiliateReward.orderNo, orderNo));
  assert.ok(rows.length <= 1, 'at most one reward per order');
  return rows[0];
}

async function cashBalance() {
  const detail = await affiliates.getRewardDetail({ userId: 'aff' });
  return detail.rewardBalances.find((b) => b.currency === 'USD')?.amount ?? 0;
}

test('coupons: discount from 1% up to the admin max; never your own', async () => {
  await setRule({}); // max 10%
  const create = (couponCode: string, discountPercent: number) =>
    affiliates.createCoupon({ userId: 'aff', couponCode, discountPercent });
  assert.equal((await create('save11', 11)).error, 'invalid_discount');
  assert.equal((await create('save0', 0)).error, 'invalid_discount');
  assert.deepEqual(await create('save10', 10), { ok: true });
  const notApproved = await affiliates.createCoupon({
    userId: 'pending',
    couponCode: 'nope',
    discountPercent: 5,
  });
  assert.equal(notApproved.error, 'not_approved');

  const valid = await affiliates.validateCouponForPurchase({
    couponCode: 'Save10',
    buyerUserId: 'b1',
  });
  assert.equal(valid.couponCode, 'SAVE10');
  assert.equal(valid.discountPercent, 10);
  const own = await affiliates.validateCouponForPurchase({
    couponCode: 'SAVE10',
    buyerUserId: 'aff',
  });
  assert.equal(own.error, 'own_code');

  // Lowering the cap later caps existing coupons too.
  await setRule({ affiliate_coupon_max_percent: '5' });
  const capped = await affiliates.validateCouponForPurchase({
    couponCode: 'SAVE10',
  });
  assert.equal(capped.discountPercent, 5);
  await setRule({});
});

test('default rule: 20% cash on the buyer’s first payment only', async () => {
  const first = await pay('b1', {
    amount: 9000,
    discountCode: 'SAVE10',
    discountAmount: 1000,
  });
  const reward = await rewardOf(first);
  assert.equal(reward.userId, 'aff');
  assert.equal(reward.rewardType, 'cash');
  assert.equal(reward.rewardAmount, 1800, '20% of the $90 paid');
  assert.equal(reward.rewardCurrency, 'USD');
  assert.equal(reward.rewardScene, 'first_payment');
  const [paid] = await db()
    .select()
    .from(order)
    .where(eq(order.orderNo, first));
  assert.equal(paid.discountCode, 'SAVE10', 'recorded coupon kept');

  const second = await pay('b1', { discountCode: 'SAVE10' });
  assert.equal(await rewardOf(second), undefined, 'first payment only');

  // The affiliate's own purchase with their code earns nothing.
  const own = await pay('aff', { discountCode: 'SAVE10' });
  assert.equal(await rewardOf(own), undefined);
});

test('master switch off: payments earn nothing', async () => {
  await setRule({
    affiliates_enabled: 'false',
    affiliate_reward_scope: 'every',
  });
  const orderNo = await pay('b1', { discountCode: 'SAVE10' });
  assert.equal(await rewardOf(orderNo), undefined);
  await setRule({});
});

test('invites: recorded once; invited buyers earn without a coupon', async () => {
  const [link] = await affiliates.listInviteCodes({ userId: 'aff' });
  assert.ok(link?.isDefault, 'approval creates a default invite link');
  await affiliates.handleInviteNewUser({
    newUserId: 'aff',
    inviteCode: link.code,
  });
  await invite('b2');
  await invite('b2');
  assert.equal(await affiliates.getInvitesCount({ userId: 'aff' }), 1);

  // The link offers the default coupon; 'none' offers none...
  const referral = await affiliates.getReferralCouponForPurchase({
    buyerUserId: 'b2',
  });
  assert.equal(referral?.couponCode, 'SAVE10');
  await affiliates.updateInviteCode({
    userId: 'aff',
    id: link.id,
    couponMode: 'none',
  });
  assert.equal(
    await affiliates.getInviteLinkCouponForPurchase({ inviteCode: link.code }),
    null
  );

  // ...but the referral still earns.
  const orderNo = await pay('b2', { amount: 5000 });
  assert.equal((await rewardOf(orderNo))?.rewardAmount, 1000);
  await affiliates.updateInviteCode({
    userId: 'aff',
    id: link.id,
    couponMode: 'default',
  });
});

test('fixed cash for the first N payments, per currency', async () => {
  await setRule({
    affiliate_reward_mode: 'cash_fixed',
    affiliate_reward_fixed_usd: '5',
    affiliate_reward_fixed_cny: '30',
    affiliate_reward_scope: 'first_n',
    affiliate_reward_times: '2',
  });
  await invite('b3');
  const usd = await pay('b3');
  const cny = await pay('b3', { amount: 50000, currency: 'cny' });
  const third = await pay('b3');
  assert.equal((await rewardOf(usd))?.rewardAmount, 500);
  const cnyReward = await rewardOf(cny);
  assert.equal(cnyReward?.rewardAmount, 3000);
  assert.equal(cnyReward?.rewardCurrency, 'CNY');
  assert.equal(cnyReward?.rewardScene, 'repeat_payment');
  assert.equal(await rewardOf(third), undefined, 'only the first 2');

  // Never more than the order paid.
  await invite('b6');
  const small = await pay('b6', { amount: 300 });
  assert.equal((await rewardOf(small))?.rewardAmount, 300);
});

test('credits on every payment, renewals included; a refund takes them back', async () => {
  await setRule({
    affiliate_reward_mode: 'credits',
    affiliate_reward_credits: '100',
    affiliate_reward_scope: 'every',
  });
  await invite('b4');
  const orderNo = await pay('b4', { amount: 2900 });
  const reward = await rewardOf(orderNo);
  assert.equal(reward?.rewardType, 'credits');
  assert.equal(reward?.rewardCredits, 100);
  assert.equal(reward?.rewardAmount, 0);
  const [grant] = await db()
    .select()
    .from(credit)
    .where(and(eq(credit.userId, 'aff'), eq(credit.orderNo, orderNo)));
  assert.equal(grant.remainingCredits, 100);
  assert.equal(grant.transactionNo, `aff_${orderNo}`);

  // A renewal of a subscription that started with the affiliate's coupon
  // belongs to the coupon's owner (b5 was never invited).
  const start = await pay('b5', { paymentType: 'subscription' });
  await db()
    .update(order)
    .set({ subscriptionNo: 'SUB-1', discountCode: 'SAVE10' })
    .where(eq(order.orderNo, start));
  const renewal = await affiliates.planAffiliateReward({
    userId: 'b5',
    orderNo: 'SUB-1-renewal',
    amount: 2900,
    currency: 'usd',
    paymentType: 'renew',
    subscriptionNo: 'SUB-1',
  });
  assert.equal(renewal?.credits?.userId, 'aff');
  assert.equal(renewal?.credits?.amount, 100);

  // Refund: the reward is revoked and the unspent credits deducted.
  await db()
    .update(order)
    .set({ paymentAmount: 0 }) // nothing to refund at the provider
    .where(eq(order.orderNo, orderNo));
  await refundOrder({ orderNo, operatorId: 'admin' });
  assert.equal((await rewardOf(orderNo))?.status, 'revoked');
  const [afterRefund] = await db()
    .select()
    .from(credit)
    .where(eq(credit.id, grant.id));
  assert.equal(afterRefund.remainingCredits, 0);
});

test('a refund revokes a cash reward and lowers the balance', async () => {
  await setRule({ affiliate_reward_scope: 'every' });
  const before = await cashBalance();
  const orderNo = await pay('b1', {
    amount: 10000,
    discountCode: 'SAVE10', // b1 isn't invited: the coupon attributes it
  });
  assert.equal(await cashBalance(), before + 2000);
  await db()
    .update(order)
    .set({ paymentAmount: 0 })
    .where(eq(order.orderNo, orderNo));
  await refundOrder({ orderNo, operatorId: 'admin' });
  assert.equal((await rewardOf(orderNo))?.status, 'revoked');
  assert.equal(await cashBalance(), before);
});

test('an affiliate’s own percent overrides the setting', async () => {
  const affiliate = await affiliates.findAffiliateUserByUserId('aff');
  const tooHigh = await affiliates.updateAffiliateUser(affiliate!.id, {
    commissionPercent: 120,
  });
  assert.equal(tooHigh.error, 'invalid_percent');
  await affiliates.updateAffiliateUser(affiliate!.id, {
    commissionPercent: 50,
  });
  const orderNo = await pay('b1', {
    amount: 10000,
    discountCode: 'SAVE10', // b1 isn't invited: the coupon attributes it
  });
  assert.equal((await rewardOf(orderNo))?.rewardAmount, 5000);
  await affiliates.updateAffiliateUser(affiliate!.id, {
    commissionPercent: 0,
  });
});

test('withdrawals: one pending at a time, never above the balance', async () => {
  // USD: 1800 + 1000 + 500 + 300 + 5000 (refunded rewards excluded).
  assert.equal(await cashBalance(), 8600);

  const results = await Promise.all([
    affiliates.createWithdraw({ userId: 'aff', description: 'paypal' }),
    affiliates.createWithdraw({ userId: 'aff', description: 'paypal' }),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  const pending = await db()
    .select()
    .from(affiliateWithdraw)
    .where(eq(affiliateWithdraw.userId, 'aff'));
  // ¥30 is below the CNY minimum, so only USD is requested.
  assert.equal(pending.length, 1);
  assert.equal(pending[0].amount, 8600);
  assert.equal(pending[0].currency, 'USD');
  assert.equal(await cashBalance(), 0, 'pending reserves the balance');
  const again = await affiliates.createWithdraw({
    userId: 'aff',
    description: 'x',
  });
  assert.equal(again.error, 'pending_exists');

  assert.deepEqual(
    await affiliates.updateAffiliateWithdraw(pending[0].id, {
      status: 'rejected',
      remark: 'wrong account',
    }),
    { ok: true }
  );
  const flip = await affiliates.updateAffiliateWithdraw(pending[0].id, {
    status: 'success',
  });
  assert.equal(flip.error, 'already_processed');
  assert.equal(await cashBalance(), 8600, 'rejected returns the balance');
});

test('hold period: cash waits before it can be withdrawn; refunds revoke it first', async () => {
  const held = { affiliate_reward_scope: 'every', affiliate_hold_days: '30' };
  await setRule(held);
  const before = await cashBalance(); // 8600
  const refunded = await pay('b1', { amount: 10000, discountCode: 'SAVE10' });
  const reward = await rewardOf(refunded);
  const days = (reward.availableAt!.getTime() - Date.now()) / 86_400_000;
  assert.ok(days > 29.9 && days <= 30, 'available 30 days after payment');

  let detail = await affiliates.getRewardDetail({ userId: 'aff' });
  assert.equal(await cashBalance(), before, 'held: not withdrawable yet');
  assert.deepEqual(detail.pendingBalances, [{ currency: 'USD', amount: 2000 }]);
  assert.equal(detail.nextAvailableAt, reward.availableAt!.toISOString());

  // A refund inside the hold revokes it before any payout.
  await db()
    .update(order)
    .set({ paymentAmount: 0 })
    .where(eq(order.orderNo, refunded));
  await refundOrder({ orderNo: refunded, operatorId: 'admin' });
  detail = await affiliates.getRewardDetail({ userId: 'aff' });
  assert.deepEqual(detail.pendingBalances, []);

  // Past its hold, a reward joins the balance.
  const kept = await pay('b1', { amount: 10000, discountCode: 'SAVE10' });
  await db()
    .update(affiliateReward)
    .set({ availableAt: new Date(Date.now() - 1000) })
    .where(eq(affiliateReward.orderNo, kept));
  assert.equal(await cashBalance(), before + 2000);

  // The minimum is an admin setting too.
  await setRule({ ...held, affiliate_min_withdraw_usd: '200' });
  detail = await affiliates.getRewardDetail({ userId: 'aff' });
  assert.deepEqual(
    detail.minWithdraw.find((x) => x.currency === 'USD'),
    { currency: 'USD', amount: 20000 }
  );
  const tooSmall = await affiliates.createWithdraw({
    userId: 'aff',
    description: 'paypal',
  });
  assert.equal(tooSmall.error, 'no_balance');

  // Held rewards are never withdrawn, even with no minimum.
  await setRule({ ...held, affiliate_min_withdraw_usd: '0' });
  const heldOrder = await pay('b1', { amount: 10000, discountCode: 'SAVE10' });
  assert.ok((await rewardOf(heldOrder)).availableAt);
  assert.deepEqual(
    await affiliates.createWithdraw({ userId: 'aff', description: 'paypal' }),
    { ok: true }
  );
  const [payout] = await db()
    .select()
    .from(affiliateWithdraw)
    .where(
      and(
        eq(affiliateWithdraw.userId, 'aff'),
        eq(affiliateWithdraw.status, 'pending')
      )
    );
  assert.equal(payout.amount, before + 2000, 'held 2000 stays behind');
  await affiliates.updateAffiliateWithdraw(payout.id, { status: 'rejected' });
  await db()
    .update(affiliateReward)
    .set({ status: 'revoked' })
    .where(eq(affiliateReward.orderNo, heldOrder));
  await setRule({});
});

test('a manual reward shares the order’s key: one per order', async () => {
  await setRule({
    affiliate_reward_mode: 'credits',
    affiliate_reward_credits: '0', // the automatic reward pays nothing
  });
  await invite('b7');
  const orderNo = await pay('b7', { amount: 5000 });
  assert.equal(await rewardOf(orderNo), undefined);
  const [row] = await db()
    .select()
    .from(affiliateInvite)
    .where(eq(affiliateInvite.inviteUserId, 'b7'));

  const grant = (
    data: Parameters<typeof affiliates.createRewardForInvite>[1]
  ) => affiliates.createRewardForInvite(row.id, data);
  assert.equal(
    (await grant({ rewardType: 'fixed', amount: 6000 })).error,
    'invalid_amount'
  );
  assert.deepEqual(await grant({ rewardType: 'percent', percent: 10 }), {
    ok: true,
  });
  assert.equal(
    (await grant({ rewardType: 'percent', percent: 10 })).error,
    'reward_exists'
  );
  const reward = await rewardOf(orderNo);
  assert.equal(reward?.rewardAmount, 500);
  assert.equal(reward?.rewardType, 'manual');
});

test('statistics rank affiliates in one currency', async () => {
  const { items } = await affiliates.listAffiliateStatisticsAdmin({
    currency: 'USD',
    sortBy: 'rewardAmount',
  });
  const row = items.find((item) => item.userId === 'aff');
  assert.ok(row);
  assert.equal(row.rewardAmount, 8600 + 2000 + 500);
});

test('invite link parameter: admin setting, default ref, validated', async () => {
  const { getAffiliateRewardRule } = await import('../src/config/affiliates');
  const param = (value?: string) =>
    getAffiliateRewardRule({ affiliate_invite_param: value }).inviteParam;
  assert.equal(param(), 'ref');
  assert.equal(param(' via '), 'via');
  assert.equal(param('invite_code'), 'invite_code');
  for (const bad of ['', '1ref', 'utm_source', 'a b', 'x'.repeat(33), 'r&f'])
    assert.equal(param(bad), 'ref', bad);
});

test('invite codes may not contain reserved words', async () => {
  await saveConfigs({ affiliate_reserved_codes: 'ShipAny\n\n official \n' });
  const create = (inviteCode: string) =>
    affiliates.createInviteCode({
      userId: 'aff',
      inviteCode,
      couponMode: 'none',
    });
  assert.equal((await create('shipany')).error, 'reserved_code');
  assert.equal((await create('Ship-Any2025')).error, 'reserved_code');
  assert.equal((await create('my_official_link')).error, 'reserved_code');
  assert.deepEqual(await create('friends-2025'), { ok: true });
  const [row] = (await affiliates.listInviteCodes({ userId: 'aff' })).filter(
    (r) => r.code === 'friends-2025'
  );
  const renamed = await affiliates.updateInviteCode({
    userId: 'aff',
    id: row.id,
    inviteCode: 'shipany-vip',
  });
  assert.equal(renamed.error, 'reserved_code');

  // Coupons too; a coupon that already has the word can still change its
  // discount.
  const coupon = (couponCode: string) =>
    affiliates.createCoupon({ userId: 'aff', couponCode, discountPercent: 5 });
  assert.equal((await coupon('SHIPANY10')).error, 'reserved_code');
  assert.equal((await coupon('OFFICIAL_5')).error, 'reserved_code');
  assert.deepEqual(await coupon('FRIENDS5'), { ok: true });
  const coupons = await affiliates.listAffiliateCoupons({ userId: 'aff' });
  const friends = coupons.find((c) => c.code === 'FRIENDS5')!;
  const renamedCoupon = await affiliates.updateCoupon({
    userId: 'aff',
    couponId: friends.id,
    couponCode: 'SHIP-ANY',
    discountPercent: 5,
  });
  assert.equal(renamedCoupon.error, 'reserved_code');
  await saveConfigs({ affiliate_reserved_codes: 'friends' });
  assert.deepEqual(
    await affiliates.updateCoupon({
      userId: 'aff',
      couponId: friends.id,
      couponCode: 'FRIENDS5',
      discountPercent: 8,
    }),
    { ok: true }
  );
  await saveConfigs({ affiliate_reserved_codes: '' });
});
