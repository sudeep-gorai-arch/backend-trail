import { createHmac, timingSafeEqual } from 'node:crypto';
import { RequestHandler } from 'express';
import { env } from '../config/env';
import prisma from '../config/prisma';
import { subscriptionService } from '../services/subscription.service';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';

export const verifyWebhookSignature = (raw: Buffer, signature: string, secret: string) => {
  if (!secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  return timingSafeEqual(createHmac('sha256', secret).update(raw).digest(), Buffer.from(signature, 'hex'));
};
export const razorpayWebhook: RequestHandler = asyncHandler(async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !verifyWebhookSignature(req.body, req.get('x-razorpay-signature') || '', env.RAZORPAY_WEBHOOK_SECRET)) {
    throw ApiError.unauthorized('Invalid webhook signature.');
  }
  let event: any;
  try { event = JSON.parse(req.body.toString('utf8')); } catch { throw ApiError.badRequest('Invalid webhook body.'); }
  if (event?.event !== 'payment.captured') { res.sendStatus(204); return; }
  const entity = event?.payload?.payment?.entity;
  if (typeof entity?.id !== 'string' || typeof entity?.order_id !== 'string') throw ApiError.badRequest('Invalid payment event.');
  const payment = await prisma.payment.findUnique({ where: { orderId: entity.order_id } });
  if (!payment || payment.platform !== 'RAZORPAY') { res.sendStatus(204); return; }
  const notes = payment.notes as Record<string, any> | null;
  // The signed event identifies the order; verify() independently fetches the captured payment and amount.
  const signature = createHmac('sha256', env.RAZORPAY_KEY_SECRET).update(entity.order_id + '|' + entity.id).digest('hex');
  await subscriptionService.verify(payment.userId, {
    plan: notes?.plan, razorpay_order_id: entity.order_id, razorpay_payment_id: entity.id, razorpay_signature: signature,
  });
  res.sendStatus(204);
});
