import { useState } from 'react';
import { AuraImage } from '../components/AuraImage';
import { AuthCard } from '../components/AuthCard';
import { FancyCartIcon } from '../components/FancyCartIcon';
import { StorefrontFooter } from '../components/StorefrontFooter';
import { TopAppBar } from '../components/TopAppBar';
import { useAura } from '../context/AuraContext';
import { cartItemKey } from '../lib/cartKey';
import {
  CLIENT_TAX_RATE,
  computeTotals,
  earnedPointsForSubtotal,
  isGoldMember,
} from '../lib/pricing';

export function CartScreen() {
  const {
    user,
    products,
    points,
    annualSpend,
    cart,
    cartCount,
    cartSubtotal,
    cartDiscount,
    appliedPromo,
    applyPromoCode,
    clearPromoCode,
    updateCartQuantity,
    removeFromCart,
    navigateTo,
    formatPrice,
    showToast,
  } = useAura();
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [editMode, setEditMode] = useState(false);
  const [showPromoInput, setShowPromoInput] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [applyingPromo, setApplyingPromo] = useState(false);
  const [promoFeedback, setPromoFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const goldMember = isGoldMember(points, annualSpend);
  // Same pricing module as checkout/server: standard delivery + tax.
  const totals = computeTotals({
    subtotalUsd: cartSubtotal,
    goldDiscount: false,
    promoDiscountUsd: cartDiscount,
    deliveryOptionId: 'standard',
    taxRate: CLIENT_TAX_RATE,
  });
  const estimatedShipping = totals.shippingUsd;
  const estimatedTax = totals.taxUsd;
  const orderTotal = totals.totalUsd;
  const earnedPoints = cartSubtotal > 0 ? earnedPointsForSubtotal(cartSubtotal) : 0;
  const hasStockIssue = cart.some((item) => {
    const live = products.find((p) => p.id === item.productId);
    return live ? live.stockCount <= 0 || item.quantity > live.stockCount : false;
  });

  const handlePromoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApplyingPromo(true);
    try {
      const res = await applyPromoCode(promoInput);
      setPromoFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        setPromoInput('');
        showToast(res.message);
      }
    } finally {
      setApplyingPromo(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopAppBar mode="modal" title="Cart" />

      <main className="flex-1 max-w-3xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl pb-44 flex flex-col gap-section">
        {/* 1. Loyalty Perk Banner */}
        <section
          aria-label="Aura Loyalty Perk"
          className="rounded-lg bg-primary-soft text-on-primary-soft p-gutter-lg flex items-center justify-between gap-gutter-md border border-line"
        >
          <div className="flex items-center gap-gutter-md min-w-0">
            <div className="w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                auto_awesome
              </span>
            </div>
            <div className="flex flex-col gap-0.5 min-w-0">
              <h2 className="font-title text-title-md text-ink">
                {goldMember ? 'Aura Gold Perk' : 'Aura Loyalty Rewards'}
              </h2>
              <p className="text-body-sm text-ink-2">
                {earnedPoints > 0
                  ? `You will earn ${earnedPoints} reward points on this order`
                  : 'Earn points toward Aura Gold on every purchase'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigateTo('profile')}
            className="shrink-0 rounded-full bg-surface text-primary border border-line px-gutter-md py-gutter-xs font-label text-label-md hover:bg-primary hover:text-on-primary transition-colors duration-state-change cursor-pointer whitespace-nowrap"
          >
            View Rewards
          </button>
        </section>

        {/* 2. Step Indicator */}
        <section aria-label="Checkout progress" className="flex flex-col gap-gutter-sm">
          <div className="grid grid-cols-3 gap-gutter-sm">
            <div className="h-1.5 rounded-full bg-primary" />
            <div className="h-1.5 rounded-full bg-surface-2" />
            <div className="h-1.5 rounded-full bg-surface-2" />
          </div>
          <div className="grid grid-cols-3 text-center">
            <span className="font-label text-label-md text-primary">Cart</span>
            <span className="text-body-sm text-ink-2">Shipping</span>
            <span className="text-body-sm text-ink-2">Payment</span>
          </div>
        </section>

        {/* 3. Selected Items List */}
        <section aria-labelledby="selected-items-heading" className="flex flex-col gap-gutter-md">
          <div className="flex items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center gap-gutter-sm">
                <h2 id="selected-items-heading" className="font-headline text-headline-md text-ink">
                  Selected Items
                </h2>
                <span className="rounded-full bg-primary-soft text-primary px-gutter-sm py-0.5 font-label text-label-md tabular-nums">
                  {cartCount}
                </span>
              </div>
              <p className="text-body-sm text-ink-2">Standard delivery in 2-4 business days</p>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setEditMode((v) => !v)}
                className="inline-flex items-center gap-gutter-xs text-primary font-label text-label-md hover:underline shrink-0 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  {editMode ? 'check' : 'delete'}
                </span>
                <span>{editMode ? 'Done' : 'Edit Cart'}</span>
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="rounded-lg border border-line bg-surface-2 p-gutter-xl text-center flex flex-col items-center gap-gutter-md">
              <FancyCartIcon size={34} className="text-ink-2" />
              <div className="flex flex-col gap-gutter-xs">
                <p className="font-title text-title-md text-ink">Your Aura bag is empty</p>
                <p className="text-body-sm text-ink-2">
                  Explore new drops and curated seasonal wardrobe pieces.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('shop')}
                className="rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
              >
                Browse Shop
              </button>
            </div>
          ) : (
            <ul className="flex flex-col gap-gutter-md">
              {cart.map((item) => {
                const live = products.find((p) => p.id === item.productId);
                const isItemOutOfStock = live ? live.stockCount <= 0 : false;
                const exceedsStock = live ? !isItemOutOfStock && item.quantity > live.stockCount : false;
                return (
                <li
                  key={item.id ?? cartItemKey(item)}
                  className="flex items-center gap-gutter-md rounded-lg border border-line bg-surface p-gutter-md"
                >
                  <button
                    type="button"
                    onClick={() => navigateTo('product', { productId: item.productId })}
                    className="shrink-0 cursor-pointer"
                  >
                    <AuraImage
                      src={item.image}
                      alt={item.title}
                      className="w-16 h-20 rounded-md object-contain bg-surface-2"
                    />
                  </button>
                  <div className="flex flex-col gap-gutter-xs flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => navigateTo('product', { productId: item.productId })}
                      className="text-left font-title text-title-md text-ink hover:text-primary transition-colors truncate cursor-pointer"
                    >
                      {item.title}
                    </button>
                    <span
                      className={`text-body-sm truncate ${
                        isItemOutOfStock || exceedsStock ? 'text-danger font-label' : 'text-ink-2'
                      }`}
                    >
                      {isItemOutOfStock
                        ? 'Out of stock · Coming soon'
                        : exceedsStock && live
                          ? `Only ${live.stockCount} left in stock — reduce quantity`
                          : item.metaLine}
                    </span>
                  </div>

                  {editMode ? (
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.id ?? cartItemKey(item))}
                      aria-label={`Remove ${item.title}`}
                      className="rounded-full bg-danger/10 text-danger px-gutter-md py-gutter-xs font-label text-label-md hover:bg-danger hover:text-on-danger transition-colors cursor-pointer shrink-0"
                    >
                      Remove
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-gutter-sm rounded-full bg-surface-2 border border-line px-gutter-sm py-gutter-xs shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.id ?? cartItemKey(item), -1)}
                        aria-label="Decrease quantity"
                        className="w-6 h-6 rounded-full flex items-center justify-center text-ink hover:bg-line cursor-pointer"
                      >
                        −
                      </button>
                      <span className="font-label text-label-md text-ink tabular-nums min-w-4 text-center">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.id ?? cartItemKey(item), 1)}
                        aria-label="Increase quantity"
                        className="w-6 h-6 rounded-full flex items-center justify-center text-ink hover:bg-line cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  )}
                </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* 4. Order Summary */}
        <section
          aria-labelledby="order-summary-heading"
          className="rounded-lg border border-line bg-surface p-gutter-lg flex flex-col gap-gutter-md"
        >
          <div className="flex items-center justify-between gap-gutter-md">
            <h2 id="order-summary-heading" className="font-headline text-headline-md text-ink">
              Order Summary
            </h2>
            <button
              type="button"
              onClick={() => setShowPromoInput((v) => !v)}
              className="font-label text-label-md text-primary hover:underline cursor-pointer"
            >
              {appliedPromo ? `Promo: ${appliedPromo.code}` : 'Apply Promo Code'}
            </button>
          </div>

          {!user && cart.length > 0 && (
            <div className="rounded-md bg-surface-2 border border-line p-gutter-md flex items-center justify-between gap-gutter-sm">
              <span className="text-body-sm text-ink-2">
                Sign in with Google or email to apply promotional codes and complete checkout.
              </span>
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="rounded-full bg-primary text-on-primary px-gutter-md py-gutter-xs font-label text-label-sm shrink-0 cursor-pointer"
              >
                Sign in
              </button>
            </div>
          )}

          {showPromoInput && (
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
                  disabled={applyingPromo}
                  className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {applyingPromo ? 'Checking...' : 'Apply'}
                </button>
                {appliedPromo && (
                  <button
                    type="button"
                    onClick={() => {
                      clearPromoCode();
                      setPromoFeedback(null);
                    }}
                    className="rounded-full bg-surface-2 text-ink-2 px-gutter-md py-gutter-sm font-label text-label-md hover:text-ink cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              {promoFeedback && (
                <p
                  className={`text-body-sm ${
                    promoFeedback.ok ? 'text-success' : 'text-danger'
                  }`}
                >
                  {promoFeedback.text}
                </p>
              )}
            </form>
          )}

          {cart.length > 0 && (
            <ul className="flex flex-col gap-gutter-sm border-b border-line pb-gutter-md">
              {cart.map((item) => {
                const live = products.find((p) => p.id === item.productId);
                const hasDiscount = Boolean(
                  live?.compareAtPrice && live.compareAtPrice > item.price
                );
                return (
                  <li key={item.id ?? cartItemKey(item)} className="flex items-center justify-between gap-gutter-md">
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
          )}

          <dl className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <dt className="text-body-md text-ink-2">Subtotal</dt>
              <dd className="text-body-md text-ink tabular-nums">{formatPrice(cartSubtotal)}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-body-md text-ink-2">Estimated Shipping</dt>
              <dd className="text-body-md text-ink tabular-nums">
                {formatPrice(estimatedShipping)}
              </dd>
            </div>
            {estimatedTax > 0 && (
              <div className="flex items-center justify-between">
                <dt className="text-body-md text-ink-2">Estimated Tax</dt>
                <dd className="text-body-md text-ink tabular-nums">{formatPrice(estimatedTax)}</dd>
              </div>
            )}
            {cartDiscount > 0 && (
              <div className="flex items-center justify-between">
                <dt className="text-body-md text-ink-2">
                  {appliedPromo
                    ? goldMember
                      ? `Gold + ${appliedPromo.code}`
                      : `Promo (${appliedPromo.code})`
                    : 'Aura Gold Discount'}
                </dt>
                <dd className="font-label text-label-md text-primary tabular-nums">
                  -{formatPrice(cartDiscount)}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between pt-gutter-sm border-t border-line">
              <dt className="font-title text-title-md text-ink">Total</dt>
              <dd className="font-title text-title-lg text-ink tabular-nums">
                {formatPrice(orderTotal)}
              </dd>
            </div>
          </dl>
        </section>

        <StorefrontFooter />
      </main>

      {/* 5. Sticky Action Bar */}
      <div className="fixed bottom-16 inset-x-0 z-20 bg-surface border-t border-line">
        <div className="max-w-3xl mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
          <div className="flex items-center justify-between sm:block">
            <span className="text-body-sm text-ink-2 sm:hidden">Total</span>
            <span className="font-title text-title-lg text-ink tabular-nums">
              {formatPrice(orderTotal)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => navigateTo('shop')}
              className="inline-flex items-center justify-center rounded-full bg-surface text-ink border border-line px-gutter-md sm:px-gutter-lg py-gutter-sm sm:py-gutter-md font-label text-label-md whitespace-nowrap hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
            >
              Keep Shopping
            </button>
            <button
              type="button"
              disabled={cart.length === 0 || hasStockIssue}
              onClick={() => navigateTo('checkout')}
              className="inline-flex items-center justify-center gap-gutter-xs sm:gap-gutter-sm rounded-full bg-primary text-on-primary px-gutter-md sm:px-gutter-xl py-gutter-sm sm:py-gutter-md font-label text-label-md whitespace-nowrap hover:opacity-90 disabled:opacity-40 transition-colors duration-state-change cursor-pointer disabled:cursor-not-allowed"
            >
              <FancyCartIcon size={18} />
              <span>{hasStockIssue ? 'Update Unavailable Items' : 'Proceed to Checkout'}</span>
            </button>
          </div>
        </div>
      </div>

      {showAuthModal && !user && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-gutter-lg"
          onClick={() => setShowAuthModal(false)}
        >
          <div className="w-full max-w-md relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-label="Close sign in"
              onClick={() => setShowAuthModal(false)}
              className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </button>
            <AuthCard onSuccess={() => setShowAuthModal(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
