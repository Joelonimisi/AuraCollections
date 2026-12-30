import crypto from 'node:crypto';

/** Paystack signs webhook bodies with HMAC SHA512 of the raw body,
 *  keyed by the secret key, sent as x-paystack-signature. */
export function verifyPaystackSignature(
  rawBody: string,
  signature: string | undefined,
  secretKey: string
): boolean {
  if (!signature || !secretKey) return false;
  const expected = crypto.createHmac('sha512', secretKey).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.trim().toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
