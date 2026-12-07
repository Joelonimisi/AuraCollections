import fs from 'node:fs';
import path from 'node:path';

export type SupportedCurrency = 'USD' | 'EUR' | 'GBP' | 'NGN';
export type DeliveryOptionId = 'standard' | 'overnight' | 'green';

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

interface AuthenticatedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  idToken: string;
}

export interface InitializePaystackInput {
  items: Array<{ productId: string; quantity: number }>;
  currency?: string;
  deliveryOptionId?: string;
  promoCode?: string | null;
  customerName?: string;
  callbackUrl?: string;
}

export interface PaystackServerError extends Error {
  statusCode: number;
}

const CURRENCY_RATES: Record<SupportedCurrency, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  NGN: 1600,
};

const DELIVERY_PRICES_USD: Record<DeliveryOptionId, number> = {
  standard: 0,
  green: 5,
  overnight: 25,
};

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_PROMO_RE = /^[A-Z0-9]{3,20}$/;
const VALID_REFERENCE_RE = /^[A-Za-z0-9._-]{6,120}$/;

function createHttpError(statusCode: number, message: string): PaystackServerError {
  const err = new Error(message) as PaystackServerError;
  err.statusCode = statusCode;
  return err;
}

let cachedFirebaseConfig: FirebaseAppletConfig | null = null;

function getFirebaseConfig(): FirebaseAppletConfig {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf8');
  cachedFirebaseConfig = JSON.parse(raw) as FirebaseAppletConfig;
  return cachedFirebaseConfig;
}

function getPaystackSecretKey(): string {
  const raw = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  if (!raw || raw === 'MY_PAYSTACK_SECRET_KEY') return '';
  return raw;
}

export function getPaystackPublicStatus() {
  const key = getPaystackSecretKey();
  const mode = !key
    ? 'unconfigured'
    : key.startsWith('sk_live_')
      ? 'live'
      : 'test';

  return {
    configured: Boolean(key),
    mode,
    supportedCurrencies: ['NGN', 'USD', 'GBP', 'EUR'] as SupportedCurrency[],
  };
}

export async function verifyFirebaseCaller(
  authHeader: string | undefined
): Promise<AuthenticatedCaller> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw createHttpError(401, 'Sign in required before initializing payment.');
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    throw createHttpError(401, 'Invalid authentication token.');
  }

  const { apiKey } = getFirebaseConfig();
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );

  if (!res.ok) {
    throw createHttpError(401, 'Unable to verify user session. Please sign in again.');
  }

  const payload = (await res.json()) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
  };
  const user = payload.users?.[0];
  if (!user?.localId || !user?.email) {
    throw createHttpError(401, 'Authenticated account is missing an email address.');
  }

  return {
    uid: user.localId,
    email: user.email,
    emailVerified: Boolean(user.emailVerified),
    idToken,
  };
}

type FirestoreFieldValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
};

async function fetchFirestoreDocument(
  documentPath: string,
  idToken: string
): Promise<Record<string, FirestoreFieldValue> | null> {
  const { projectId, firestoreDatabaseId } = getFirebaseConfig();
  const dbId = firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/${documentPath}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    throw createHttpError(502, `Unable to verify catalog data (${res.status}).`);
  }
  const data = (await res.json()) as { fields?: Record<string, FirestoreFieldValue> };
  return data.fields ?? null;
}

function readFsNumber(field: FirestoreFieldValue | undefined, fallback = 0): number {
  if (!field) return fallback;
  if (typeof field.doubleValue === 'number') return field.doubleValue;
  if (typeof field.integerValue === 'string') return Number(field.integerValue);
  return fallback;
}

function readFsString(field: FirestoreFieldValue | undefined, fallback = ''): string {
  return typeof field?.stringValue === 'string' ? field.stringValue : fallback;
}

function readFsBool(field: FirestoreFieldValue | undefined, fallback = false): boolean {
  return typeof field?.booleanValue === 'boolean' ? field.booleanValue : fallback;
}

