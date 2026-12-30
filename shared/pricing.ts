// Single source of truth for pricing, shared by the client (src/) and the
// server functions (api/). All catalog prices are stored in USD; conversion
// to a billing currency happens here and nowhere else.

export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'NGN';
export type DeliveryOptionId = 'standard' | 'overnight' | 'green';

export interface CurrencyConfig {
  symbol: string;
  rate: number;
  label: string;
  defaultDecimals: number;
}

export const DEFAULT_CURRENCY_RATES: Record<CurrencyCode, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  NGN: 1600,
};

export function currencyRatesFromEnv(
  env: Record<string, string | undefined>
): Record<CurrencyCode, number> {
  const rates = { ...DEFAULT_CURRENCY_RATES };
  (Object.keys(rates) as CurrencyCode[]).forEach((code) => {
    const raw = Number(env[`AURA_RATE_${code}`]);
    if (Number.isFinite(raw) && raw > 0) rates[code] = raw;
  });
  return rates;
}

export function buildCurrencyConfig(
  rates: Record<CurrencyCode, number> = DEFAULT_CURRENCY_RATES
): Record<CurrencyCode, CurrencyConfig> {
  return {
    USD: { symbol: '$', rate: rates.USD, label: 'USD ($)', defaultDecimals: 2 },
    EUR: { symbol: '€', rate: rates.EUR, label: 'EUR (€)', defaultDecimals: 2 },
    GBP: { symbol: '£', rate: rates.GBP, label: 'GBP (£)', defaultDecimals: 2 },
    NGN: { symbol: '₦', rate: rates.NGN, label: 'NGN (₦)', defaultDecimals: 0 },
  };
}

export const CURRENCY_CONFIG = buildCurrencyConfig();

export const DELIVERY_PRICES_USD: Record<DeliveryOptionId, number> = {
  standard: 0,
  green: 5,
  overnight: 25,
};

export const DELIVERY_LABELS: Record<DeliveryOptionId, { label: string; etaText: string }> = {
  standard: { label: 'Aura Express Standard', etaText: 'Arrives in 2–3 business days via Aura Express' },
  overnight: { label: 'Aura Priority Overnight', etaText: 'Next-business-day delivery before 10:30 AM' },
  green: { label: 'Carbon Neutral Green Delivery', etaText: 'Arrives in 3–4 business days via Electric Courier' },
};

/** Tax rate applied to the merchandise subtotal. Legacy 8% until Batch 4;
 *  override server-side with AURA_TAX_RATE and client-side with
 *  VITE_AURA_TAX_RATE so both sides agree. */
export const DEFAULT_TAX_RATE = 0.08; // Batch 4 flips this to 0 with the NGN-first client defaults

export function taxRateFromEnv(env: Record<string, string | undefined>): number {
  const raw = Number(env.AURA_TAX_RATE ?? env.VITE_AURA_TAX_RATE);
  return Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : DEFAULT_TAX_RATE;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function earnedPointsForSubtotal(subtotalUsd: number): number {
  return Math.max(10, Math.round(subtotalUsd * 0.2));
}

export function isGoldMember(points: number, annualSpendUsd: number): boolean {
  return points >= 500 || annualSpendUsd >= 1000;
}

export interface PromoTerms {
  type: 'percent' | 'fixed';
  value: number;
  active: boolean;
  expiresAtMs?: number | null;
  usageLimit?: number | null;
  perUserLimit?: number | null;
  usedCount?: number;
  minSubtotalUsd?: number | null;
}

export type PromoRejection =
  | 'inactive'
  | 'expired'
  | 'usage-limit'
  | 'per-user-limit'
  | 'min-subtotal'
  | 'invalid-value';

export function validatePromo(
  promo: PromoTerms,
  ctx: { subtotalUsd: number; userRedemptions: number; nowMs: number }
): { ok: true; discountUsd: number } | { ok: false; reason: PromoRejection } {
  if (!promo.active) return { ok: false, reason: 'inactive' };
  if (promo.type === 'percent' && !(promo.value >= 1 && promo.value <= 100)) {
    return { ok: false, reason: 'invalid-value' };
  }
  if (promo.type === 'fixed' && !(promo.value > 0 && promo.value <= 100000)) {
    return { ok: false, reason: 'invalid-value' };
  }
  if (promo.expiresAtMs != null && ctx.nowMs > promo.expiresAtMs) {
    return { ok: false, reason: 'expired' };
  }
  if (promo.usageLimit != null && (promo.usedCount ?? 0) >= promo.usageLimit) {
    return { ok: false, reason: 'usage-limit' };
  }
  if (promo.perUserLimit != null && ctx.userRedemptions >= promo.perUserLimit) {
    return { ok: false, reason: 'per-user-limit' };
  }
  if (promo.minSubtotalUsd != null && ctx.subtotalUsd < promo.minSubtotalUsd) {
    return { ok: false, reason: 'min-subtotal' };
  }
  const discountUsd =
    promo.type === 'percent'
      ? round2((ctx.subtotalUsd * promo.value) / 100)
      : round2(promo.value);
  return { ok: true, discountUsd };
}

export interface PriceBreakdown {
  subtotalUsd: number;
  discountUsd: number;
  shippingUsd: number;
  taxUsd: number;
  totalUsd: number;
}

export function computeTotals(input: {
  subtotalUsd: number;
  goldDiscount: boolean;
  promoDiscountUsd?: number;
  deliveryOptionId: DeliveryOptionId;
  taxRate?: number;
}): PriceBreakdown {
  const subtotalUsd = round2(input.subtotalUsd);
  const gold = input.goldDiscount ? round2(subtotalUsd * 0.05) : 0;
  const discountUsd = Math.min(subtotalUsd, round2(gold + (input.promoDiscountUsd ?? 0)));
  const shippingUsd = DELIVERY_PRICES_USD[input.deliveryOptionId];
  const taxUsd = round2(subtotalUsd * (input.taxRate ?? DEFAULT_TAX_RATE));
  const totalUsd = Math.max(0, round2(subtotalUsd - discountUsd + shippingUsd + taxUsd));
  return { subtotalUsd, discountUsd, shippingUsd, taxUsd, totalUsd };
}

export function convertUsd(
  usdAmount: number,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_CURRENCY_RATES
): number {
  const raw = usdAmount * rates[currency];
  return currency === 'NGN' ? Math.round(raw) : round2(raw);
}

export function amountSubunitFor(
  totalUsd: number,
  currency: CurrencyCode,
  rates: Record<CurrencyCode, number> = DEFAULT_CURRENCY_RATES
): { chargedTotal: number; amountSubunit: number; exchangeRate: number } {
  const chargedTotal = convertUsd(totalUsd, currency, rates);
  return {
    chargedTotal,
    amountSubunit: Math.max(100, Math.round(chargedTotal * 100)),
    exchangeRate: rates[currency],
  };
}

/** Aggregate duplicate product lines (same product, any variant) for stock checks. */
export function aggregateQuantities<T extends { productId: string; quantity: number }>(
  lines: T[]
): Map<string, number> {
  const map = new Map<string, number>();
  for (const line of lines) {
    map.set(line.productId, (map.get(line.productId) ?? 0) + line.quantity);
  }
  return map;
}
