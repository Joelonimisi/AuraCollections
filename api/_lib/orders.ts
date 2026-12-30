import {
  aggregateQuantities,
  amountSubunitFor,
  computeTotals,
  currencyRatesFromEnv,
  DELIVERY_LABELS,
  earnedPointsForSubtotal,
  isGoldMember,
  taxRateFromEnv,
  validatePromo,
  type CurrencyCode,
  type DeliveryOptionId,
  type PriceBreakdown,
  type PromoTerms,
} from '../../shared/pricing.js';
import { httpError } from './http.js';
import { SERVER_TIMESTAMP, type ServerDb } from './serverDb.js';

export interface CheckoutLine {
  productId: string;
  quantity: number;
  size?: string;
  color?: string;
}

export interface ShippingInput {
  fullName: string;
  street: string;
  unit?: string;
  city: string;
  state: string;
  postalCode: string;
  phone?: string;
  country?: string;
}

export interface OrderMetadata {
  userId: string;
  customerName: string;
  deliveryOptionId: DeliveryOptionId;
  promoCode: string | null;
  expectedAmountSubunit: number;
  expectedCurrency: CurrencyCode;
  subtotalUsd: number;
  discountUsd: number;
  shippingUsd: number;
  taxUsd: number;
  totalUsd: number;
  itemsSummary: string;
  auraItems: string; // JSON: [productId, quantity, size, color][]
  auraShip: string; // JSON shipping snapshot (compact keys)
}

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function normalizeLines(raw: unknown): CheckoutLine[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 30) {
    throw httpError(400, 'Cart must contain between 1 and 30 items.');
  }
  return raw.map((line) => {
    const l = line as Partial<CheckoutLine>;
    const productId = String(l?.productId || '').trim();
    const quantity = Math.round(Number(l?.quantity || 0));
    if (!VALID_DOC_ID_RE.test(productId) || !Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
      throw httpError(400, 'Invalid cart item or quantity.');
    }
    return {
      productId,
      quantity,
      size: String(l?.size || 'One Size').slice(0, 32),
      color: String(l?.color || '').slice(0, 40),
    };
  });
}

export function encodeMetadataItems(lines: CheckoutLine[]): string {
  return JSON.stringify(lines.map((l) => [l.productId, l.quantity, l.size || '', l.color || '']));
}

export function decodeMetadataItems(raw: unknown): CheckoutLine[] | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown[];
    return normalizeLines(
      parsed.map((entry) => {
        const [productId, quantity, size, color] = entry as [string, number, string, string];
        return { productId, quantity, size, color };
      })
    );
  } catch {
    return null;
  }
}

export function encodeShipping(ship: ShippingInput): string {
  return JSON.stringify({
    n: ship.fullName.slice(0, 80),
    s: ship.street.slice(0, 160),
    u: (ship.unit || '').slice(0, 60),
    c: ship.city.slice(0, 80),
    st: ship.state.slice(0, 40),
    pc: ship.postalCode.slice(0, 20),
    ph: (ship.phone || '').slice(0, 24),
    co: (ship.country || 'Nigeria').slice(0, 40),
  });
}

export function decodeShipping(raw: unknown): ShippingInput | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const p = JSON.parse(raw) as Record<string, string>;
    if (!p.n || !p.s || !p.c) return null;
    return {
      fullName: p.n, street: p.s, unit: p.u || '', city: p.c,
      state: p.st || '', postalCode: p.pc || '', phone: p.ph || '', country: p.co || 'Nigeria',
    };
  } catch {
    return null;
  }
}

export function normalizeShipping(raw: unknown): ShippingInput {
  const s = (raw || {}) as Partial<ShippingInput>;
  const ship: ShippingInput = {
    fullName: String(s.fullName || '').trim().slice(0, 80),
    street: String(s.street || '').trim().slice(0, 160),
    unit: String(s.unit || '').trim().slice(0, 60),
    city: String(s.city || '').trim().slice(0, 80),
    state: String(s.state || '').trim().slice(0, 40),
    postalCode: String(s.postalCode || '').trim().slice(0, 20),
    phone: String(s.phone || '').trim().slice(0, 24),
    country: String(s.country || 'Nigeria').trim().slice(0, 40),
  };
  if (!ship.fullName || !ship.street || !ship.city || !ship.state) {
    throw httpError(400, 'Please complete the shipping address (name, street, city, state).');
  }
  return ship;
}

