import { describe, expect, it } from 'vitest';
import {
  aggregateQuantities,
  amountSubunitFor,
  computeTotals,
  earnedPointsForSubtotal,
  validatePromo,
} from '../shared/pricing';

describe('computeTotals', () => {
  it('standard delivery is free and tax applies to subtotal', () => {
    const t = computeTotals({
      subtotalUsd: 100, goldDiscount: false, deliveryOptionId: 'standard', taxRate: 0.08,
    });
    expect(t).toEqual({ subtotalUsd: 100, discountUsd: 0, shippingUsd: 0, taxUsd: 8, totalUsd: 108 });
  });
  it('gold 5% stacks with promo and discount caps at subtotal', () => {
    const t = computeTotals({
      subtotalUsd: 100, goldDiscount: true, promoDiscountUsd: 200,
      deliveryOptionId: 'overnight', taxRate: 0,
    });
    expect(t.discountUsd).toBe(100);
    expect(t.totalUsd).toBe(25);
  });
  it('cart and checkout agree for standard delivery', () => {
    const cart = computeTotals({ subtotalUsd: 285, goldDiscount: false, promoDiscountUsd: 28.5, deliveryOptionId: 'standard', taxRate: 0 });
    expect(cart.totalUsd).toBe(256.5);
  });
});

describe('validatePromo', () => {
  const ctx = { subtotalUsd: 200, userRedemptions: 0, nowMs: 1_000 };
  it('percent discount', () => {
    expect(validatePromo({ type: 'percent', value: 10, active: true }, ctx))
      .toEqual({ ok: true, discountUsd: 20 });
  });
  it('rejects percent above 100', () => {
    expect(validatePromo({ type: 'percent', value: 1000, active: true }, ctx).ok).toBe(false);
  });
  it('rejects expired, exhausted, per-user-capped, and below-minimum promos', () => {
    expect(validatePromo({ type: 'percent', value: 10, active: true, expiresAtMs: 999 }, ctx))
      .toEqual({ ok: false, reason: 'expired' });
    expect(validatePromo({ type: 'percent', value: 10, active: true, usageLimit: 5, usedCount: 5 }, ctx))
      .toEqual({ ok: false, reason: 'usage-limit' });
    expect(validatePromo({ type: 'percent', value: 10, active: true, perUserLimit: 1 }, { ...ctx, userRedemptions: 1 }))
      .toEqual({ ok: false, reason: 'per-user-limit' });
    expect(validatePromo({ type: 'fixed', value: 10, active: true, minSubtotalUsd: 500 }, ctx))
      .toEqual({ ok: false, reason: 'min-subtotal' });
  });
});

describe('amounts and points', () => {
  it('NGN subunit conversion', () => {
    expect(amountSubunitFor(10, 'NGN')).toEqual({ chargedTotal: 16000, amountSubunit: 1600000, exchangeRate: 1600 });
  });
  it('earned points floor', () => {
    expect(earnedPointsForSubtotal(10)).toBe(10);
    expect(earnedPointsForSubtotal(285)).toBe(57);
  });
  it('aggregates duplicate lines for stock checks', () => {
    const map = aggregateQuantities([
      { productId: 'a', quantity: 30 }, { productId: 'a', quantity: 30 }, { productId: 'b', quantity: 1 },
    ]);
    expect(map.get('a')).toBe(60);
    expect(map.get('b')).toBe(1);
  });
});
