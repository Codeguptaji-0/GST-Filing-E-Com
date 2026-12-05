/**
 * Razorpay Payments integration for SellerStack Rs.49/month All-Access Pass.
 * Uses Razorpay Orders REST API + timing-safe HMAC-SHA256 signature verification.
 */
import crypto from 'crypto';

export const PLAN_CODE = 'sellerstack_all_access_monthly';
export const PLAN_NAME = 'SellerStack All-Access Pass';
export const PLAN_AMOUNT_INR = 49;
export const PLAN_AMOUNT_PAISE = 4900;
export const PLAN_CURRENCY = 'INR';
export const TRIAL_DAYS = 15;
export const BILLING_CYCLE_DAYS = 30;

export interface RazorpayPublicConfig {
  configured: boolean;
  keyId: string | null;
  planCode: string;
  planName: string;
  amountInr: number;
  amountPaise: number;
  currency: string;
  trialDays: number;
  billingCycleDays: number;
}

export function getRazorpayPublicConfig(): RazorpayPublicConfig {
  const keyId = (process.env.RAZORPAY_KEY_ID ?? '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
  const configured = keyId.length > 0 && keySecret.length > 0;

  return {
    configured,
    keyId: configured ? keyId : null,
    planCode: PLAN_CODE,
    planName: PLAN_NAME,
    amountInr: PLAN_AMOUNT_INR,
    amountPaise: PLAN_AMOUNT_PAISE,
    currency: PLAN_CURRENCY,
    trialDays: TRIAL_DAYS,
    billingCycleDays: BILLING_CYCLE_DAYS,
  };
}

export interface RazorpayOrderResponse {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

export async function createRazorpayOrder(params: {
  uid: string;
  email: string;
}): Promise<RazorpayOrderResponse> {
  const keyId = (process.env.RAZORPAY_KEY_ID ?? '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
  if (!keyId || !keySecret) {
    throw new Error('RAZORPAY_NOT_CONFIGURED');
  }

  const shortUid = params.uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
  const receipt = `ss_${shortUid}_${Date.now().toString(36)}`.slice(0, 40);
  const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: PLAN_AMOUNT_PAISE,
      currency: PLAN_CURRENCY,
      receipt,
      notes: {
        uid: params.uid,
        email: params.email,
        planCode: PLAN_CODE,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Razorpay order creation failed (${response.status}): ${errText.slice(0, 200)}`);
  }

  return (await response.json()) as RazorpayOrderResponse;
}

function timingSafeHexEquals(expectedHex: string, providedHex: string): boolean {
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(providedHex, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyRazorpayPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  const keySecret = (process.env.RAZORPAY_KEY_SECRET ?? '').trim();
  if (!keySecret) return false;

  const payload = `${params.orderId}|${params.paymentId}`;
  const expected = crypto.createHmac('sha256', keySecret).update(payload).digest('hex');
  return timingSafeHexEquals(expected, params.signature.trim());
}

export function verifyRazorpayWebhookSignature(rawBody: Buffer, signature: string): boolean {
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET ?? '').trim();
  if (!webhookSecret || !signature) return false;

  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  return timingSafeHexEquals(expected, signature.trim());
}