function sanitizeCallbackUrl(rawCallback: string | undefined, requestHost: string | undefined): string | undefined {
  if (!rawCallback) return undefined;
  try {
    const parsed = new URL(rawCallback);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;

    const allowedHosts = new Set<string>();
    if (requestHost) allowedHosts.add(requestHost.toLowerCase());
    if (process.env.VERCEL_URL) allowedHosts.add(process.env.VERCEL_URL.toLowerCase());
    if (process.env.APP_URL) {
      try {
        allowedHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
      } catch {
        // ignore invalid APP_URL
      }
    }

    if (allowedHosts.size > 0 && !allowedHosts.has(parsed.host.toLowerCase())) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export async function initializePaystackTransaction(params: {
  caller: AuthenticatedCaller;
  input: InitializePaystackInput;
  requestHost?: string;
}) {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    throw createHttpError(
      503,
      'Paystack is not configured yet. Add PAYSTACK_SECRET_KEY in AI Studio Secrets or Vercel Environment Variables.'
    );
  }

  const { caller, input, requestHost } = params;
  const currencyRaw = String(input.currency || 'NGN').toUpperCase();
  if (!(currencyRaw in CURRENCY_RATES)) {
    throw createHttpError(400, 'Unsupported billing currency.');
  }
  const currency = currencyRaw as SupportedCurrency;

  const deliveryIdRaw = String(input.deliveryOptionId || 'standard');
  if (!(deliveryIdRaw in DELIVERY_PRICES_USD)) {
    throw createHttpError(400, 'Invalid delivery option.');
  }
  const deliveryOptionId = deliveryIdRaw as DeliveryOptionId;

  if (!Array.isArray(input.items) || input.items.length === 0 || input.items.length > 30) {
    throw createHttpError(400, 'Cart must contain between 1 and 30 items.');
  }

  // Authoritative catalog pricing & stock verification
  let subtotalUsd = 0;
  const itemTitles: string[] = [];

  for (const line of input.items) {
    const productId = String(line?.productId || '').trim();
    const qty = Math.round(Number(line?.quantity || 0));
    if (!VALID_DOC_ID_RE.test(productId) || !Number.isFinite(qty) || qty < 1 || qty > 50) {
      throw createHttpError(400, 'Invalid cart item or quantity.');
    }

    const productFields = await fetchFirestoreDocument(
      `products/${encodeURIComponent(productId)}`,
      caller.idToken
    );
    if (!productFields) {
      throw createHttpError(400, `Catalog item "${productId}" was not found.`);
    }

    const unitPriceUsd = readFsNumber(productFields.price, 0);
    const stockCount = readFsNumber(productFields.stockCount, 0);
    const title = readFsString(productFields.title, productId);

    if (unitPriceUsd <= 0) {
      throw createHttpError(400, `Invalid pricing for "${title}".`);
    }
    if (stockCount < qty) {
      throw createHttpError(400, `"${title}" only has ${stockCount} left in stock.`);
    }

    subtotalUsd += unitPriceUsd * qty;
    itemTitles.push(title);
  }

  // Authoritative Gold loyalty & promo lookup
  const profileFields = await fetchFirestoreDocument(
    `users/${encodeURIComponent(caller.uid)}`,
    caller.idToken
  );
  const points = readFsNumber(profileFields?.points, 0);
  const annualSpend = readFsNumber(profileFields?.annualSpend, 0);
  const isGoldMember = points >= 500 || annualSpend >= 1000;

  let discountUsd = isGoldMember ? Math.round(subtotalUsd * 0.05 * 100) / 100 : 0;
  let appliedPromoCode: string | null = null;

  if (input.promoCode) {
    const normalizedCode = String(input.promoCode).trim().toUpperCase();
    if (!VALID_PROMO_RE.test(normalizedCode)) {
      throw createHttpError(400, 'Invalid promo code format.');
    }
    const promoFields = await fetchFirestoreDocument(
      `promoCodes/${encodeURIComponent(normalizedCode)}`,
      caller.idToken
    );
    if (promoFields && readFsBool(promoFields.active, false)) {
      const promoType = readFsString(promoFields.type, 'percent');
      const promoVal = readFsNumber(promoFields.value, 0);
      if (promoType === 'percent') {
        discountUsd += Math.round(((subtotalUsd * promoVal) / 100) * 100) / 100;
      } else {
        discountUsd += promoVal;
      }
      appliedPromoCode = normalizedCode;
    }
  }

  discountUsd = Math.min(subtotalUsd, discountUsd);
  const shippingUsd = DELIVERY_PRICES_USD[deliveryOptionId];
  const taxUsd = Math.round(subtotalUsd * 0.08 * 100) / 100;
  const totalUsd = Math.max(0, subtotalUsd - discountUsd + shippingUsd + taxUsd);

  const exchangeRate = CURRENCY_RATES[currency];
  const rawConverted = totalUsd * exchangeRate;
  const chargedTotal =
    currency === 'NGN' ? Math.round(rawConverted) : Math.round(rawConverted * 100) / 100;
  const amountSubunit = Math.max(100, Math.round(chargedTotal * 100));

  const reference = `AURA-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const itemsSummary =
    itemTitles.length === 1
      ? itemTitles[0]
      : `${itemTitles[0]} + ${itemTitles.length - 1} more`;

  const safeCallback = sanitizeCallbackUrl(input.callbackUrl, requestHost);

  const paystackPayload: Record<string, unknown> = {
    email: caller.email,
    amount: amountSubunit,
    currency,
    reference,
    metadata: {
      userId: caller.uid,
      customerName: String(input.customerName || caller.email).slice(0, 80),
      deliveryOptionId,
      promoCode: appliedPromoCode,
      itemsSummary: itemsSummary.slice(0, 180),
      expectedAmountSubunit: amountSubunit,
      expectedCurrency: currency,
      totalUsd,
    },
  };
  if (safeCallback) {
    paystackPayload.callback_url = safeCallback;
  }

  const psRes = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(paystackPayload),
  });

  const psData = (await psRes.json()) as {
    status?: boolean;
    message?: string;
    data?: {
      authorization_url?: string;
      access_code?: string;
      reference?: string;
    };
  };

  if (!psRes.ok || !psData.status || !psData.data?.access_code || !psData.data?.authorization_url) {
    throw createHttpError(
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
    subtotalUsd,
    shippingUsd,
    discountUsd,
    taxUsd,
    totalUsd,
  };
}

export async function verifyPaystackTransaction(params: {
  caller: AuthenticatedCaller;
  reference: string;
}) {
  const secretKey = getPaystackSecretKey();
  if (!secretKey) {
    throw createHttpError(
      503,
      'Paystack is not configured on the server (missing PAYSTACK_SECRET_KEY).'
    );
  }

  const ref = String(params.reference || '').trim();
  if (!VALID_REFERENCE_RE.test(ref)) {
    throw createHttpError(400, 'Invalid Paystack transaction reference.');
  }

  const psRes = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`,
    {
      headers: {
        Authorization: `Bearer ${secretKey}`,
      },
    }
  );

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
      metadata?: {
        userId?: string;
        expectedAmountSubunit?: number;
        expectedCurrency?: string;
      };
    };
  };

  if (!psRes.ok || !psData.status || !psData.data) {
    throw createHttpError(400, psData.message || 'Unable to verify transaction with Paystack.');
  }

  const tx = psData.data;
  if (tx.status !== 'success') {
    throw createHttpError(
      400,
      `Payment status is "${tx.status || 'incomplete'}" (${tx.gateway_response || 'not completed'}).`
    );
  }

  if (String(tx.metadata?.userId || '') !== params.caller.uid) {
    throw createHttpError(403, 'Payment reference does not belong to the signed-in account.');
  }

  const expectedSubunit = Number(tx.metadata?.expectedAmountSubunit || 0);
  if (expectedSubunit > 0 && Number(tx.amount || 0) < expectedSubunit) {
    throw createHttpError(400, 'Paid amount does not match the order total.');
  }

  return {
    verified: true,
    reference: String(tx.reference || ref),
    status: String(tx.status),
    channel: String(tx.channel || 'card'),
    currency: String(tx.currency || tx.metadata?.expectedCurrency || 'NGN'),
    amountSubunit: Number(tx.amount || 0),
    paidAt: String(tx.paid_at || new Date().toISOString()),
    gatewayResponse: String(tx.gateway_response || 'Approved'),
  };
}
