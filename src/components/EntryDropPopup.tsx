import { useEffect, useMemo, useState } from 'react';
import { useAura } from '../context/AuraContext';
import { Product } from '../types/aura';
import { AuraImage } from './AuraImage';

const APPAREL_CATEGORIES = new Set<Product['category']>([
  'Ready-to-Wear',
  'Cashmere',
  'Footwear',
  'Leather Goods',
  'Jewelry',
]);

function scoreApparelFeature(product: Product): number {
  let score = 0;
  if (product.category === 'Ready-to-Wear') score += 50;
  else if (product.category === 'Cashmere') score += 45;
  else if (APPAREL_CATEGORIES.has(product.category)) score += 25;

  const badge = (product.badge || '').toLowerCase();
  if (badge.includes('new')) score += 30;
  if (badge.includes('drop')) score += 25;
  if (badge.includes('trending') || badge.includes('bestseller')) score += 20;
  if (product.inDiscoverDrops) score += 10;
  if (product.stockCount > 0) score += 5;
  return score;
}

export function EntryDropPopup() {
  const {
    products,
    catalogLoading,
    screen,
    navigateTo,
    addToCart,
    applyPromoCode,
    appliedPromo,
    formatPrice,
    showToast,
  } = useAura();

  const [isOpen, setIsOpen] = useState(false);
  const [hasDismissed, setHasDismissed] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [claimingPromo, setClaimingPromo] = useState(false);

  const featuredClothes = useMemo(() => {
    const available = products.filter((p) => p.stockCount > 0);
    const pool = available.length > 0 ? available : products;
    return [...pool]
      .sort((a, b) => scoreApparelFeature(b) - scoreApparelFeature(a))
      .slice(0, 4);
  }, [products]);

  // Open once on initial storefront entry (never interrupt checkout, Paystack callbacks, or admin)
  useEffect(() => {
    if (hasDismissed || isOpen) return;
    if (catalogLoading || featuredClothes.length === 0) return;
    if (screen !== 'discover' && screen !== 'shop') return;

    const params = new URLSearchParams(window.location.search);
    if (params.get('reference') || params.get('trxref')) {
      setHasDismissed(true);
      return;
    }

    const timer = window.setTimeout(() => {
      setIsOpen(true);
    }, 900);

    return () => window.clearTimeout(timer);
  }, [catalogLoading, featuredClothes.length, hasDismissed, isOpen, screen]);

  // Auto-close cleanly if user opens Cookie Preferences modal so modals never stack
  useEffect(() => {
    const closeOnCookieModal = () => {
      if (isOpen) {
        setIsOpen(false);
        setHasDismissed(true);
      }
    };
    window.addEventListener('aura:open-cookie-preferences', closeOnCookieModal);
    return () => window.removeEventListener('aura:open-cookie-preferences', closeOnCookieModal);
  }, [isOpen]);

  // Escape key closes popup
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setHasDismissed(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  // Gentle auto-rotation through the latest clothing drops
  useEffect(() => {
    if (!isOpen || isPaused || featuredClothes.length <= 1) return;
    const interval = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % featuredClothes.length);
    }, 4500);
    return () => window.clearInterval(interval);
  }, [isOpen, isPaused, featuredClothes.length]);

  if (!isOpen || featuredClothes.length === 0) {
    return null;
  }

  const activeIndex = slideIndex % featuredClothes.length;
  const activeProduct = featuredClothes[activeIndex];
  const promoApplied = appliedPromo?.code === 'AURA10';
  const hasDiscount = Boolean(
    activeProduct.compareAtPrice && activeProduct.compareAtPrice > activeProduct.price
  );
  const discountPct = hasDiscount
    ? Math.round(
        ((activeProduct.compareAtPrice! - activeProduct.price) / activeProduct.compareAtPrice!) *
          100
      )
    : 0;

  const closePopup = () => {
    setIsOpen(false);
    setHasDismissed(true);
  };

  const handlePrev = () => {
    setIsPaused(true);
    setSlideIndex((prev) => (prev - 1 + featuredClothes.length) % featuredClothes.length);
  };

  const handleNext = () => {
    setIsPaused(true);
    setSlideIndex((prev) => (prev + 1) % featuredClothes.length);
  };

  const handleClaimPromo = async () => {
    if (promoApplied || claimingPromo) return;
    setClaimingPromo(true);
    const res = await applyPromoCode('AURA10');
    setClaimingPromo(false);
    showToast(res.ok ? 'Promo code AURA10 applied (10% off)' : res.message);
  };

  const handleViewLook = () => {
    closePopup();
    navigateTo('product', { productId: activeProduct.id });
  };

  const handleBrowseClothes = () => {
    closePopup();
    navigateTo('shop', { category: 'Ready-to-Wear' });
  };

  const handleQuickAdd = async () => {
    await addToCart(activeProduct);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-drop-ad-title"
      onClick={closePopup}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 backdrop-blur-[2px] p-gutter-md sm:p-gutter-xl"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        className="relative w-full max-w-2xl rounded-xl bg-surface border border-line shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 max-h-[90vh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={closePopup}
          aria-label="Close latest clothes spotlight"
          className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-surface/90 text-ink border border-line flex items-center justify-center hover:bg-surface-2 transition-colors cursor-pointer shadow-sm"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            close
          </span>
        </button>

        {/* Left / Top Editorial Image Carousel */}
        <div className="relative md:col-span-6 bg-surface-2 aspect-square md:aspect-auto md:min-h-[380px]">
          <AuraImage
            src={activeProduct.image}
            alt={activeProduct.title}
            className="w-full h-full object-contain"
          />

          <div className="absolute inset-x-0 top-0 p-gutter-md flex items-center justify-between gap-gutter-xs pointer-events-none">
            <span
              className={`rounded-full px-gutter-md py-1 font-label text-label-sm shadow-sm ${
                activeProduct.stockCount <= 0
                  ? 'bg-inverse text-on-inverse'
                  : 'bg-primary text-on-primary'
              }`}
            >
              {activeProduct.stockCount <= 0 ? 'Out of Stock' : activeProduct.badge || 'New Drop'}
            </span>
            {hasDiscount && activeProduct.stockCount > 0 && discountPct > 0 && (
              <span className="rounded-full bg-surface text-primary border border-line px-gutter-sm py-0.5 font-label text-label-sm shadow-sm tabular-nums mr-10">
                -{discountPct}%
              </span>
            )}
          </div>

          {featuredClothes.length > 1 && (
            <>
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous featured outfit"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-surface/90 text-ink border border-line flex items-center justify-center hover:bg-surface cursor-pointer shadow-sm"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  chevron_left
                </span>
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next featured outfit"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-surface/90 text-ink border border-line flex items-center justify-center hover:bg-surface cursor-pointer shadow-sm"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  chevron_right
                </span>
              </button>

              <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-1.5">
                {featuredClothes.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={`View ${item.title}`}
                    onClick={() => {
                      setIsPaused(true);
                      setSlideIndex(idx);
                    }}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      idx === activeIndex
                        ? 'w-5 bg-primary'
                        : 'w-2 bg-surface/80 hover:bg-surface'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Right / Editorial Ad Details & Actions */}
        <div className="md:col-span-6 p-gutter-lg sm:p-gutter-xl flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm pr-6">
            <div className="flex items-center gap-gutter-xs">
              <img
                src="/assets/aistudio/Aura_Collections_Gold_Monogram_Logo_a081be99.png"
                alt="Aura Collections"
                className="w-6 h-6 rounded-full object-cover ring-1 ring-line bg-inverse shrink-0"
              />
              <span className="font-label text-label-sm uppercase tracking-wider text-primary">
                Aura Season Edit · New Arrivals
              </span>
            </div>

            <h2 id="entry-drop-ad-title" className="font-headline text-headline-md text-ink">
              Fresh Wardrobe Drops Just Landed
            </h2>
            <p className="text-body-sm text-ink-2">
              Discover silk slip silhouettes, Italian cashmere, and tailored wool outerwear curated for this season.
            </p>
          </div>

          {/* Highlighted Outfit Card */}
          <div className="rounded-lg border border-line bg-surface-2 p-gutter-md flex flex-col gap-gutter-xs">
            <div className="flex items-start justify-between gap-gutter-sm">
              <div className="min-w-0">
                <p className="font-label text-label-sm text-primary uppercase">
                  {activeProduct.category}
                </p>
                <h3 className="font-title text-title-md text-ink truncate">
                  {activeProduct.title}
                </h3>
                <p
                  className={`text-body-sm line-clamp-1 ${
                    activeProduct.stockCount <= 0 ? 'text-danger font-label' : 'text-ink-2'
                  }`}
                >
                  {activeProduct.stockCount <= 0
                    ? 'Out of stock · Coming soon'
                    : activeProduct.subtitle}
                </p>
              </div>
              <div className="flex flex-col items-end shrink-0">
                <span className="font-title text-title-md text-ink tabular-nums">
                  {formatPrice(activeProduct.price)}
                </span>
                {hasDiscount && activeProduct.compareAtPrice && (
                  <span className="text-body-sm text-ink-2 line-through tabular-nums">
                    {formatPrice(activeProduct.compareAtPrice)}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-gutter-xs pt-gutter-xs">
              <button
                type="button"
                onClick={handleViewLook}
                className="flex-1 rounded-full bg-surface text-ink border border-line px-gutter-md py-1.5 font-label text-label-sm hover:border-primary transition-colors cursor-pointer"
              >
                View Look
              </button>
              <button
                type="button"
                disabled={activeProduct.stockCount <= 0}
                onClick={handleQuickAdd}
                className="flex-1 rounded-full bg-primary text-on-primary px-gutter-md py-1.5 font-label text-label-sm hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity cursor-pointer"
              >
                {activeProduct.stockCount <= 0 ? 'Coming Soon' : 'Quick Add'}
              </button>
            </div>
          </div>

          {/* Seasonal Shopping Ad Offer */}
          <div className="rounded-lg border border-primary/30 bg-primary-soft/50 px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
            <div className="flex flex-col">
              <span className="font-label text-label-md text-ink">
                10% Off New Arrivals · <span className="text-primary">AURA10</span>
              </span>
              <span className="text-body-sm text-ink-2">
                Instant discount applied to your bag
              </span>
            </div>
            <button
              type="button"
              onClick={handleClaimPromo}
              disabled={promoApplied || claimingPromo}
              className={`rounded-full px-gutter-md py-1.5 font-label text-label-sm shrink-0 transition-colors ${
                promoApplied
                  ? 'bg-tertiary/20 text-tertiary cursor-default'
                  : 'bg-inverse text-on-inverse hover:opacity-90 cursor-pointer'
              }`}
            >
              {promoApplied ? 'Applied' : claimingPromo ? 'Applying...' : 'Claim 10%'}
            </button>
          </div>

          {/* Primary Shop CTA & Dismiss */}
          <div className="flex flex-col gap-gutter-xs">
            <button
              type="button"
              onClick={handleBrowseClothes}
              className="w-full rounded-full bg-primary text-on-primary py-gutter-sm px-gutter-lg font-label text-label-lg hover:opacity-90 transition-opacity cursor-pointer"
            >
              Shop Latest Clothes
            </button>
            <button
              type="button"
              onClick={closePopup}
              className="w-full py-1 font-label text-label-sm text-ink-2 hover:text-ink transition-colors cursor-pointer"
            >
              No thanks, continue browsing
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
