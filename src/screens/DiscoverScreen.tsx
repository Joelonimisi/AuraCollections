import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuraImage } from '../components/AuraImage';
import { AuthCard } from '../components/AuthCard';
import { StorefrontFooter } from '../components/StorefrontFooter';
import { TopAppBar } from '../components/TopAppBar';
import { useAura } from '../context/AuraContext';
import { Product } from '../types/aura';

const DISCOVER_CHIPS = ['Curated', 'Daily Drops', 'New York', 'Gold Tier', 'Sustainable'] as const;
type DiscoverChip = (typeof DISCOVER_CHIPS)[number];

export function DiscoverScreen() {
  const {
    user,
    profile,
    isAdmin,
    points,
    annualSpend,
    products,
    collections,
    catalogLoading,
    seedCatalogAsAdmin,
    navigateTo,
    searchQuery,
    recentlyViewedIds,
    isProductWishlisted,
    toggleWishlist,
    formatPrice,
  } = useAura();
  const [selectedChip, setSelectedChip] = useState<DiscoverChip>('Curated');
  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const [showPerkModal, setShowPerkModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showCampaignModal, setShowCampaignModal] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const carouselRef = useRef<HTMLDivElement>(null);

  const isGoldMember = points >= 500 || annualSpend >= 1000;

  const dailyDrops = useMemo(() => {
    const drops = products.filter((p) => p.inDiscoverDrops);
    return drops.length > 0 ? drops : products.slice(0, 4);
  }, [products]);

  const recentlyViewedProducts = useMemo(
    () =>
      recentlyViewedIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p)),
    [products, recentlyViewedIds]
  );

  const trendingItems = useMemo(() => {
    const base = products.filter((p) => p.inTrendingToday || selectedChip !== 'Curated');
    const byChip =
      selectedChip === 'Curated'
        ? products.filter((p) => p.inTrendingToday)
        : base.filter((p) => p.discoverTags.includes(selectedChip));
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byChip;
    return byChip.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, searchQuery, selectedChip]);

  const discoverCollections = useMemo(() => {
    const tagged = collections.filter((c) => c.variant === 'discover');
    const source = tagged.length > 0 ? tagged : collections;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return source;
    return source.filter(
      (c) => c.title.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q)
    );
  }, [collections, searchQuery]);

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || dailyDrops.length === 0) return;
    const cardWidth = el.firstElementChild?.getBoundingClientRect().width ?? 320;
    const idx = Math.round(el.scrollLeft / (cardWidth + 16));
    setActiveSlide(Math.max(0, Math.min(dailyDrops.length - 1, idx)));
  };

  const scrollToSlide = useCallback((idx: number) => {
    const el = carouselRef.current;
    if (!el) return;
    const child = el.children[idx] as HTMLElement | undefined;
    if (child) {
      el.scrollTo({ left: child.offsetLeft - el.offsetLeft, behavior: 'smooth' });
      setActiveSlide(idx);
    }
  }, []);

  // Auto-slide Daily Drops continuously from right to left
  useEffect(() => {
    if (catalogLoading || dailyDrops.length <= 1 || carouselPaused) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => {
        const nextIdx = (prev + 1) % dailyDrops.length;
        const el = carouselRef.current;
        const child = el?.children[nextIdx] as HTMLElement | undefined;
        if (el && child) {
          el.scrollTo({ left: child.offsetLeft - el.offsetLeft, behavior: 'smooth' });
        }
        return nextIdx;
      });
    }, 3400);
    return () => window.clearInterval(timer);
  }, [carouselPaused, catalogLoading, dailyDrops.length]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedCatalogAsAdmin();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopAppBar
        searchPlaceholder="Search silk dresses, ceramics, jewelry..."
        onSearchSubmit={(q) => navigateTo('shop', { searchQuery: q })}
      />

      <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl pb-28 flex flex-col gap-section">
        {/* 1. Aura Gold Perk Banner */}
        <section
          aria-label="Aura Gold Perk"
          className="rounded-lg bg-inverse text-on-inverse p-gutter-lg sm:p-gutter-xl flex items-center justify-between gap-gutter-lg"
        >
          <div className="flex items-start gap-gutter-md min-w-0">
            <div className="w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                redeem
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs min-w-0">
              <h2 className="font-title text-title-md text-on-inverse">
                {isGoldMember ? 'Aura Gold Perk Active' : 'Aura Membership Perks'}
              </h2>
              <p className="text-body-sm text-on-inverse/80 text-pretty">
                {isGoldMember
                  ? '5% member savings and priority courier delivery unlocked on your account.'
                  : `Earn 500 points or ${formatPrice(1000, { decimals: 0 })} in annual orders to unlock 5% off and express perks.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowPerkModal(true)}
            className="shrink-0 rounded-full bg-primary-soft text-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:bg-surface transition-colors duration-state-change whitespace-nowrap cursor-pointer"
          >
            View details
          </button>
        </section>

        {/* Empty Storefront State if catalog hasn't been initialized yet */}
        {!catalogLoading && products.length === 0 && (
          <section className="rounded-lg border border-line bg-surface p-gutter-xl flex flex-col items-start gap-gutter-md">
            <h1 className="font-headline text-headline-md text-ink">Storefront Catalog Setup</h1>
            <p className="text-body-md text-ink-2">
              {isAdmin
                ? 'Your live Firestore catalog is empty. Initialize the starter collection or add products in Store Operations.'
                : 'Our seasonal collection is currently being stocked. Sign in as a store administrator to publish inventory.'}
            </p>
            {isAdmin ? (
              <button
                type="button"
                disabled={seeding}
                onClick={handleSeed}
                className="rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-sm font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {seeding ? 'Initializing Catalog...' : 'Initialize Starter Catalog'}
              </button>
            ) : !user ? (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
              >
                Sign in to Aura
              </button>
            ) : null}
          </section>
        )}

        {/* 2. Daily Drops Carousel (Right-to-Left Auto Slide) */}
        {(catalogLoading || dailyDrops.length > 0) && (
          <section
            aria-labelledby="daily-drops-heading"
            onMouseEnter={() => setCarouselPaused(true)}
            onMouseLeave={() => setCarouselPaused(false)}
            onTouchStart={() => setCarouselPaused(true)}
            onTouchEnd={() => setCarouselPaused(false)}
            onFocus={() => setCarouselPaused(true)}
            onBlur={() => setCarouselPaused(false)}
            className="flex flex-col gap-gutter-md"
          >
            <div className="flex items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <h1 id="daily-drops-heading" className="font-headline text-headline-lg text-ink">
                  Daily Drops
                </h1>
              </div>
              <div className="flex items-center gap-gutter-sm">
                {dailyDrops.length > 1 && (
                  <div className="hidden sm:flex items-center gap-gutter-xs">
                    <button
                      type="button"
                      aria-label="Previous drop"
                      onClick={() =>
                        scrollToSlide((activeSlide - 1 + dailyDrops.length) % dailyDrops.length)
                      }
                      className="w-8 h-8 rounded-full bg-surface-2 border border-line text-ink hover:border-primary flex items-center justify-center cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        chevron_left
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label="Next drop"
                      onClick={() => scrollToSlide((activeSlide + 1) % dailyDrops.length)}
                      className="w-8 h-8 rounded-full bg-surface-2 border border-line text-ink hover:border-primary flex items-center justify-center cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        chevron_right
                      </span>
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => navigateTo('shop', { collectionId: null, category: 'All Items' })}
                  className="font-label text-label-lg text-primary hover:underline cursor-pointer"
                >
                  See all
                </button>
              </div>
            </div>

            {catalogLoading ? (
              <div className="flex gap-gutter-lg overflow-hidden">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="shrink-0 w-[82%] sm:w-[320px] h-72 rounded-lg bg-surface-2 border border-line animate-pulse"
                  />
                ))}
              </div>
            ) : (
              <>
                <div
                  ref={carouselRef}
                  onScroll={handleCarouselScroll}
                  className="flex gap-gutter-lg overflow-x-auto snap-x snap-mandatory pb-gutter-xs -mx-gutter-lg px-gutter-lg sm:mx-0 sm:px-0 no-scrollbar"
                >
                  {dailyDrops.map((item) => {
                    const outOfStock = item.stockCount <= 0;
                    const wishlisted = isProductWishlisted(item.id);
                    const hasDiscount = Boolean(
                      item.compareAtPrice && item.compareAtPrice > item.price
                    );
                    const discountPct = hasDiscount
                      ? Math.round(
                          ((item.compareAtPrice! - item.price) / item.compareAtPrice!) * 100
                        )
                      : 0;
                    return (
                      <article
                        key={item.id}
                        className={`snap-start shrink-0 w-[82%] sm:w-[320px] rounded-lg bg-surface border border-line overflow-hidden flex flex-col hover:border-primary transition-colors duration-state-change ${
                          outOfStock ? 'opacity-85' : ''
                        }`}
                      >
                        <div className="relative w-full h-56 bg-surface-2">
                          <button
                            type="button"
                            onClick={() => navigateTo('product', { productId: item.id })}
                            className="block w-full h-full cursor-pointer"
                            aria-label={`View ${item.title}`}
                          >
                            <AuraImage src={item.image} alt={item.title} className="w-full h-full object-contain" />
                          </button>
                          {(outOfStock || item.badge) && (
                            <span
                              className={`pointer-events-none absolute top-gutter-md left-gutter-md rounded-full px-gutter-md py-gutter-xs font-label text-label-sm ${
                                outOfStock
                                  ? 'bg-inverse text-on-inverse'
                                  : item.badgeVariant === 'primary'
                                    ? 'bg-primary text-on-primary'
                                    : 'bg-surface text-ink border border-line'
                              }`}
                            >
                              {outOfStock ? 'Out of Stock' : item.badge}
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label={wishlisted ? `Remove ${item.title} from wishlist` : `Save ${item.title} to wishlist`}
                            aria-pressed={wishlisted}
                            onClick={() => toggleWishlist(item)}
                            className={`absolute top-gutter-md right-gutter-md w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                              wishlisted
                                ? 'bg-primary text-on-primary border-primary'
                                : 'bg-surface/90 text-ink border-line hover:text-primary'
                            }`}
                          >
                            <span
                              className={`material-symbols-outlined text-[18px] ${wishlisted ? 'filled' : ''}`}
                              aria-hidden="true"
                            >
                              favorite
                            </span>
                          </button>
                          {hasDiscount && !outOfStock && discountPct > 0 && (
                            <span className="pointer-events-none absolute bottom-gutter-md left-gutter-md rounded-full bg-primary text-on-primary px-gutter-sm py-0.5 font-label text-label-sm tabular-nums">
                              -{discountPct}%
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => navigateTo('product', { productId: item.id })}
                          className="text-left p-gutter-lg flex items-center justify-between gap-gutter-md w-full cursor-pointer"
                        >
                          <div className="min-w-0 flex flex-col">
                            <h3 className="font-title text-title-md text-ink truncate">{item.title}</h3>
                            {outOfStock && (
                              <span className="text-body-sm text-danger font-label">
                                Out of stock · Coming soon
                              </span>
                            )}
                          </div>
                          <div className="flex flex-col items-end shrink-0">
                            <span className="font-label text-label-lg text-ink tabular-nums">
                              {formatPrice(item.price)}
                            </span>
                            {hasDiscount && item.compareAtPrice && (
                              <span className="text-body-sm text-ink-2 line-through tabular-nums">
                                {formatPrice(item.compareAtPrice)}
                              </span>
                            )}
                          </div>
                        </button>
                      </article>
                    );
                  })}
                </div>

                {/* Page Dots */}
                <div className="flex items-center justify-center gap-gutter-sm">
                  {dailyDrops.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-label={`View slide ${idx + 1}: ${item.title}`}
                      onClick={() => scrollToSlide(idx)}
                      className={`h-1.5 rounded-full transition-all duration-state-change cursor-pointer ${
                        activeSlide === idx ? 'w-5 bg-primary' : 'w-1.5 bg-line hover:bg-ink-2'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </section>
        )}

        {/* 3. Filter Chips */}
        <section
          aria-label="Discover filters"
          className="flex items-center gap-gutter-sm overflow-x-auto pb-gutter-xs -mx-gutter-lg px-gutter-lg sm:mx-0 sm:px-0 no-scrollbar"
        >
          {DISCOVER_CHIPS.map((chip) => {
            const active = selectedChip === chip;
            return (
              <button
                key={chip}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedChip(chip)}
                className={`shrink-0 rounded-full px-gutter-lg py-gutter-sm font-label text-label-md transition-colors duration-state-change whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-2 text-ink border border-line hover:bg-primary-soft hover:text-primary'
                }`}
              >
                {chip}
              </button>
            );
          })}
        </section>

        {/* 4. Trending Today List */}
        {(catalogLoading || products.length > 0) && (
          <section aria-labelledby="trending-heading" className="flex flex-col gap-gutter-md">
            <div className="flex items-end justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-center gap-gutter-sm">
                  <h2 id="trending-heading" className="font-headline text-headline-md text-ink">
                    {selectedChip === 'Curated' ? 'Trending Today' : `${selectedChip} Picks`}
                  </h2>
                  <span className="rounded-full bg-primary-soft text-primary px-gutter-sm py-0.5 font-label text-label-md tabular-nums">
                    {trendingItems.length}
                  </span>
                </div>
                <p className="text-body-sm text-ink-2">
                  Standard delivery in 2-4 business days with real-time tracking
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('shop', { collectionId: null, category: 'All Items' })}
                className="inline-flex items-center gap-gutter-xs text-primary font-label text-label-lg shrink-0 hover:underline cursor-pointer"
              >
                <span>See all</span>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  chevron_right
                </span>
              </button>
            </div>

            {catalogLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-lg border border-line bg-surface-2 animate-pulse"
                  />
                ))}
              </div>
            ) : trendingItems.length === 0 ? (
              <div className="rounded-lg border border-line bg-surface-2 p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
                <p className="font-title text-title-md text-ink">No matching items</p>
                <p className="text-body-sm text-ink-2">
                  Try clearing your search or selecting another curated filter.
                </p>
              </div>
            ) : (
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                {trendingItems.map((item) => {
                  const outOfStock = item.stockCount <= 0;
                  const hasDiscount = Boolean(
                    item.compareAtPrice && item.compareAtPrice > item.price
                  );
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => navigateTo('product', { productId: item.id })}
                        className="w-full text-left flex items-center gap-gutter-md rounded-lg border border-line bg-surface p-gutter-md hover:border-primary transition-colors duration-state-change cursor-pointer"
                      >
                        <AuraImage
                          src={item.image}
                          alt={item.title}
                          className="w-16 h-16 rounded-md object-contain bg-surface-2 shrink-0"
                        />
                        <div className="flex flex-col gap-gutter-xs flex-1 min-w-0">
                          <span className="font-title text-title-md text-ink truncate">{item.title}</span>
                          <span
                            className={`text-body-sm truncate ${
                              outOfStock ? 'text-danger font-label' : 'text-ink-2'
                            }`}
                          >
                            {outOfStock ? 'Out of stock · Coming soon' : item.subtitle}
                          </span>
                        </div>
                        <div className="flex flex-col items-end shrink-0">
                          <span className="font-label text-label-lg text-ink tabular-nums">
                            {formatPrice(item.price)}
                          </span>
                          {hasDiscount && item.compareAtPrice && (
                            <span className="text-body-sm text-ink-2 line-through tabular-nums">
                              {formatPrice(item.compareAtPrice)}
                            </span>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {/* 5. Curated Collections List */}
        {(catalogLoading || discoverCollections.length > 0) && (
          <section aria-labelledby="collections-heading" className="flex flex-col gap-gutter-md">
            <div className="flex items-end justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-center gap-gutter-sm">
                  <h2 id="collections-heading" className="font-headline text-headline-md text-ink">
                    Curated Collections
                  </h2>
                  <span className="rounded-full bg-surface-2 text-ink px-gutter-sm py-0.5 font-label text-label-md tabular-nums">
                    {discoverCollections.length}
                  </span>
                </div>
                <p className="text-body-sm text-ink-2">
                  Seasonal capsules curated from our studio artisans
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('shop', { collectionId: null, category: 'All Items' })}
                className="inline-flex items-center gap-gutter-xs text-primary font-label text-label-lg shrink-0 hover:underline cursor-pointer"
              >
                <span>Explore</span>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
            </div>

            {catalogLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-lg border border-line bg-surface-2 animate-pulse"
                  />
                ))}
              </div>
            ) : (
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                {discoverCollections.map((col) => (
                  <li key={col.id}>
                    <button
                      type="button"
                      onClick={() =>
                        navigateTo('shop', { collectionId: col.id, category: 'All Items' })
                      }
                      className="w-full text-left flex items-center gap-gutter-md rounded-lg border border-line bg-surface p-gutter-md hover:border-primary transition-colors duration-state-change cursor-pointer"
                    >
                      <AuraImage
                        src={col.image}
                        alt={col.title}
                        className="w-20 h-16 rounded-md object-cover bg-surface-2 shrink-0"
                      />
                      <div className="flex flex-col gap-gutter-xs flex-1 min-w-0">
                        <span className="font-title text-title-md text-ink truncate">{col.title}</span>
                        <span className="text-body-sm text-ink-2 truncate">{col.subtitle}</span>
                      </div>
                      <span className="font-label text-label-lg text-ink tabular-nums shrink-0">
                        {col.priceLabel || `${col.piecesCount} pcs`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* 6. Aura Campaign Film Editorial Spotlight */}
        <section
          aria-labelledby="campaign-film-heading"
          className="rounded-xl border border-line bg-surface p-gutter-lg sm:p-gutter-xl grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-center"
        >
          <button
            type="button"
            onClick={() => setShowCampaignModal(true)}
            className="md:col-span-6 relative aspect-video w-full rounded-lg overflow-hidden border border-line bg-surface-2 group cursor-pointer"
          >
            <video
              src="/aura-promo-campaign.mp4"
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              className="w-full h-full object-cover"
            />
            <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-inverse/90 text-on-inverse px-gutter-md py-1.5 font-label text-label-sm shadow-sm group-hover:bg-primary transition-colors">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                play_arrow
              </span>
              <span>Watch with Sound</span>
            </span>
          </button>

          <div className="md:col-span-6 flex flex-col gap-gutter-sm items-start">
            <span className="rounded-full bg-primary-soft text-primary px-gutter-md py-gutter-xs font-label text-label-sm">
              Aura Season Film · 22s Lookbook
            </span>
            <h2 id="campaign-film-heading" className="font-headline text-headline-md text-ink">
              Curated by Aura. Paid with Paystack.
            </h2>
            <p className="text-body-md text-ink-2 text-pretty">
              Explore the latest mulberry silk silhouettes, handcrafted gold jewelry, and seamless
              one-tap Paystack checkout — delivered straight to your door.
            </p>
            <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                onClick={() => setShowCampaignModal(true)}
                className="inline-flex items-center gap-gutter-xs rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  play_circle
                </span>
                <span>Play Campaign Film</span>
              </button>
              <button
                type="button"
                onClick={() => navigateTo('shop')}
                className="rounded-full bg-surface-2 text-ink border border-line px-gutter-lg py-gutter-sm font-label text-label-md hover:border-primary cursor-pointer"
              >
                Shop Featured Looks
              </button>
            </div>
          </div>
        </section>
        {/* 7. Recently Viewed Pieces */}
        {recentlyViewedProducts.length > 0 && (
          <section aria-labelledby="discover-recent-heading" className="flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <h2 id="discover-recent-heading" className="font-headline text-headline-md text-ink">
                  Recently Viewed
                </h2>
                <p className="text-body-sm text-ink-2">
                  Pick up right where you left off across your latest views
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('shop')}
                className="font-label text-label-lg text-primary hover:underline shrink-0 cursor-pointer"
              >
                Browse Shop
              </button>
            </div>
            <div className="flex gap-gutter-md overflow-x-auto pb-gutter-xs -mx-gutter-lg px-gutter-lg sm:mx-0 sm:px-0 no-scrollbar">
              {recentlyViewedProducts.map((item) => {
                const hasDiscount = Boolean(
                  item.compareAtPrice && item.compareAtPrice > item.price
                );
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo('product', { productId: item.id })}
                    className="text-left shrink-0 w-44 sm:w-48 rounded-lg border border-line bg-surface overflow-hidden hover:border-primary transition-colors cursor-pointer flex flex-col"
                  >
                    <div className="w-full h-36 bg-surface-2">
                      <AuraImage
                        src={item.image}
                        alt={item.title}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="p-gutter-sm flex flex-col gap-0.5">
                      <span className="font-title text-title-sm text-ink truncate">
                        {item.title}
                      </span>
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="font-label text-label-md text-primary tabular-nums">
                          {formatPrice(item.price)}
                        </span>
                        {hasDiscount && item.compareAtPrice && (
                          <span className="text-body-sm text-ink-2 line-through tabular-nums">
                            {formatPrice(item.compareAtPrice)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <StorefrontFooter />
      </main>

      {/* Aura Gold Perk Details Modal */}
      {showPerkModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="perk-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-gutter-lg"
          onClick={() => setShowPerkModal(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md">
                <div className="w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    redeem
                  </span>
                </div>
                <div>
                  <h3 id="perk-modal-title" className="font-headline text-headline-md text-ink">
                    Aura Gold Membership
                  </h3>
                  <p className="text-body-sm text-ink-2">
                    {user
                      ? `${profile?.displayName || user.email} · ${isGoldMember ? 'Gold Tier Active' : `${points} / 500 pts`}`
                      : 'Sign in with Google or email to track points'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close details"
                onClick={() => setShowPerkModal(false)}
                className="w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <p className="text-body-md text-ink-2">
              Members earn loyalty points on every order (20% of subtotal). Reaching 500 points or{' '}
              {formatPrice(1000, { decimals: 0 })} in annual orders unlocks Aura Gold: an automatic 5%
              member discount and priority dispatch on every order.
            </p>
            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setShowPerkModal(false)}
                className="rounded-full bg-surface text-ink border border-line px-gutter-lg py-gutter-sm font-label text-label-md hover:bg-surface-2 cursor-pointer"
              >
                Close
              </button>
              {!user ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowPerkModal(false);
                    setShowAuthModal(true);
                  }}
                  className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
                >
                  Sign in to Aura
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowPerkModal(false);
                    navigateTo('shop');
                  }}
                  className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
                >
                  Explore Collection
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Auth Modal */}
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

      {/* Campaign Film Modal */}
      {showCampaignModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="campaign-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 backdrop-blur-[2px] p-gutter-md sm:p-gutter-xl"
          onClick={() => setShowCampaignModal(false)}
        >
          <div
            className="w-full max-w-4xl rounded-xl bg-surface border border-line overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-gutter-lg py-gutter-md border-b border-line flex items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-xs">
                <img
                  src="/assets/aistudio/Aura_Collections_Gold_Monogram_Logo_a081be99.png"
                  alt="Aura Collections"
                  className="w-6 h-6 rounded-full object-cover bg-inverse"
                />
                <h3 id="campaign-modal-title" className="font-title text-title-md text-ink">
                  Aura Collections · Official Promotional Film
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close campaign video"
                onClick={() => setShowCampaignModal(false)}
                className="w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <div className="bg-surface-2 aspect-video w-full">
              <video
                src="/aura-promo-campaign.mp4"
                controls
                autoPlay
                playsInline
                className="w-full h-full object-contain bg-surface"
              />
            </div>
            <div className="px-gutter-lg py-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm bg-surface border-t border-line">
              <span className="text-body-sm text-ink-2">
                Use code <strong className="text-primary">AURA10</strong> at checkout for 10% off.
              </span>
              <div className="flex items-center gap-gutter-sm">
                <a
                  href="/aura-promo-campaign.mp4"
                  download="aura-collections-promo.mp4"
                  className="rounded-full bg-surface-2 text-ink border border-line px-gutter-md py-gutter-xs font-label text-label-md hover:border-primary"
                >
                  Download MP4
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setShowCampaignModal(false);
                    navigateTo('shop');
                  }}
                  className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-xs font-label text-label-md hover:opacity-90 cursor-pointer"
                >
                  Shop Collection
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
