import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

// No database, provider calls, or real account data.
Object.assign(process.env, {
  NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/test',
  JWT_SECRET: 'test-only-session-value', GOOGLE_CLIENT_ID: 'test',
  RAZORPAY_KEY_ID: 'test', RAZORPAY_KEY_SECRET: 'test', RAZORPAY_WEBHOOK_SECRET: 'test',
  R2_ACCOUNT_ID: 'test', R2_ACCESS_KEY_ID: 'test', R2_SECRET_ACCESS_KEY: 'test',
  R2_BUCKET_NAME: 'test', R2_PUBLIC_URL: 'https://example.invalid',
});
const unexpected = () => { throw new Error("Unexpected persistence call"); };
globalThis.prisma = {
  subscription: { findFirst: unexpected }, user: { findUnique: unexpected },
  payment: { findUnique: unexpected, findFirst: unexpected, create: unexpected }, $transaction: unexpected,
};
const { subscriptionService: service } = await import('../src/services/subscription.service.ts');
const { razorpay } = await import('../src/config/razorpay.ts');
const { prisma } = await import('../src/config/prisma.ts');

test('all published plans accept web orders in paise, with price set by the server', async t => {
  t.mock.method(prisma.subscription, 'findFirst', async () => null);
  t.mock.method(razorpay.orders, 'create', async order => ({ ...order, id: 'order_test' }));
  t.mock.method(prisma.payment, 'create', async ({ data }) => data);
  const plans = await service.plans();
  assert.deepEqual(plans.map(p => p.plan), ['MONTHLY', 'YEARLY', 'LIFETIME']);
  for (const plan of plans) {
    const order = await service.createOrder('user', plan.plan);
    assert.equal(order.amount, plan.amount * 100);
    assert.equal(order.currency, plan.currency);
  }
  await assert.rejects(service.createOrder('user', 'FREE'), /Invalid subscription/);
});

test('quarterly is rejected before any new order can reach Razorpay', async () => {
  const { createOrderBody } = await import('../src/validations/subscription.validation.ts');
  assert.equal(createOrderBody.safeParse({ plan: 'QUARTERLY' }).success, false);
  await assert.rejects(service.createOrder('user', 'QUARTERLY'), /Invalid subscription/);
});

test('active Play and lifetime customers cannot buy overlapping web access', async t => {
  for (const plan of ['MONTHLY', 'LIFETIME']) {
    const stub = t.mock.method(prisma.subscription, 'findFirst', async () => ({ plan }));
    await assert.rejects(service.createOrder('user', 'YEARLY'), { statusCode: 409 });
    stub.mock.restore();
  }
});

test('legacy quarterly verification requires captured payment and extends a Jan 31 renewal to April 30', async t => {
  const input = {
    plan: 'QUARTERLY', razorpay_order_id: 'order_test', razorpay_payment_id: 'pay_test',
    razorpay_signature: createHmac('sha256', 'test').update('order_test|pay_test').digest('hex'),
  };
  const notes = { plan: input.plan, userId: 'user' };
  const payment = { notes, userId: 'user', amount: 249, currency: 'INR', platform: 'RAZORPAY', status: 'PENDING' };
  t.mock.method(prisma.payment, 'findUnique', async ({ where }) => where.orderId ? payment : null);
  t.mock.method(razorpay.orders, 'fetch', async () => ({ notes }));
  const capture = { order_id: 'order_test', currency: 'INR', amount: 24900, status: 'authorized', created_at: 1 };
  t.mock.method(razorpay.payments, 'fetch', async () => capture);
  t.mock.method(prisma.user, 'findUnique', async () => ({ premiumUntil: new Date('2099-04-30T10:00:00Z'), isPremium: true, subscriptions: [], payments: [] }));
  t.mock.method(prisma.subscription, 'findFirst', async () => ({ id: 'sub', endDate: new Date('2099-04-30T10:00:00Z'), plan: 'QUARTERLY' }));
  t.mock.method(prisma.payment, 'findFirst', async () => null);
  const save = async ({ data }) => data;
  t.mock.method(prisma, '$transaction', async run => run({
    $queryRaw: async () => [],
    subscription: { updateMany: save, create: async ({ data }) => { assert.equal(data.endDate.toISOString(), '2099-04-30T10:00:00.000Z'); return data; }, findFirst: async () => ({ endDate: new Date('2099-01-31T10:00:00Z'), plan: 'MONTHLY' }) }, payment: { update: save, findUnique: async () => payment }, user: { update: save },
  }));
  await assert.rejects(service.verify('user', input), /not been captured/);
  capture.status = 'captured';
  await assert.rejects(service.verify('user', { ...input, plan: 'YEARLY' }), /mismatch/);
  const result = await service.verify('user', input);
  assert.equal(result.premiumUntil.toISOString(), '2099-04-30T10:00:00.000Z');
  assert.equal(result.currentPlan, 'QUARTERLY');
});
