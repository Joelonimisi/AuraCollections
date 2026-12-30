import { CurrencyCode, DeliveryOption, Order, ShippingAddress } from '../types/aura';

export interface PaystackGatewayConfig {
  configured: boolean;
  mode: 'live' | 'test' | 'unconfigured';
  supportedCurrencies: CurrencyCode[];
}

export interface PaystackInitResponse {
  reference: string;
  access_code: string;
  authorization_url: string;
  amountSubunit: number;
  chargedTotal: number;
  currency: CurrencyCode;
  exchangeRate: number;
  subtotalUsd: number;
  shippingUsd: number;
  discountUsd: number;
  taxUsd: number;
  totalUsd: number;
}

export interface PaystackVerifyResponse {
  verified: boolean;
  reference: string;
  status: string;
  channel: string;
  currency: string;
  amountSubunit: number;
  paidAt: string;
  gatewayResponse: string;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(`Unexpected response from payment server (${res.status}).`);
    }
  }
  if (!res.ok) {
    const msg =
      typeof data.error === 'string' && data.error
        ? data.error
        : `Payment request failed (${res.status}).`;
    throw new Error(msg);
  }
  return data as unknown as T;
}

export async function fetchPaystackConfig(): Promise<PaystackGatewayConfig> {
  const res = await fetch('/api/paystack/config', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  return parseJsonOrThrow<PaystackGatewayConfig>(res);
}

export async function initializePaystackCheckout(
  idToken: string,
  payload: {
    items: Array<{ productId: string; quantity: number; size?: string; color?: string }>;
    currency: CurrencyCode;
    deliveryOptionId: DeliveryOption['id'];
    promoCode?: string | null;
    customerName: string;
    callbackUrl?: string;
    shipping: Omit<ShippingAddress, 'id'>;
  }
): Promise<PaystackInitResponse> {
  const res = await fetch('/api/paystack/initialize', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<PaystackInitResponse>(res);
}

export async function verifyPaystackPayment(
  idToken: string,
  reference: string
): Promise<PaystackVerifyResponse> {
  const res = await fetch('/api/paystack/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ reference }),
  });
  return parseJsonOrThrow<PaystackVerifyResponse>(res);
}

export interface CompleteOrderResponse {
  order: Order;
  alreadyExisted: boolean;
  earnedPoints: number;
  points: number;
  annualSpend: number;
}

/** Server creates the order from the verified payment — the client never
 *  writes orders, stock, or loyalty points directly. Idempotent per reference. */
export async function completeOrderOnServer(
  idToken: string,
  reference: string
): Promise<CompleteOrderResponse> {
  const res = await fetch('/api/orders/complete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ reference }),
  });
  return parseJsonOrThrow<CompleteOrderResponse>(res);
}

export interface CancelOrderResponse {
  orderId: string;
  status: string;
  alreadyCancelled: boolean;
  restocked: boolean;
  refundStatus: 'none' | 'pending' | 'refunded' | 'failed';
  refundMessage?: string;
}

/** Server cancels with restock-once + Paystack refund when paid. */
export async function cancelOrderOnServer(
  idToken: string,
  orderId: string
): Promise<CancelOrderResponse> {
  const res = await fetch('/api/orders/cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ orderId }),
  });
  return parseJsonOrThrow<CancelOrderResponse>(res);
}