type Getter = (path: string) => Promise<Record<string, unknown> | null>;

export interface Quote {
  breakdown: PriceBreakdown;
  items: Array<{ productId: string; title: string; variantSummary: string; price: number; quantity: number }>;
  itemsSummary: string;
  appliedPromoCode: string | null;
  promo: PromoTerms | null;
  userRedemptions: number;
  points: number;
  annualSpend: number;
  profileExists: boolean;
  stockByProduct: Map<string, number>;
}

function promoTermsFrom(data: Record<string, unknown>): PromoTerms {
  const expiresRaw = data.expiresAt as
    | string
    | number
    | { toMillis?: () => number }
    | undefined;
  const expiresAtMs =
    typeof expiresRaw === 'string'
      ? Date.parse(expiresRaw) || null
      : typeof expiresRaw === 'number'
        ? expiresRaw
        : expiresRaw?.toMillis
          ? expiresRaw.toMillis()
          : null;
  return {
    type: data.type === 'fixed' ? 'fixed' : 'percent',
    value: Number(data.value || 0),
    active: Boolean(data.active),
    expiresAtMs,
    usageLimit: typeof data.usageLimit === 'number' ? data.usageLimit : null,
    perUserLimit: typeof data.perUserLimit === 'number' ? data.perUserLimit : null,
    usedCount: Number(data.usedCount || 0),
    minSubtotalUsd: typeof data.minSubtotal === 'number' ? data.minSubtotal : null,
  };
}

export async function quoteOrder(
  get: Getter,
  params: { uid: string; lines: CheckoutLine[]; deliveryOptionId: DeliveryOptionId; promoCode?: string | null }
): Promise<Quote> {
  const aggregated = aggregateQuantities(params.lines);
  const productData = new Map<string, Record<string, unknown>>();
  for (const productId of aggregated.keys()) {
    const data = await get(`products/${productId}`);
    if (!data) throw httpError(400, `Catalog item "${productId}" was not found.`);
    productData.set(productId, data);
  }

  let subtotalUsd = 0;
  const stockByProduct = new Map<string, number>();
  for (const [productId, qty] of aggregated) {
    const data = productData.get(productId)!;
    const price = Number(data.price || 0);
    const stock = Number(data.stockCount || 0);
    const title = String(data.title || productId);
    if (price <= 0) throw httpError(400, `Invalid pricing for "${title}".`);
    if (stock < qty) throw httpError(400, `"${title}" only has ${stock} left in stock.`);
    stockByProduct.set(productId, stock);
    subtotalUsd += price * qty;
  }

  const profile = await get(`users/${params.uid}`);
  const points = Number(profile?.points || 0);
  const annualSpend = Number(profile?.annualSpend || 0);

  let promo: PromoTerms | null = null;
  let appliedPromoCode: string | null = null;
  let promoDiscountUsd = 0;
  let userRedemptions = 0;
  if (params.promoCode) {
    const code = params.promoCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{3,20}$/.test(code)) throw httpError(400, 'Invalid promo code format.');
    const promoData = await get(`promoCodes/${code}`);
    if (!promoData) throw httpError(400, 'Promo code is invalid or expired.');
    promo = promoTermsFrom(promoData);
    const redemption = await get(`promoRedemptions/${code}_${params.uid}`);
    userRedemptions = Number(redemption?.count || 0);
    const verdict = validatePromo(promo, { subtotalUsd, userRedemptions, nowMs: Date.now() });
    if (!verdict.ok) throw httpError(400, 'Promo code is invalid or expired.');
    promoDiscountUsd = verdict.discountUsd;
    appliedPromoCode = code;
  }

  const breakdown = computeTotals({
    subtotalUsd,
    goldDiscount: isGoldMember(points, annualSpend),
    promoDiscountUsd,
    deliveryOptionId: params.deliveryOptionId,
    taxRate: taxRateFromEnv(process.env),
  });

  const items = params.lines.map((line) => {
    const data = productData.get(line.productId)!;
    const size = line.size || String(data.defaultSize || 'One Size');
    const color = line.color || String(data.defaultColor || '');
    return {
      productId: line.productId,
      title: String(data.title || line.productId).slice(0, 120),
      variantSummary: (size === 'One Size' ? color : `Size ${size} · ${color}`).slice(0, 80),
      price: Number(data.price || 0),
      quantity: line.quantity,
    };
  });
  const itemsSummary =
    items.length === 1 ? items[0].title : `${items[0].title} + ${items.length - 1} more`;

  return {
    breakdown, items, itemsSummary, appliedPromoCode, promo,
    userRedemptions, points, annualSpend, profileExists: Boolean(profile), stockByProduct,
  };
}

