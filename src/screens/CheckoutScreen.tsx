import { useCallback, useEffect, useRef, useState } from 'react';
import PaystackPop from '@paystack/inline-js';
import { AuthCard } from '../components/AuthCard';
import { FancyCartIcon } from '../components/FancyCartIcon';
import { TopAppBar } from '../components/TopAppBar';
import { useAura } from '../context/AuraContext';
import { DELIVERY_OPTIONS } from '../data/catalog';
import { formatOrderChargedAmount } from '../lib/auraService';
import {
  fetchPaystackConfig,
  initializePaystackCheckout,
  type PaystackGatewayConfig,
} from '../lib/paystackClient';
import { Order, ShippingAddress } from '../types/aura';
import { CLIENT_TAX_RATE, computeTotals } from '../lib/pricing';
import { isValidPhone, NIGERIAN_STATES } from '../data/nigeria';

const PENDING_SHIPPING_KEY = 'aura_pending_paystack_shipping_v1';

function loadPendingShipping(): Omit<ShippingAddress, 'id'> | null {
  try {
    const raw = sessionStorage.getItem(PENDING_SHIPPING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Omit<ShippingAddress, 'id'>;
    if (!parsed?.fullName || !parsed?.street) return null;
    return { ...parsed, phone: parsed.phone || '', country: parsed.country || 'Nigeria' };
  } catch {
    return null;
  }
}

function savePendingShipping(form: Omit<ShippingAddress, 'id'>) {
  try {
    sessionStorage.setItem(PENDING_SHIPPING_KEY, JSON.stringify(form));
  } catch {
    // ignore storage errors
  }
}

function clearPendingShipping() {
  try {
    sessionStorage.removeItem(PENDING_SHIPPING_KEY);
  } catch {
    // ignore
  }
}

export function CheckoutScreen() {
  const {
    user,
    profile,
    updateProfile,
    resendVerificationEmail,
    products,
    cart,
    cartCount,
    cartSubtotal,
    cartDiscount,
    appliedPromo,
    applyPromoCode,
    selectedDeliveryId,
    setSelectedDeliveryId,
    selectedDeliveryOption,
    defaultAddress,
    saveAddress,
    completeOrder,
    currency,
    navigateTo,
    formatPrice,
    showToast,
  } = useAura();

  const [fullName, setFullName] = useState(defaultAddress?.fullName ?? profile?.displayName ?? '');
  const [street, setStreet] = useState(defaultAddress?.street ?? '');
  const [unit, setUnit] = useState(defaultAddress?.unit ?? '');
  const [city, setCity] = useState(defaultAddress?.city ?? '');
  const [stateCode, setStateCode] = useState(defaultAddress?.state ?? 'Lagos');
  const [phone, setPhone] = useState(defaultAddress?.phone ?? '');
  const [country, setCountry] = useState(defaultAddress?.country ?? 'Nigeria');
  const [postalCode, setPostalCode] = useState(defaultAddress?.postalCode ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const [showPromo, setShowPromo] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [promoMsg, setPromoMsg] = useState<string | null>(null);

  const [gatewayConfig, setGatewayConfig] = useState<PaystackGatewayConfig | null>(null);
  const [paymentPhase, setPaymentPhase] = useState<'idle' | 'initializing' | 'awaiting' | 'verifying'>('idle');
  const [pendingCheckout, setPendingCheckout] = useState<{
    reference: string;
    authorizationUrl: string;
  } | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const handledRedirectRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    fetchPaystackConfig()
      .then((cfg) => {
        if (!cancelled) setGatewayConfig(cfg);
      })
      .catch(() => {
        if (!cancelled) {
          setGatewayConfig({
            configured: false,
            mode: 'unconfigured',
            supportedCurrencies: ['NGN', 'USD', 'GBP', 'EUR'],
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (defaultAddress) {
      setFullName((cur) => cur || defaultAddress.fullName);
      setStreet((cur) => cur || defaultAddress.street);
      setUnit((cur) => cur || defaultAddress.unit);
      setCity((cur) => cur || defaultAddress.city);
      setStateCode(defaultAddress.state || 'Lagos');
      setPhone((cur) => cur || defaultAddress.phone || '');
      setCountry(defaultAddress.country || 'Nigeria');
      setPostalCode((cur) => cur || defaultAddress.postalCode);
    } else if (profile?.displayName) {
      setFullName((cur) => cur || profile.displayName);
    }
  }, [defaultAddress, profile?.displayName]);

  const finalizeVerifiedPaystackOrder = useCallback(
    async (
      _idToken: string,
      reference: string,
      shippingSnapshot: Omit<ShippingAddress, 'id'>
    ) => {
      setPaymentPhase('verifying');
      try {
        // The server verifies the payment (exact amount/currency) and
        // creates the order idempotently — no client-side order writes.
        const order = await completeOrder(shippingSnapshot, {
          provider: 'paystack',
          reference,
          status: 'paid',
          channel: 'paystack',
        });

        if (order) {
          clearPendingShipping();
          setPendingCheckout(null);
          setConfirmedOrder(order);
          showToast(`Payment verified · Order ${order.id} confirmed`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to verify Paystack transaction.';
        setFormError(msg);
      } finally {
        setPaymentPhase('idle');
      }
    },
    [completeOrder, showToast]
  );

  // Support Paystack redirect callback (?reference=... or ?trxref=...)
  useEffect(() => {
    if (handledRedirectRef.current || !user || !profile || cart.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('reference') || params.get('trxref');
    if (!ref) return;

    handledRedirectRef.current = true;
    const restoredShipping = loadPendingShipping() || {
      fullName: fullName.trim() || profile.displayName || user.email || 'Aura Customer',
      street: street.trim() || defaultAddress?.street || 'On-file delivery address',
      unit: unit.trim() || defaultAddress?.unit || '',
      city: city.trim() || defaultAddress?.city || 'Lagos',
      state: stateCode || defaultAddress?.state || 'Lagos',
      postalCode: postalCode.trim() || defaultAddress?.postalCode || '100001',
      phone: phone.trim() || defaultAddress?.phone || '',
      country: country.trim() || 'Nigeria',
    };

    window.history.replaceState({}, '', '/checkout');
    user.getIdToken().then((idToken) => {
      finalizeVerifiedPaystackOrder(idToken, ref, restoredShipping);
    });
  }, [
    cart.length,
    city,
    defaultAddress,
    finalizeVerifiedPaystackOrder,
    country,
    fullName,
    phone,
    postalCode,
    profile,
    stateCode,
    street,
    unit,
    user,
  ]);

  const totals = computeTotals({
    subtotalUsd: cartSubtotal,
    goldDiscount: false,
    promoDiscountUsd: cartDiscount,
    deliveryOptionId: selectedDeliveryOption.id,
    taxRate: CLIENT_TAX_RATE,
  });
  const shippingCost = totals.shippingUsd;
  const estimatedTax = totals.taxUsd;
  const orderTotal = totals.totalUsd;
  const submitting = paymentPhase !== 'idle';

  const handleSaveAddress = async () => {
    if (!fullName.trim() || !street.trim() || !city.trim()) {
      setFormError('Please fill in your name, street address, and city.');
      return;
    }
    if (!isValidPhone(phone)) {
      setFormError('Please enter a valid phone number (e.g. 0803 123 4567) — the courier needs it.');
      return;
    }
    setFormError(null);
    await saveAddress({
      id: defaultAddress?.id,
      fullName: fullName.trim(),
      street: street.trim(),
      unit: unit.trim(),
      city: city.trim(),
      state: stateCode,
      postalCode: postalCode.trim(),
      phone: phone.trim(),
      country: country.trim() || 'Nigeria',
    });
  };

  const handlePayWithPaystack = async () => {
    if (!user) {
      setFormError('Please sign in above using Google or Email/Password before paying.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!user.emailVerified) {
      setFormError('Please verify your email address before checking out — use the resend link above.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (cart.length === 0) {
      navigateTo('shop');
      return;
    }
    for (const c of cart) {
      const live = products.find((p) => p.id === c.productId);
      if (live && live.stockCount <= 0) {
        setFormError(`${live.title} is now out of stock — coming soon. Please update your bag.`);
        return;
      }
      if (live && c.quantity > live.stockCount) {
        setFormError(`Only ${live.stockCount} left in stock for ${live.title}. Please adjust quantity in Cart.`);
        return;
      }
    }
    if (!fullName.trim() || !street.trim() || !city.trim()) {
      setFormError('Please complete all required shipping address fields.');
      return;
    }
    if (!isValidPhone(phone)) {
      setFormError('Please enter a valid phone number (e.g. 0803 123 4567) — the courier needs it.');
      return;
    }

    const shippingSnapshot: Omit<ShippingAddress, 'id'> = {
      fullName: fullName.trim(),
      street: street.trim(),
      unit: unit.trim(),
      city: city.trim(),
      state: stateCode,
      postalCode: postalCode.trim(),
      phone: phone.trim(),
      country: country.trim() || 'Nigeria',
    };

    setFormError(null);
    setPaymentPhase('initializing');
    savePendingShipping(shippingSnapshot);

    try {
      const idToken = await user.getIdToken();
      const callbackUrl = `${window.location.origin}/checkout`;
      const init = await initializePaystackCheckout(idToken, {
        items: cart.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          size: item.size,
          color: item.color,
        })),
        shipping: shippingSnapshot,
        currency,
        deliveryOptionId: selectedDeliveryOption.id,
        promoCode: appliedPromo?.code ?? null,
        customerName: shippingSnapshot.fullName,
        callbackUrl,
      });

      setPendingCheckout({
        reference: init.reference,
        authorizationUrl: init.authorization_url,
      });
      setPaymentPhase('awaiting');

      const popup = new PaystackPop();
      popup.resumeTransaction(init.access_code, {
        onSuccess: (tx) => {
          const txRef = tx?.reference || init.reference;
          finalizeVerifiedPaystackOrder(idToken, txRef, shippingSnapshot);
        },
        onCancel: () => {
          setPaymentPhase('idle');
          showToast('Paystack checkout closed before completion');
        },
        onError: (psErr) => {
          setPaymentPhase('idle');
          setFormError(
            psErr?.message ||
              'Could not load Paystack modal here. Use the Paystack Hosted Page link below to complete payment.'
          );
        },
      });
    } catch (err) {
      setPaymentPhase('idle');
      const msg = err instanceof Error ? err.message : 'Unable to start Paystack payment.';
      setFormError(msg);
    }
  };

  const handleManualVerifyPending = async () => {
    if (!user || !pendingCheckout) return;
    const shippingSnapshot: Omit<ShippingAddress, 'id'> = {
      fullName: fullName.trim(),
      street: street.trim(),
      unit: unit.trim(),
      city: city.trim(),
      state: stateCode,
      postalCode: postalCode.trim(),
      phone: phone.trim(),
      country: country.trim() || 'Nigeria',
    };
    const idToken = await user.getIdToken();
    await finalizeVerifiedPaystackOrder(idToken, pendingCheckout.reference, shippingSnapshot);
  };

  const handlePromoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await applyPromoCode(promoInput);
    setPromoMsg(res.message);
    if (res.ok) setPromoInput('');
  };

  const showCurrencySwitchHint =
    formError && /currency/i.test(formError) && currency !== 'NGN';

  if (confirmedOrder) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <TopAppBar mode="modal" title="Order Confirmed" />
        <main className="flex-1 max-w-3xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl flex flex-col gap-section">
          {/* Completed Progress */}
          <section aria-label="Checkout progress" className="flex flex-col gap-gutter-sm">
            <div className="grid grid-cols-3 gap-gutter-sm">
              <div className="h-1.5 rounded-full bg-primary" />
              <div className="h-1.5 rounded-full bg-primary" />
              <div className="h-1.5 rounded-full bg-primary" />
            </div>
            <div className="grid grid-cols-3 text-center">
              <span className="text-body-sm text-primary">Cart</span>
              <span className="text-body-sm text-primary">Shipping</span>
              <span className="font-label text-label-md text-primary">Confirmed</span>
            </div>
          </section>

          <section className="rounded-lg border border-line bg-surface p-gutter-xl flex flex-col gap-gutter-lg items-start">
            <div className="w-12 h-12 rounded-full bg-primary-soft text-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                check_circle
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <span className="rounded-full bg-primary-soft text-primary px-gutter-md py-0.5 font-label text-label-md self-start">
                {confirmedOrder.id} · Confirmed
              </span>
              <h2 className="font-headline text-headline-lg text-ink mt-1">
                Thank you, {confirmedOrder.customerName}
              </h2>
              <p className="text-body-md text-ink-2">
                {confirmedOrder.eta} · {confirmedOrder.deliveryMethod}
              </p>
            </div>

            <dl className="w-full divide-y divide-line rounded-lg border border-line bg-surface-2">
              <div className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
                <dt className="text-body-md text-ink-2">Items</dt>
                <dd className="font-label text-label-md text-ink text-right">
                  {confirmedOrder.itemsSummary}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
                <dt className="text-body-md text-ink-2">Tracking</dt>
                <dd className="font-label text-label-lg text-ink">
                  {confirmedOrder.trackingNumber}
                </dd>
              </div>
              {confirmedOrder.paymentReference && (
                <div className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
                  <dt className="text-body-md text-ink-2">Paystack Payment</dt>
                  <dd className="font-label text-label-md text-ink text-right">
                    <span className="text-primary capitalize">
                      {confirmedOrder.paymentStatus || 'paid'}
                    </span>
                    {confirmedOrder.paymentChannel ? ` (${confirmedOrder.paymentChannel})` : ''} ·{' '}
                    <span className="tabular-nums">{confirmedOrder.paymentReference}</span>
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
                <dt className="text-body-md text-ink-2">Destination</dt>
                <dd className="font-label text-label-md text-ink text-right">
                  {confirmedOrder.addressSummary}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
                <dt className="text-body-md text-ink-2">
                  Total Paid {confirmedOrder.currency ? `(${confirmedOrder.currency})` : ''}
                </dt>
                <dd className="font-title text-title-md text-primary tabular-nums">
                  {formatOrderChargedAmount(confirmedOrder, currency)}
                </dd>
              </div>
            </dl>

            <div className="w-full flex flex-col sm:flex-row gap-gutter-sm">
              <button
                type="button"
                onClick={() => navigateTo('profile')}
                className="flex-1 rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-md font-label text-label-md hover:opacity-90 cursor-pointer"
              >
                Track Order in Profile
              </button>
              <button
                type="button"
                onClick={() => navigateTo('discover')}
                className="flex-1 rounded-full bg-surface text-ink border border-line px-gutter-xl py-gutter-md font-label text-label-md hover:bg-surface-2 cursor-pointer"
              >
                Return to Discover
              </button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopAppBar mode="modal" title="Checkout" />

      <main className="flex-1 max-w-3xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl pb-28 flex flex-col gap-section">
        {/* 1. Step Indicator */}
        <section aria-label="Checkout progress" className="flex flex-col gap-gutter-sm">
          <div className="grid grid-cols-3 gap-gutter-sm">
            <div className="h-1.5 rounded-full bg-primary" />
            <div className="h-1.5 rounded-full bg-primary" />
            <div
              className={`h-1.5 rounded-full ${
                paymentPhase === 'awaiting' || paymentPhase === 'verifying'
                  ? 'bg-primary'
                  : 'bg-surface-2'
              }`}
            />
          </div>
          <div className="grid grid-cols-3 text-center">
            <span className="text-body-sm text-primary">Cart</span>
            <span className="font-label text-label-md text-primary">Shipping</span>
            <span
              className={
                paymentPhase === 'awaiting' || paymentPhase === 'verifying'
                  ? 'font-label text-label-md text-primary'
                  : 'text-body-sm text-ink-2'
              }
            >
              Paystack Payment
            </span>
          </div>
        </section>

        {!user ? (
          <AuthCard
            title="Sign in to complete checkout"
            subtitle="Sign in with Google or email & password so your Paystack receipt, shipping addresses, loyalty points, and support tickets are securely saved."
          />
        ) : !user.emailVerified ? (
          <div className="rounded-lg border border-primary/30 bg-primary-soft/50 p-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm">
            <span className="text-body-sm text-ink">
              Verify your email ({user.email}) to ensure full delivery and account notifications.
            </span>
            <button
              type="button"
              onClick={resendVerificationEmail}
              className="rounded-full bg-surface border border-line text-primary px-gutter-md py-1 font-label text-label-sm hover:border-primary cursor-pointer"
            >
              Resend Verification
            </button>
          </div>
        ) : null}

        {/* 2. Delivery Options Radio List */}
        <section aria-labelledby="delivery-options-heading" className="flex flex-col gap-gutter-md">
          <div className="flex items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center gap-gutter-sm">
                <h2 id="delivery-options-heading" className="font-headline text-headline-md text-ink">
                  Delivery Options
                </h2>
                <span className="rounded-full bg-surface-2 text-ink px-gutter-sm py-0.5 font-label text-label-md tabular-nums">
                  {DELIVERY_OPTIONS.length}
                </span>
              </div>
              <p className="text-body-sm text-ink-2">{selectedDeliveryOption.etaText}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const idx = DELIVERY_OPTIONS.findIndex((d) => d.id === selectedDeliveryId);
                const next = DELIVERY_OPTIONS[(idx + 1) % DELIVERY_OPTIONS.length];
                setSelectedDeliveryId(next.id);
              }}
              className="inline-flex items-center gap-gutter-xs text-primary font-label text-label-md hover:underline shrink-0 cursor-pointer"
            >
              <span>Change</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                chevron_right
              </span>
            </button>
          </div>

          <fieldset className="flex flex-col gap-gutter-md">
            <legend className="sr-only">Choose a delivery option</legend>
            {DELIVERY_OPTIONS.map((option) => {
              const checked = selectedDeliveryId === option.id;
              return (
                <label
                  key={option.id}
                  className={`flex items-center justify-between gap-gutter-md rounded-lg p-gutter-lg cursor-pointer transition-colors duration-state-change ${
                    checked
                      ? 'border-2 border-primary bg-primary-soft/40'
                      : 'border border-line bg-surface hover:border-primary'
                  }`}
                >
                  <div className="flex items-center gap-gutter-md">
                    <input
                      type="radio"
                      name="delivery"
                      value={option.id}
                      checked={checked}
                      onChange={() => setSelectedDeliveryId(option.id)}
                      className="w-4 h-4 text-primary border-line focus:ring-primary accent-[#6B4DF7]"
                    />
                    <span className="font-title text-title-md text-ink">{option.label}</span>
                  </div>
                  <span
                    className={`font-label text-label-lg tabular-nums ${
                      option.price === 0 ? 'text-primary' : 'text-ink'
                    }`}
                  >
                    {option.price === 0 ? 'Free' : formatPrice(option.price)}
                  </span>
                </label>
              );
            })}
          </fieldset>
        </section>

        {/* 3. Shipping Address Form */}
        <section aria-labelledby="shipping-address-heading" className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-md">
            <h2 id="shipping-address-heading" className="font-headline text-headline-md text-ink">
              Shipping Address
            </h2>
            {user && (
              <button
                type="button"
                onClick={handleSaveAddress}
                className="font-label text-label-md text-primary hover:underline cursor-pointer"
              >
                Save Address
              </button>
            )}
          </div>

          {formError && (
            <div className="rounded-md bg-danger/10 border border-danger/20 text-danger px-gutter-md py-gutter-sm text-body-sm flex flex-col gap-gutter-xs">
              <p>{formError}</p>
              {showCurrencySwitchHint && (
                <button
                  type="button"
                  onClick={async () => {
                    await updateProfile({ currency: 'NGN' });
                    setFormError(null);
                    showToast('Billing currency switched to NGN (₦)');
                  }}
                  className="self-start rounded-full bg-surface border border-line text-primary px-gutter-md py-1 font-label text-label-sm hover:border-primary cursor-pointer"
                >
                  Switch Billing Currency to NGN (₦)
                </button>
              )}
            </div>
          )}

          <form
            onSubmit={(e) => e.preventDefault()}
            className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md rounded-lg border border-line bg-surface p-gutter-lg"
          >
            <label className="flex flex-col gap-gutter-xs sm:col-span-2">
              <span className="font-label text-label-md text-ink">Full Name</span>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Recipient full name"
                className="w-full rounded-md bg-surface-2 border border-line px-gutter-lg py-gutter-md text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs sm:col-span-2">
              <span className="font-label text-label-md text-ink">Street Address</span>
              <input
                type="text"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder="Street address"
                className="w-full rounded-md bg-surface-2 border border-line px-gutter-lg py-gutter-md text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs sm:col-span-2">
              <span className="font-label text-label-md text-ink">
                Apt, Suite, Unit <span className="text-ink-2 font-normal">(Optional)</span>
              </span>
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="Apartment or suite"
                className="w-full rounded-md bg-surface-2 border border-line px-gutter-lg py-gutter-md text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-ink">City</span>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City"
                className="w-full rounded-md bg-surface-2 border border-line px-gutter-lg py-gutter-md text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary"
              />
            </label>

            <div className="grid grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-ink">State / Region</span>
                <select
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  className="w-full rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-md text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary"
                >
                  {NIGERIAN_STATES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                  <option value="International">International / Other</option>
                </select>
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-ink">Postal Code</span>
                <input
                  type="text"
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  placeholder="Postal code"
                  inputMode="numeric"
                  className="w-full rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-md text-body-md text-ink tabular-nums focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary"
                />
              </label>
            </div>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-ink">Phone Number</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0803 123 4567"
                autoComplete="tel"
                className="w-full rounded-md bg-surface-2 border border-line px-gutter-lg py-gutter-md text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary"
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-ink">Country</span>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="Nigeria"
                autoComplete="country-name"
                className="w-full rounded-md bg-surface-2 border border-line px-gutter-lg py-gutter-md text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary"
              />
            </label>
          </form>
        </section>

        {/* 4. Paystack Payment Gateway Card */}
        <section
          aria-labelledby="paystack-gateway-heading"
          className="rounded-lg border border-line bg-surface p-gutter-lg flex flex-col gap-gutter-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">
                verified_user
              </span>
              <h2 id="paystack-gateway-heading" className="font-headline text-headline-md text-ink">
                Paystack Payment Gateway
              </h2>
            </div>
            <span
              className={`rounded-full px-gutter-md py-0.5 font-label text-label-sm ${
                gatewayConfig?.configured
                  ? 'bg-primary-soft text-primary'
                  : 'bg-surface-2 text-ink-2'
              }`}
            >
              {gatewayConfig === null
                ? 'Checking gateway...'
                : gatewayConfig.mode === 'live'
                  ? 'Paystack Live'
                  : gatewayConfig.mode === 'test'
                    ? 'Paystack Test Mode'
                    : 'Secret Key Required'}
            </span>
          </div>

          <p className="text-body-sm text-ink-2">
            Pay securely by Card, Bank Transfer, USSD, or Apple Pay via Paystack. Amounts are
            verified server-side in <strong className="text-ink">{currency}</strong> before your
            order is finalized.
          </p>

          {gatewayConfig && !gatewayConfig.configured && (
            <div className="rounded-md bg-surface-2 border border-line p-gutter-md text-body-sm text-ink-2">
              To activate live Paystack payments, add{' '}
              <code className="text-ink font-label">PAYSTACK_SECRET_KEY</code> in AI Studio Secrets
              or your Vercel Project Environment Variables.
            </div>
          )}

          {pendingCheckout && (
            <div className="rounded-md border border-primary/30 bg-primary-soft/40 p-gutter-md flex flex-col gap-gutter-sm">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-ink">
                  Transaction Reference: <span className="tabular-nums">{pendingCheckout.reference}</span>
                </span>
              </div>
              <p className="text-body-sm text-ink-2">
                Already completed payment in Paystack or prefer the hosted checkout page?
              </p>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <a
                  href={pendingCheckout.authorizationUrl}
                  target="_top"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-gutter-xs rounded-full bg-surface border border-line text-ink px-gutter-md py-1.5 font-label text-label-sm hover:border-primary"
                >
                  <span>Open Paystack Hosted Page</span>
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    open_in_new
                  </span>
                </a>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleManualVerifyPending}
                  className="inline-flex items-center gap-gutter-xs rounded-full bg-primary text-on-primary px-gutter-md py-1.5 font-label text-label-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  Verify Payment &amp; Confirm Order
                </button>
              </div>
            </div>
          )}
        </section>

        {/* 5. Order Summary */}
        <section
          aria-labelledby="checkout-summary-heading"
          className="rounded-lg border border-line bg-surface p-gutter-lg flex flex-col gap-gutter-md"
        >
          <div className="flex items-center justify-between gap-gutter-md">
            <h2 id="checkout-summary-heading" className="font-headline text-headline-md text-ink">
              Order Summary
            </h2>
            <button
              type="button"
              onClick={() => setShowPromo((v) => !v)}
              className="font-label text-label-md text-primary hover:underline cursor-pointer"
            >
              {appliedPromo ? `Promo: ${appliedPromo.code}` : 'Apply Promo Code'}
            </button>
          </div>

          {showPromo && (
            <form onSubmit={handlePromoSubmit} className="flex flex-col gap-gutter-xs">
              <div className="flex items-center gap-gutter-sm">
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  placeholder="Enter promo code"
                  className="flex-1 rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface"
                />
                <button
                  type="submit"
                  className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md cursor-pointer"
                >
                  Apply
                </button>
              </div>
              {promoMsg && <p className="text-body-sm text-ink-2">{promoMsg}</p>}
            </form>
          )}

          <ul className="flex flex-col gap-gutter-sm border-b border-line pb-gutter-md">
            {cart.map((item) => {
              const live = products.find((p) => p.id === item.productId);
              const hasDiscount = Boolean(
                live?.compareAtPrice && live.compareAtPrice > item.price
              );
              return (
                <li key={item.productId} className="flex items-center justify-between gap-gutter-md">
                  <span className="text-body-sm text-ink-2">
                    {item.title} · Qty {item.quantity} · {item.variantSummary}
                  </span>
                  <div className="flex items-baseline gap-1.5 shrink-0">
                    <span className="font-label text-label-md text-ink tabular-nums">
                      {formatPrice(item.price * item.quantity)}
                    </span>
                    {hasDiscount && live?.compareAtPrice && (
                      <span className="text-body-sm text-ink-2 line-through tabular-nums">
                        {formatPrice(live.compareAtPrice * item.quantity)}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <dl className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <dt className="text-body-md text-ink-2">Subtotal</dt>
              <dd className="text-body-md text-ink tabular-nums">{formatPrice(cartSubtotal)}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-body-md text-ink-2">Shipping</dt>
              <dd
                className={`font-label text-label-md tabular-nums ${
                  shippingCost === 0 ? 'text-primary' : 'text-ink'
                }`}
              >
                {shippingCost === 0 ? 'Free' : formatPrice(shippingCost)}
              </dd>
            </div>
            {cartDiscount > 0 && (
              <div className="flex items-center justify-between">
                <dt className="text-body-md text-ink-2">Savings</dt>
                <dd className="font-label text-label-md text-primary tabular-nums">
                  -{formatPrice(cartDiscount)}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between">
              <dt className="text-body-md text-ink-2">Estimated Tax</dt>
              <dd className="text-body-md text-ink tabular-nums">{formatPrice(estimatedTax)}</dd>
            </div>
            <div className="flex items-center justify-between pt-gutter-sm border-t border-line">
              <dt className="font-title text-title-md text-ink">Total ({currency})</dt>
              <dd className="font-title text-title-lg text-ink tabular-nums">
                {formatPrice(orderTotal)}
              </dd>
            </div>
          </dl>
        </section>
      </main>

      {/* 6. Sticky Action Bar */}
      <div className="fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line">
        <div className="max-w-3xl mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
          <div className="flex items-center justify-between sm:block">
            <span className="text-body-sm text-ink-2 sm:hidden">Order Total</span>
            <span className="font-title text-title-lg text-ink tabular-nums">
              {formatPrice(orderTotal)}
            </span>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => navigateTo('cart')}
              className="inline-flex items-center justify-center rounded-full bg-surface text-ink border border-line px-gutter-md sm:px-gutter-lg py-gutter-sm sm:py-gutter-md font-label text-label-md whitespace-nowrap hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
            >
              Edit Cart
            </button>
            <button
              type="button"
              disabled={submitting || cart.length === 0}
              onClick={handlePayWithPaystack}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-gutter-xs sm:gap-gutter-sm rounded-full bg-primary text-on-primary px-gutter-md sm:px-gutter-xl py-gutter-sm sm:py-gutter-md font-label text-label-md whitespace-nowrap hover:opacity-90 disabled:opacity-50 transition-colors duration-state-change cursor-pointer"
            >
              <FancyCartIcon size={18} />
              <span>
                {!user
                  ? 'Sign in to Pay'
                  : paymentPhase === 'initializing'
                    ? 'Connecting to Paystack...'
                    : paymentPhase === 'awaiting'
                      ? 'Complete Paystack Window...'
                      : paymentPhase === 'verifying'
                        ? 'Verifying Payment...'
                        : `Pay with Paystack · ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
