import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyPaystackSignature } from '../api/_lib/webhook';
import {
  decodeMetadataItems,
  decodeShipping,
  encodeMetadataItems,
  encodeShipping,
  normalizeLines,
} from '../api/_lib/orders';

const secret = 'sk_test_example';
function sign(body: string): string {
  return crypto.createHmac('sha512', secret).update(body).digest('hex');
}

describe('verifyPaystackSignature', () => {
  it('accepts a valid HMAC SHA512 signature', () => {
    const body = JSON.stringify({ event: 'charge.success', data: { reference: 'AURA-1' } });
    expect(verifyPaystackSignature(body, sign(body), secret)).toBe(true);
  });
  it('rejects tampered body, wrong secret, and missing signature', () => {
    const body = JSON.stringify({ event: 'charge.success' });
    expect(verifyPaystackSignature(body + ' ', sign(body), secret)).toBe(false);
    expect(verifyPaystackSignature(body, sign(body), 'sk_test_other')).toBe(false);
    expect(verifyPaystackSignature(body, undefined, secret)).toBe(false);
    expect(verifyPaystackSignature(body, 'deadbeef', secret)).toBe(false);
  });
});

describe('order metadata round-trip (webhook completion)', () => {
  it('items survive encode/decode with variants', () => {
    const lines = normalizeLines([
      { productId: 'dress-1', quantity: 2, size: 'M', color: 'Emerald' },
      { productId: 'tote', quantity: 1, size: 'One Size', color: 'Tan' },
    ]);
    expect(decodeMetadataItems(encodeMetadataItems(lines))).toEqual(lines);
  });
  it('shipping survives encode/decode', () => {
    const ship = {
      fullName: 'Adaeze O', street: '12 Allen Avenue', unit: 'Flat 3',
      city: 'Ikeja', state: 'Lagos', postalCode: '100001', phone: '08031234567', country: 'Nigeria',
    };
    expect(decodeShipping(encodeShipping(ship))).toEqual(ship);
  });
  it('rejects invalid lines', () => {
    expect(() => normalizeLines([{ productId: '../etc', quantity: 1 }])).toThrow();
    expect(() => normalizeLines([{ productId: 'a', quantity: 0 }])).toThrow();
    expect(decodeMetadataItems('not json')).toBeNull();
  });
});
