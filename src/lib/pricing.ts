// Client pricing facade over shared/pricing.ts — the same module the server
// functions use, so cart, checkout, and the charged amount cannot drift.
import {
  buildCurrencyConfig,
  computeTotals,
  convertUsd,
  currencyRatesFromEnv,
  DELIVERY_LABELS,
  DELIVERY_PRICES_USD,
  earnedPointsForSubtotal,
  isGoldMember,
  taxRateFromEnv,
  validatePromo,
  type CurrencyCode,
  type DeliveryOptionId,
} from '../../shared/pricing';
import type { DeliveryOption } from '../types/aura';

const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env ?? {};

export const CLIENT_RATES = currencyRatesFromEnv({
  AURA_RATE_USD: viteEnv.VITE_AURA_RATE_USD,
  AURA_RATE_EUR: viteEnv.VITE_AURA_RATE_EUR,
  AURA_RATE_GBP: viteEnv.VITE_AURA_RATE_GBP,
  AURA_RATE_NGN: viteEnv.VITE_AURA_RATE_NGN,
});

export const CURRENCY_CONFIG = buildCurrencyConfig(CLIENT_RATES);
export const CLIENT_TAX_RATE = taxRateFromEnv({ VITE_AURA_TAX_RATE: viteEnv.VITE_AURA_TAX_RATE });

export const DELIVERY_OPTIONS: DeliveryOption[] = (
  Object.keys(DELIVERY_PRICES_USD) as DeliveryOptionId[]
).map((id) => ({
  id,
  label: DELIVERY_LABELS[id].label,
  price: DELIVERY_PRICES_USD[id],
  etaText: DELIVERY_LABELS[id].etaText,
}));

export function convertUsdToCurrency(usdAmount: number, currency: CurrencyCode): number {
  return convertUsd(usdAmount, currency, CLIENT_RATES);
}

export { computeTotals, earnedPointsForSubtotal, isGoldMember, validatePromo };
