// Lightweight status endpoint support — deliberately imports nothing heavy
// (no Firestore access) so /api/paystack/config stays a cold-start-cheap probe.
export function getPaystackPublicStatus() {
  const key = (process.env.PAYSTACK_SECRET_KEY || '').trim();
  const configured = Boolean(key && key !== 'MY_PAYSTACK_SECRET_KEY');
  return {
    configured,
    mode: !configured ? 'unconfigured' : key.startsWith('sk_live_') ? 'live' : 'test',
    supportedCurrencies: ['NGN', 'USD', 'GBP', 'EUR'],
  };
}
