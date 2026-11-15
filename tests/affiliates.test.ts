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
const { atomic } = await import('../src/core/db/atomic');

const { affiliateInvite, affiliateReward, affiliateWithdraw, order, user } =
  schema;

after(async () => {
  await rm(directory, { recursive: true, force: true });
});

// aff: an approved affiliate. pending: an affiliate still under review.
before(async () => {
  await db()
    .insert(user)
    .values(
      ['aff', 'pending'].map((id) => ({
        id,
        name: id,
        email: `${id}@example.test`,
      }))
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
  await setRule({});
});

/** Admin settings → reward rule. Unset keys fall back to the defaults. */
async function setRule(values: Record<string, string>) {
  await saveConfigs({
    affiliates_enabled: 'true',
    affiliate_reward_percent: '',
    affiliate_min_withdraw_usd: '',
    affiliate_min_withdraw_cny: '',
    // No hold unless a test sets one, so balances move at once.
    affiliate_hold_days: '0',
    ...values,
  });
}

let buyers = 0;
/** A new user (each buyer's first payment is the only one that earns). */
async function newBuyer() {
  const id = `buyer${++buyers}`;
  await db()
    .insert(user)
    .values({ id, name: id, email: `${id}@example.test` });
  return id;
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

/** A first purchase with a coupon: what checkout charges and records. */
async function payWithCoupon(
  buyer: string,
  couponCode: string,
  listPrice: number
) {
  const { resolveCheckoutDiscount } = await import('../src/server/affiliates');
  const resolved = await resolveCheckoutDiscount({
    couponCode,
    userId: buyer,
    providerKey: 'stripe',
    amount: listPrice,
    currency: 'usd',
    productType: 'one-time',
  });
  assert.ok(!('error' in resolved), JSON.stringify(resolved));
  const discount = 'discount' in resolved ? resolved.discount : undefined;
  const orderNo = await pay(buyer, {
    amount: listPrice - (discount?.amount ?? 0),
    discountCode: discount?.code ?? null,
    discountAmount: discount?.amount ?? null,
  });
  return { orderNo, discount: discount?.amount ?? 0 };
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

async function refund(orderNo: string) {
  await db()
    .update(order)
    .set({ paymentAmount: 0 }) // nothing to refund at the provider
    .where(eq(order.orderNo, orderNo));
  await refundOrder({ orderNo, operatorId: 'admin' });
}

test('rule: 20% by default, at most 50%, invalid values fall back', async () => {
  const { getAffiliateRewardRule } = await import('../src/config/affiliates');
  const percent = (value?: string) =>
    getAffiliateRewardRule({ affiliate_reward_percent: value }).percent;
  assert.equal(percent(), 20);
  assert.equal(percent('35'), 35);
  assert.equal(percent('80'), 50, 'capped at 50');
  assert.equal(percent('abc'), 20);
});

test('coupons share 0–100% of the commission; never your own', async () => {
  const create = (couponCode: string, discountPercent: number) =>
    affiliates.createCoupon({ userId: 'aff', couponCode, discountPercent });
  assert.equal((await create('save101', 101)).error, 'invalid_discount');
  assert.equal((await create('saveneg', -1)).error, 'invalid_discount');
  assert.deepEqual(await create('half', 50), { ok: true });
  assert.deepEqual(await create('save30', 30), { ok: true });
  assert.deepEqual(await create('keepall', 0), { ok: true });
  const notApproved = await affiliates.createCoupon({
    userId: 'pending',
    couponCode: 'nope',
    discountPercent: 5,
  });
  assert.equal(notApproved.error, 'not_approved');

  const buyer = await newBuyer();
  const valid = await affiliates.validateCouponForPurchase({
    couponCode: 'Save30',
    buyerUserId: buyer,
  });
  assert.equal(valid.couponCode, 'SAVE30');
  assert.equal(valid.discountPercent, 6, '30% of a 20% commission');
  const own = await affiliates.validateCouponForPurchase({
    couponCode: 'SAVE30',
    buyerUserId: 'aff',
  });
  assert.equal(own.error, 'own_code');
  // Sharing nothing gives no discount: not a usable coupon.
  const zero = await affiliates.validateCouponForPurchase({
    couponCode: 'KEEPALL',
  });
  assert.equal(zero.ok, false);
});

test('the user’s example: $1000, 20%, 30% shared → $60 off, $140 earned', async () => {
  const buyer = await newBuyer();
  const { orderNo, discount } = await payWithCoupon(buyer, 'SAVE30', 100000);
  assert.equal(discount, 6000);
  const [paid] = await db()
    .select()
    .from(order)
    .where(eq(order.orderNo, orderNo));
  assert.equal(paid.amount, 94000);
  assert.equal(paid.discountCode, 'SAVE30', 'recorded coupon kept');
  const reward = await rewardOf(orderNo);
  assert.equal(reward.userId, 'aff');
  assert.equal(reward.rewardType, 'cash');
  assert.equal(reward.rewardPercent, 20);
  assert.equal(reward.rewardAmount, 14000);
  assert.equal(reward.rewardScene, 'first_payment');
});

test('first payment only: later payments get no discount and earn nothing', async () => {
  const buyer = await newBuyer();
  await payWithCoupon(buyer, 'HALF', 10000);
  const again = await affiliates.validateCouponForPurchase({
    couponCode: 'HALF',
    buyerUserId: buyer,
  });
  assert.equal(again.error, 'first_payment_only');
  const second = await pay(buyer, { discountCode: 'HALF' });
  assert.equal(await rewardOf(second), undefined);

  // A refunded first payment still counts: refund-and-rebuy can't reset it.
  const other = await newBuyer();
  const { orderNo } = await payWithCoupon(other, 'HALF', 10000);
  await refund(orderNo);
  const rebuy = await pay(other, { discountCode: 'HALF' });
  assert.equal(await rewardOf(rebuy), undefined);

  // The affiliate's own purchase with their code earns nothing.
  const own = await pay('aff', { discountCode: 'HALF' });
  assert.equal(await rewardOf(own), undefined);
});

test('coupons apply to one-time purchases only', async () => {
  const { resolveCheckoutDiscount } = await import('../src/server/affiliates');
  const buyer = await newBuyer();
  const sub = await resolveCheckoutDiscount({
    couponCode: 'HALF',
    userId: buyer,
    providerKey: 'stripe',
    amount: 10000,
    currency: 'usd',
    productType: 'subscription',
  });
  assert.ok('error' in sub);
  const creem = await resolveCheckoutDiscount({
    couponCode: 'HALF',
    userId: buyer,
    providerKey: 'creem',
    amount: 10000,
    currency: 'usd',
    productType: 'one-time',
  });
  assert.ok('error' in creem);
  // A subscription's first payment still earns the full commission.
  await invite(buyer);
  const orderNo = await pay(buyer, {
    amount: 2900,
    paymentType: 'subscription',
  });
  assert.equal((await rewardOf(orderNo))?.rewardAmount, 580);
});

test('master switch off: payments earn nothing', async () => {
  await setRule({ affiliates_enabled: 'false' });
  const buyer = await newBuyer();
  await invite(buyer);
  const orderNo = await pay(buyer);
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
  const buyer = await newBuyer();
  const before = await affiliates.getInvitesCount({ userId: 'aff' });
  await invite(buyer);
  await invite(buyer);
  assert.equal(await affiliates.getInvitesCount({ userId: 'aff' }), before + 1);

  // The link offers the default coupon; 'none' offers none...
  await affiliates.setDefaultCoupon({
    userId: 'aff',
    couponId: (await affiliates.findAffiliateCouponByCode('SAVE30'))!.id,
  });
  const referral = await affiliates.getReferralCouponForPurchase({
    buyerUserId: buyer,
  });
  assert.equal(referral?.couponCode, 'SAVE30');
  await affiliates.updateInviteCode({
    userId: 'aff',
    id: link.id,
    couponMode: 'none',
  });
  assert.equal(
    await affiliates.getInviteLinkCouponForPurchase({ inviteCode: link.code }),
    null
  );

  // ...but the referral still earns the full commission.
  const orderNo = await pay(buyer, { amount: 5000 });
  assert.equal((await rewardOf(orderNo))?.rewardAmount, 1000);
  await affiliates.updateInviteCode({
    userId: 'aff',
    id: link.id,
    couponMode: 'default',
  });
});

test('renewals earn nothing', async () => {
  const buyer = await newBuyer();
  await invite(buyer);
  const start = await pay(buyer, { paymentType: 'subscription' });
  assert.ok(await rewardOf(start));
  const renewal = await affiliates.planAffiliateReward({
    userId: buyer,
    orderNo: 'SUB-1-renewal',
    amount: 2900,
    currency: 'usd',
  });
  assert.equal(renewal, null);
  await refund(start); // keep later balances unchanged
});

test('a refund revokes the reward and lowers the balance', async () => {
  const before = await cashBalance();
  const buyer = await newBuyer();
  const { orderNo } = await payWithCoupon(buyer, 'HALF', 10000);
  assert.equal(await cashBalance(), before + 1000, '20% − half shared');
  await refund(orderNo);
  assert.equal((await rewardOf(orderNo))?.status, 'revoked');
  assert.equal(await cashBalance(), before);
});

test('an affiliate’s own percent (at most 50) overrides the setting', async () => {
  const affiliate = await affiliates.findAffiliateUserByUserId('aff');
  const tooHigh = await affiliates.updateAffiliateUser(affiliate!.id, {
    commissionPercent: 51,
  });
  assert.equal(tooHigh.error, 'invalid_percent');
  await affiliates.updateAffiliateUser(affiliate!.id, {
    commissionPercent: 50,
  });
  const buyer = await newBuyer();
  const { orderNo, discount } = await payWithCoupon(buyer, 'SAVE30', 10000);
  assert.equal(discount, 1500, '30% of a 50% commission');
  assert.equal((await rewardOf(orderNo))?.rewardAmount, 3500);
  await affiliates.updateAffiliateUser(affiliate!.id, {
    commissionPercent: 0,
  });
});

test('withdrawals: one pending at a time, never above the balance', async () => {
  const balance = await cashBalance();
  assert.ok(balance >= 5000, `balance ${balance} reaches the $50 minimum`);

  const results = await Promise.all([
    affiliates.createWithdraw({ userId: 'aff', description: 'paypal' }),
    affiliates.createWithdraw({ userId: 'aff', description: 'paypal' }),
  ]);
  assert.equal(results.filter((r) => r.ok).length, 1);
  const pending = await db()
    .select()
    .from(affiliateWithdraw)
    .where(eq(affiliateWithdraw.userId, 'aff'));
  assert.equal(pending.length, 1);
  assert.equal(pending[0].amount, balance);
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
  assert.equal(await cashBalance(), balance, 'rejected returns the balance');
});

test('hold period: cash waits before it can be withdrawn; refunds revoke it first', async () => {
  const held = { affiliate_hold_days: '30' };
  await setRule(held);
  const before = await cashBalance();
  const firstBuyer = await newBuyer();
  await invite(firstBuyer);
  const refunded = await pay(firstBuyer, { amount: 10000 });
  const reward = await rewardOf(refunded);
  const days = (reward.availableAt!.getTime() - Date.now()) / 86_400_000;
  assert.ok(days > 29.9 && days <= 30, 'available 30 days after payment');

  let detail = await affiliates.getRewardDetail({ userId: 'aff' });
  assert.equal(await cashBalance(), before, 'held: not withdrawable yet');
  assert.deepEqual(detail.pendingBalances, [{ currency: 'USD', amount: 2000 }]);
  assert.equal(detail.nextAvailableAt, reward.availableAt!.toISOString());

  // A refund inside the hold revokes it before any payout.
  await refund(refunded);
  detail = await affiliates.getRewardDetail({ userId: 'aff' });
  assert.deepEqual(detail.pendingBalances, []);

  // Past its hold, a reward joins the balance.
  const keptBuyer = await newBuyer();
  await invite(keptBuyer);
  const kept = await pay(keptBuyer, { amount: 10000 });
  await db()
    .update(affiliateReward)
    .set({ availableAt: new Date(Date.now() - 1000) })
    .where(eq(affiliateReward.orderNo, kept));
  assert.equal(await cashBalance(), before + 2000);

  // The minimum is an admin setting too.
  await setRule({ ...held, affiliate_min_withdraw_usd: '100000' });
  detail = await affiliates.getRewardDetail({ userId: 'aff' });
  assert.deepEqual(
    detail.minWithdraw.find((x) => x.currency === 'USD'),
    { currency: 'USD', amount: 10_000_000 }
  );
  const tooSmall = await affiliates.createWithdraw({
    userId: 'aff',
    description: 'paypal',
  });
  assert.equal(tooSmall.error, 'no_balance');

  // Held rewards are never withdrawn, even with no minimum.
  await setRule({ ...held, affiliate_min_withdraw_usd: '0' });
  const heldBuyer = await newBuyer();
  await invite(heldBuyer);
  const heldOrder = await pay(heldBuyer, { amount: 10000 });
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
  await refund(heldOrder);
  await setRule({});
});

test('a manual reward shares the order’s key: one per order', async () => {
  await setRule({ affiliate_reward_percent: '0' }); // nothing automatic
  const buyer = await newBuyer();
  await invite(buyer);
  const orderNo = await pay(buyer, { amount: 5000 });
  assert.equal(await rewardOf(orderNo), undefined);
  await setRule({});
  const [row] = await db()
    .select()
    .from(affiliateInvite)
    .where(eq(affiliateInvite.inviteUserId, buyer));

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
  const active = await db()
    .select()
    .from(affiliateReward)
    .where(
      and(
        eq(affiliateReward.userId, 'aff'),
        eq(affiliateReward.status, 'active')
      )
    );
  const { items } = await affiliates.listAffiliateStatisticsAdmin({
    currency: 'USD',
    sortBy: 'rewardAmount',
  });
  const row = items.find((item) => item.userId === 'aff');
  assert.ok(row);
  assert.equal(
    row.rewardAmount,
    active.reduce(
      (total: number, r: { rewardAmount: number }) => total + r.rewardAmount,
      0
    )
  );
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