export interface CompletedOrder {
  order: Record<string, unknown> & { id: string };
  alreadyExisted: boolean;
  earnedPoints: number;
  points: number;
  annualSpend: number;
}

/**
 * Create the order for a verified Paystack transaction, exactly once.
 * Safe to call from both the checkout endpoint and the webhook: the
 * consumedReferences/{reference} doc is the idempotency lock.
 */
export async function completePaidOrder(
  db: ServerDb,
  params: {
    reference: string;
    channel: string;
    metadata: OrderMetadata;
    customerEmail: string;
  }
): Promise<CompletedOrder> {
  const { reference, metadata } = params;
  const lines = decodeMetadataItems(metadata.auraItems);
  const shipping = decodeShipping(metadata.auraShip);
  if (!lines || !shipping) {
    throw httpError(400, 'Payment metadata is incomplete; support has been notified via the order reference.');
  }
  const rates = currencyRatesFromEnv(process.env);
  const { chargedTotal, exchangeRate } = amountSubunitFor(metadata.totalUsd, metadata.expectedCurrency, rates);
  const earnedPoints = earnedPointsForSubtotal(metadata.subtotalUsd);
  const suffix = reference.replace(/[^A-Za-z0-9]/g, '').slice(-12).toUpperCase();
  const orderId = `ORD-${suffix}`;

  return db.runTransaction(async (tx) => {
    const consumed = await tx.get(`consumedReferences/${reference}`);
    if (consumed) {
      const existingId = String(consumed.orderId || orderId);
      const existing = await tx.get(`orders/${existingId}`);
      const profile = await tx.get(`users/${metadata.userId}`);
      return {
        order: { id: existingId, ...(existing ?? {}) },
        alreadyExisted: true,
        earnedPoints: 0,
        points: Number(profile?.points || 0),
        annualSpend: Number(profile?.annualSpend || 0),
      };
    }

    const get: Getter = (path) => tx.get(path);
    // Re-price + re-validate stock/promo inside the transaction. Totals on the
    // order come from the server-set initialize metadata (what was charged);
    // a catalog price drift since initialize does not change the paid amount.
    const quote = await quoteOrder(get, {
      uid: metadata.userId,
      lines,
      deliveryOptionId: metadata.deliveryOptionId,
      promoCode: metadata.promoCode,
    });
    const cartDocs = await tx.list(`users/${metadata.userId}/cartItems`);

    const now = SERVER_TIMESTAMP;
    const addressSummary =
      `${shipping.street}${shipping.unit ? `, ${shipping.unit}` : ''}, ${shipping.city}, ${shipping.state} ${shipping.postalCode}`.slice(0, 240);
    const orderDoc: Record<string, unknown> = {
      userId: metadata.userId,
      customerEmail: params.customerEmail.slice(0, 160),
      customerName: metadata.customerName.slice(0, 80),
      customerPhone: (shipping.phone || '').slice(0, 24),
      country: (shipping.country || 'Nigeria').slice(0, 40),
      items: quote.items,
      itemsSummary: metadata.itemsSummary.slice(0, 180),
      subtotal: metadata.subtotalUsd,
      shippingCost: metadata.shippingUsd,
      discount: metadata.discountUsd,
      tax: metadata.taxUsd,
      total: metadata.totalUsd,
      currency: metadata.expectedCurrency,
      exchangeRate,
      chargedTotal,
      paymentProvider: 'paystack',
      paymentReference: reference,
      paymentStatus: 'paid',
      paymentChannel: params.channel.slice(0, 40),
      deliveryOptionId: metadata.deliveryOptionId,
      deliveryMethod: DELIVERY_LABELS[metadata.deliveryOptionId].label,
      eta: DELIVERY_LABELS[metadata.deliveryOptionId].etaText,
      addressSummary,
      status: 'confirmed',
      trackingNumber: `AURA-${suffix}`,
      earnedPoints,
      restocked: false,
      refundStatus: 'none',
      createdAt: now,
      updatedAt: now,
    };
    if (metadata.promoCode) orderDoc.promoCode = metadata.promoCode;

    tx.set(`orders/${orderId}`, orderDoc);
    tx.set(`consumedReferences/${reference}`, {
      orderId,
      userId: metadata.userId,
      createdAt: now,
    });

    const aggregated = aggregateQuantities(lines);
    for (const [productId, qty] of aggregated) {
      tx.update(`products/${productId}`, {
        stockCount: (quote.stockByProduct.get(productId) ?? 0) - qty,
        updatedAt: now,
      });
    }
    cartDocs.forEach((d) => tx.delete(d.path));

    const nextPoints = quote.points + earnedPoints;
    const nextAnnualSpend = Math.round((quote.annualSpend + metadata.totalUsd) * 100) / 100;
    if (quote.profileExists) {
      tx.update(`users/${metadata.userId}`, {
        points: nextPoints,
        annualSpend: nextAnnualSpend,
        updatedAt: now,
      });
    } else {
      // No profile doc yet (e.g. webhook beat the client's profile write):
      // create a full, rules-valid profile so loyalty is not lost.
      tx.set(`users/${metadata.userId}`, {
        uid: metadata.userId,
        displayName: metadata.customerName.slice(0, 80) || 'Aura Customer',
        email: params.customerEmail.slice(0, 160),
        currency: metadata.expectedCurrency,
        pushNotifications: true,
        emailNotifications: true,
        biometricSignIn: false,
        signatureRequired: false,
        deliveryInstructions: '',
        defaultAddressId: '',
        points: nextPoints,
        annualSpend: nextAnnualSpend,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (metadata.promoCode && quote.promo) {
      tx.update(`promoCodes/${metadata.promoCode}`, {
        usedCount: (quote.promo.usedCount ?? 0) + 1,
      });
      tx.set(
        `promoRedemptions/${metadata.promoCode}_${metadata.userId}`,
        {
          code: metadata.promoCode,
          userId: metadata.userId,
          count: quote.userRedemptions + 1,
          updatedAt: now,
        },
        { merge: true }
      );
    }

    const stamp = Date.now();
    tx.set(`users/${metadata.userId}/activity/act_${stamp}`, {
      actor: metadata.customerName.slice(0, 80),
      action: `placed ${orderId} (${metadata.itemsSummary}) and earned ${earnedPoints} pts`.slice(0, 240),
      dotColor: 'primary',
      createdAt: now,
    });
    tx.set(`users/${metadata.userId}/notifications/notif_${stamp}`, {
      title: `Order ${orderId} Confirmed`,
      body: `${metadata.itemsSummary} · ${DELIVERY_LABELS[metadata.deliveryOptionId].label}`.slice(0, 400),
      kind: 'order',
      read: false,
      orderId,
      targetScreen: 'profile',
      createdAt: now,
    });

    return {
      order: { id: orderId, ...orderDoc, createdAt: undefined, updatedAt: undefined, createdAtMs: stamp },
      alreadyExisted: false,
      earnedPoints,
      points: nextPoints,
      annualSpend: nextAnnualSpend,
    };
  });
}
