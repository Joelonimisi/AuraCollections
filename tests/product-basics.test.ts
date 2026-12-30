import { describe, expect, it } from 'vitest';
import { isValidPhone } from '../src/data/nigeria';
import { cartItemKey } from '../src/lib/cartKey';
import { DEFAULT_TAX_RATE } from '../shared/pricing';

describe('Nigerian phone validation', () => {
  it('accepts local and international formats', () => {
    expect(isValidPhone('0803 123 4567')).toBe(true);
    expect(isValidPhone('+234 803 123 4567')).toBe(true);
    expect(isValidPhone('07051234567')).toBe(true);
  });
  it('rejects junk', () => {
    expect(isValidPhone('12345')).toBe(false);
    expect(isValidPhone('')).toBe(false);
    expect(isValidPhone('0803-abc-4567')).toBe(false);
  });
});

describe('cart variant keying', () => {
  it('same product in different sizes is two lines', () => {
    const m = cartItemKey({ productId: 'dress', size: 'M', color: 'Emerald' });
    const l = cartItemKey({ productId: 'dress', size: 'L', color: 'Emerald' });
    expect(m).not.toBe(l);
    expect(cartItemKey({ productId: 'dress', size: 'M', color: 'Emerald' })).toBe(m);
  });
});

describe('NGN-first defaults', () => {
  it('no US-style tax by default', () => {
    expect(DEFAULT_TAX_RATE).toBe(0);
  });
});
