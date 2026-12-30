import {
  amountSubunitFor,
  currencyRatesFromEnv,
  type CurrencyCode,
  type DeliveryOptionId,
} from '../../shared/pricing.js';
import { serverDb, serverGetter, type Caller } from './serverDb.js';
import { httpError } from './http.js';
import {
  encodeMetadataItems,
  encodeShipping,
  normalizeLines,
  normalizeShipping,
  quoteOrder,
  type OrderMetadata,
} from './orders.js';

export type { CurrencyCode, DeliveryOptionId };
export type PaystackServerError = Error & { statusCode: number };

export interface InitializePaystackInput {
  items: Array<{ productId: string; quantity: number; size?: string; color?: string }>;
  currency?: string;
  deliveryOptionId?: string;
  promoCode?: string | null;
  customerName?: string;
  callbackUrl?: string;
  shipping?: unknown;
}

const VALID_REFERENCE_RE = /^[A-Za-z0-9._-]{6,120}$/;

export function getPaystackSecretKey(): string {
  const raw = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!raw || raw === 'MY_PAYSTACK_SECRET_KEY') return '';
  return raw;
}

export function requirePaystackSecret(): string {
  const key = getPaystackSecretKey();
  if (!key) {
    throw httpError(503, 'Paystack is not configured on the server (missing PAYSTACK_SECRET_KEY).');
  }
  return key;
}

