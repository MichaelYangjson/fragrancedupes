import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { eq } from 'drizzle-orm';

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
const affiliates = await import('../src/modules/affiliates/service');

const { affiliateReward, affiliateWithdraw, order, user } = schema;

after(async () => {
  await rm(directory, { recursive: true, force: true });
});

// aff: an approved affiliate (starter tier: 20% budget, min 5% discount).
// buyer / buyer2: customers. pending: an affiliate still under review.
before(async () => {
  await db()
    .insert(user)
    .values([
      { id: 'aff', name: 'Affiliate', email: 'aff@example.test' },
      { id: 'buyer', name: 'Buyer', email: 'buyer@example.test' },
      { id: 'buyer2', name: 'Buyer Two', email: 'buyer2@example.test' },
      { id: 'pending', name: 'Pending', email: 'pending@example.test' },
    ]);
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

let seq = 0;
async function createdOrder(values: Partial<typeof order.$inferInsert>) {
  const orderNo = `ORD-${++seq}`;
  await db()
    .insert(order)
    .values({
      id: orderNo,
      orderNo,
      userId: 'buyer',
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
  return row;
}

function paidSession(sessionId: string) {
  return {
    paymentStatus: 'paid',
    paymentResult: { id: sessionId },
    // A Stripe-reported discount must not replace the recorded coupon.
    paymentInfo: { paidAt: new Date(), discountCode: 'STRIPE_PROMO' },
  };
}

async function rewardsFor(orderNo: string) {
  return db()
    .select()
    .from(affiliateReward)
    .where(eq(affiliateReward.orderNo, orderNo));
}

test('coupons: owner can create one; the discount stays inside the budget', async () => {
  assert.deepEqual(
    await affiliates.createCoupon({
      userId: 'aff',
      couponCode: 'save10',
      discountPercent: 30,
    }),
    { ok: false, error: 'invalid_discount' },
    'above the 20% budget'
  );
  assert.deepEqual(
    await affiliates.createCoupon({
      userId: 'aff',
      couponCode: 'save10',
      discountPercent: 2,
    }),
    { ok: false, error: 'invalid_discount' },
    'below the tier minimum'
  );
  assert.deepEqual(
    await affiliates.createCoupon({
      userId: 'aff',
      couponCode: 'save10',
      discountPercent: 10,
    }),
    { ok: true }
  );
  assert.deepEqual(
    await affiliates.createCoupon({
      userId: 'pending',
      couponCode: 'nope',
      discountPercent: 10,
    }),
    { ok: false, error: 'not_approved' }
  );

  const valid = await affiliates.validateCouponForPurchase({
    couponCode: 'Save10',
    buyerUserId: 'buyer',
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.couponCode, 'SAVE10');
  assert.equal(valid.discountPercent, 10);
  assert.equal(valid.commissionPercent, 10);

  const own = await affiliates.validateCouponForPurchase({
    couponCode: 'SAVE10',
    buyerUserId: 'aff',
  });
  assert.equal(own.error, 'own_code');
});

test('a paid coupon order pays the commission once, from the recorded coupon', async () => {
  // $100 price, 10% off → charged $90; budget 20% of $100 = $20 → $10 commission.
  const row = await createdOrder({
    amount: 9000,
    discountCode: 'SAVE10',
    discountAmount: 1000,
    discountCurrency: 'usd',
  });
  for (let i = 0; i < 3; i++)
    await settleCheckoutOrder(
      row,
      paidSession(row.paymentSessionId!),
      'stripe'
    );

  const rewards = await rewardsFor(row.orderNo);
  assert.equal(rewards.length, 1);
  assert.equal(rewards[0].userId, 'aff');
  assert.equal(rewards[0].rewardAmount, 1000);
  assert.equal(rewards[0].rewardCurrency, 'USD');
  assert.equal(rewards[0].status, 'active');

  const [paid] = await db()
    .select()
    .from(order)
    .where(eq(order.orderNo, row.orderNo));
  assert.equal(paid.status, 'paid');
  assert.equal(paid.discountCode, 'SAVE10');
});

test('orders without an affiliate coupon earn nothing', async () => {
  const plain = await createdOrder({ amount: 9000 });
  await settleCheckoutOrder(
    plain,
    paidSession(plain.paymentSessionId!),
    'stripe'
  );
  assert.equal((await rewardsFor(plain.orderNo)).length, 0);

  // The affiliate buying with their own code (should be refused at checkout).
  const self = await createdOrder({
    userId: 'aff',
    discountCode: 'SAVE10',
    discountAmount: 1000,
  });
  await settleCheckoutOrder(
    self,
    paidSession(self.paymentSessionId!),
    'stripe'
  );
  assert.equal((await rewardsFor(self.orderNo)).length, 0);
});

test('invites: recorded once, never self-invites; links pick the coupon', async () => {
  const [link] = await affiliates.listInviteCodes({ userId: 'aff' });
  assert.ok(link, 'approval creates a default invite link');
  assert.equal(link.isDefault, true);

  await affiliates.handleInviteNewUser({
    newUserId: 'aff',
    inviteCode: link.code,
  });
  await affiliates.handleInviteNewUser({
    newUserId: 'buyer2',
    inviteCode: link.code,
  });
  await affiliates.handleInviteNewUser({
    newUserId: 'buyer2',
    inviteCode: link.code,
  });
  assert.equal(
    await affiliates.getInvitesCount({ userId: 'aff' }),
    1,
    'one relationship for buyer2, none for the affiliate'
  );

  const referral = await affiliates.getReferralCouponForPurchase({
    buyerUserId: 'buyer2',
  });
  assert.equal(referral?.couponCode, 'SAVE10');

  // A tracking-only link gives no coupon.
  await affiliates.updateInviteCode({
    userId: 'aff',
    id: link.id,
    couponMode: 'none',
  });
  assert.equal(
    await affiliates.getReferralCouponForPurchase({ buyerUserId: 'buyer2' }),
    null
  );
  assert.equal(
    await affiliates.getInviteLinkCouponForPurchase({ inviteCode: link.code }),
    null
  );
  await affiliates.updateInviteCode({
    userId: 'aff',
    id: link.id,
    couponMode: 'default',
  });
});

test('a refund revokes the commission and lowers the balance', async () => {
  const row = await createdOrder({
    amount: 9000,
    discountCode: 'SAVE10',
    discountAmount: 1000,
  });
  await settleCheckoutOrder(row, paidSession(row.paymentSessionId!), 'stripe');
  const before = await affiliates.getRewardDetail({ userId: 'aff' });
  assert.equal(before.rewardBalances[0].amount, 2000);

  // paymentAmount 0: nothing to refund at the provider, only the bookkeeping.
  await db()
    .update(order)
    .set({ paymentAmount: 0 })
    .where(eq(order.orderNo, row.orderNo));
  await refundOrder({ orderNo: row.orderNo, operatorId: 'admin' });

  const [reward] = await rewardsFor(row.orderNo);
  assert.equal(reward.status, 'revoked');
  const afterRefund = await affiliates.getRewardDetail({ userId: 'aff' });
  assert.equal(afterRefund.rewardBalances[0].amount, 1000);
});

test('withdrawals: minimum, one pending at a time, never above the balance', async () => {
  // $10 balance is below the $50 minimum.
  assert.deepEqual(
    await affiliates.createWithdraw({ userId: 'aff', description: 'paypal' }),
    { ok: false, error: 'no_balance' }
  );

  // Two more $300 coupon orders: 20% budget = $60 − $30 discount → +$30 each,
  // so $10 + $60 = $70.
  for (let i = 0; i < 2; i++) {
    const row = await createdOrder({
      amount: 27000,
      discountCode: 'SAVE10',
      discountAmount: 3000,
    });
    await settleCheckoutOrder(
      row,
      paidSession(row.paymentSessionId!),
      'stripe'
    );
  }
  const detail = await affiliates.getRewardDetail({ userId: 'aff' });
  assert.equal(detail.rewardBalances[0].amount, 7000);

  // Concurrent requests: exactly one goes through.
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
  assert.equal(pending[0].amount, 7000);
  assert.equal(pending[0].currency, 'USD');
  assert.equal(
    (await affiliates.getRewardDetail({ userId: 'aff' })).rewardBalances.length,
    0,
    'the pending request reserves the balance'
  );

  // Rejecting returns it; a settled request can't change status again.
  assert.deepEqual(
    await affiliates.updateAffiliateWithdraw(pending[0].id, {
      status: 'rejected',
      remark: 'wrong account',
    }),
    { ok: true }
  );
  assert.deepEqual(
    await affiliates.updateAffiliateWithdraw(pending[0].id, {
      status: 'success',
    }),
    { ok: false, error: 'already_processed' }
  );
  assert.equal(
    (await affiliates.getRewardDetail({ userId: 'aff' })).rewardBalances[0]
      .amount,
    7000
  );
});

test('a manual reward and the automatic one share a key: one per order', async () => {
  // buyer2 (invited) paid without a coupon.
  const row = await createdOrder({ userId: 'buyer2', amount: 5000 });
  await settleCheckoutOrder(row, paidSession(row.paymentSessionId!), 'stripe');
  const [invite] = await db()
    .select()
    .from(schema.affiliateInvite)
    .where(eq(schema.affiliateInvite.inviteUserId, 'buyer2'));

  assert.deepEqual(
    await affiliates.createRewardForInvite(invite.id, {
      rewardType: 'fixed',
      amount: 6000,
    }),
    { ok: false, error: 'invalid_amount' },
    'more than the order paid'
  );
  assert.deepEqual(
    await affiliates.createRewardForInvite(invite.id, {
      rewardType: 'percent',
      percent: 10,
    }),
    { ok: true }
  );
  assert.deepEqual(
    await affiliates.createRewardForInvite(invite.id, {
      rewardType: 'percent',
      percent: 10,
    }),
    { ok: false, error: 'reward_exists' }
  );
  const [reward] = await rewardsFor(row.orderNo);
  assert.equal(reward.rewardAmount, 500);
  assert.equal(reward.rewardType, 'manual');
});

test('admin updates validate tier, status and budget cap', async () => {
  const affiliate = await affiliates.findAffiliateUserByUserId('pending');
  assert.deepEqual(
    await affiliates.updateAffiliateUser(affiliate!.id, { budgetPercent: 90 }),
    { ok: false, error: 'invalid_budget' }
  );
  assert.deepEqual(
    await affiliates.updateAffiliateUser(affiliate!.id, { role: 'gold' }),
    { ok: false, error: 'invalid_role' }
  );
  assert.deepEqual(
    await affiliates.updateAffiliateUser(affiliate!.id, {
      status: 'active',
      role: 'premium',
    }),
    { ok: true }
  );
  const links = await affiliates.listInviteCodes({ userId: 'pending' });
  assert.equal(links.length, 1, 'approval gives the affiliate a link');
});

test('statistics rank affiliates in one currency', async () => {
  const { items } = await affiliates.listAffiliateStatisticsAdmin({
    currency: 'USD',
    sortBy: 'rewardAmount',
  });
  const row = items.find((item) => item.userId === 'aff');
  assert.ok(row);
  assert.equal(row.inviteCount, 1);
  // $10 + $30 + $30 + $5 manual; the refunded $10 is excluded.
  assert.equal(row.rewardAmount, 7500);
});