function sanitizeCallbackUrl(rawCallback: string | undefined, requestHost: string | undefined): string | undefined {
  if (!rawCallback) return undefined;
  try {
    const parsed = new URL(rawCallback);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    const allowedHosts = new Set<string>();
    // Only deployment-configured hosts are trusted; request Host headers are
    // spoofable and are used only when no configured host exists (local dev).
    if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
      allowedHosts.add(process.env.VERCEL_PROJECT_PRODUCTION_URL.toLowerCase());
    }
    if (process.env.VERCEL_URL) allowedHosts.add(process.env.VERCEL_URL.toLowerCase());
    if (process.env.APP_URL) {
      try {
        allowedHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
      } catch {
        // ignore invalid APP_URL
      }
    }
    if (allowedHosts.size === 0 && requestHost) allowedHosts.add(requestHost.toLowerCase());
    if (allowedHosts.size > 0 && !allowedHosts.has(parsed.host.toLowerCase())) return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export async function initializePaystackTransaction(params: {
  caller: Caller;
  input: InitializePaystackInput;
  requestHost?: string;
}) {
  const secretKey = requirePaystackSecret();
  const { caller, input, requestHost } = params;
  if (!caller.emailVerified) {
    throw httpError(403, 'Please verify your email address before checking out.');
  }

  const currencyRaw = String(input.currency || 'NGN').toUpperCase();
  const rates = currencyRatesFromEnv(process.env);
  if (!(currencyRaw in rates)) throw httpError(400, 'Unsupported billing currency.');
  const currency = currencyRaw as CurrencyCode;

  const deliveryRaw = String(input.deliveryOptionId || 'standard');
  if (!['standard', 'overnight', 'green'].includes(deliveryRaw)) {
    throw httpError(400, 'Invalid delivery option.');
  }
  const deliveryOptionId = deliveryRaw as DeliveryOptionId;

  const lines = normalizeLines(input.items);
  const shipping = normalizeShipping(input.shipping);
  const quote = await quoteOrder(serverGetter(serverDb()), {
    uid: caller.uid,
    lines,
    deliveryOptionId,
    promoCode: input.promoCode ?? null,
  });
  const b = quote.breakdown;
  const { chargedTotal, amountSubunit, exchangeRate } = amountSubunitFor(b.totalUsd, currency, rates);
  const reference = `AURA-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;

  const metadata: OrderMetadata = {
    userId: caller.uid,
    customerName: String(input.customerName || shipping.fullName || caller.email).slice(0, 80),
    deliveryOptionId,
    promoCode: quote.appliedPromoCode,
    expectedAmountSubunit: amountSubunit,
    expectedCurrency: currency,
    subtotalUsd: b.subtotalUsd,
    discountUsd: b.discountUsd,
    shippingUsd: b.shippingUsd,
    taxUsd: b.taxUsd,
    totalUsd: b.totalUsd,
    itemsSummary: quote.itemsSummary.slice(0, 180),
    auraItems: encodeMetadataItems(lines),
    auraShip: encodeShipping(shipping),
  };

  const payload: Record<string, unknown> = {
    email: caller.email,
    amount: amountSubunit,
    currency,
    reference,
    metadata,
  };
  const safeCallback = sanitizeCallbackUrl(input.callbackUrl, requestHost);
  if (safeCallback) payload.callback_url = safeCallback;

  const psRes = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const psData = (await psRes.json()) as {
    status?: boolean;
    message?: string;
    data?: { authorization_url?: string; access_code?: string; reference?: string };
  };
  if (!psRes.ok || !psData.status || !psData.data?.access_code || !psData.data?.authorization_url) {
    throw httpError(
      psRes.status >= 400 && psRes.status < 500 ? 400 : 502,
      psData.message || 'Paystack could not initialize this transaction.'
    );
  }

  return {
    reference: psData.data.reference || reference,
    access_code: psData.data.access_code,
    authorization_url: psData.data.authorization_url,
    amountSubunit,
    chargedTotal,
    currency,
    exchangeRate,
    subtotalUsd: b.subtotalUsd,
    shippingUsd: b.shippingUsd,
    discountUsd: b.discountUsd,
    taxUsd: b.taxUsd,
    totalUsd: b.totalUsd,
  };
}

export interface VerifiedTransaction {
  reference: string;
  channel: string;
  currency: string;
  amountSubunit: number;
  paidAt: string;
  customerEmail: string;
  metadata: OrderMetadata;
}

/** Verify with Paystack and enforce exact amount + currency against the
 *  server-set metadata. Throws on any mismatch. */
export async function fetchVerifiedTransaction(reference: string): Promise<VerifiedTransaction> {
  const secretKey = requirePaystackSecret();
  const ref = String(reference || '').trim();
  if (!VALID_REFERENCE_RE.test(ref)) throw httpError(400, 'Invalid Paystack transaction reference.');

  const psRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  const psData = (await psRes.json()) as {
    status?: boolean;
    message?: string;
    data?: {
      status?: string;
      reference?: string;
      amount?: number;
      currency?: string;
      channel?: string;
      paid_at?: string;
      gateway_response?: string;
      customer?: { email?: string };
      metadata?: Partial<OrderMetadata>;
    };
  };
  if (!psRes.ok || !psData.status || !psData.data) {
    throw httpError(400, psData.message || 'Unable to verify transaction with Paystack.');
  }
  const tx = psData.data;
  if (tx.status !== 'success') {
    throw httpError(400, `Payment status is "${tx.status || 'incomplete'}" (${tx.gateway_response || 'not completed'}).`);
  }
  const metadata = tx.metadata as OrderMetadata | undefined;
  if (!metadata?.userId || !metadata.expectedAmountSubunit || !metadata.expectedCurrency) {
    throw httpError(400, 'Payment metadata is incomplete and cannot be matched to an order.');
  }
  if (Number(tx.amount || 0) !== Number(metadata.expectedAmountSubunit)) {
    throw httpError(400, 'Paid amount does not match the order total.');
  }
  if (String(tx.currency || '') !== String(metadata.expectedCurrency)) {
    throw httpError(400, 'Paid currency does not match the order currency.');
  }
  return {
    reference: String(tx.reference || ref),
    channel: String(tx.channel || 'card'),
    currency: String(tx.currency),
    amountSubunit: Number(tx.amount),
    paidAt: String(tx.paid_at || new Date().toISOString()),
    customerEmail: String(tx.customer?.email || ''),
    metadata,
  };
}

export async function verifyPaystackTransaction(params: { caller: Caller; reference: string }) {
  const tx = await fetchVerifiedTransaction(params.reference);
  if (tx.metadata.userId !== params.caller.uid) {
    throw httpError(403, 'Payment reference does not belong to the signed-in account.');
  }
  return {
    verified: true,
    reference: tx.reference,
    status: 'success',
    channel: tx.channel,
    currency: tx.currency,
    amountSubunit: tx.amountSubunit,
    paidAt: tx.paidAt,
    gatewayResponse: 'Approved',
  };
}
