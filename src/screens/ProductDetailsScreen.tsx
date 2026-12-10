import { useEffect, useMemo, useRef, useState } from 'react';
import { AuraImage } from '../components/AuraImage';
import { FancyCartIcon } from '../components/FancyCartIcon';
import { StorefrontFooter } from '../components/StorefrontFooter';
import { SupportCenterModal } from '../components/SupportCenterModal';
import { TopAppBar } from '../components/TopAppBar';
import { useAura } from '../context/AuraContext';
import {
  createProductReview,
  deleteProductReview,
  fetchProductReviews,
} from '../lib/auraService';
import { Product, ProductReview } from '../types/aura';

export function ProductDetailsScreen() {
  const {
    user,
    products,
    catalogLoading,
    activeProduct,
    recentlyViewedIds,
    navigateTo,
    addToCart,
    isProductWishlisted,
    toggleWishlist,
    formatPrice,
    showToast,
  } = useAura();

  const [selectedSize, setSelectedSize] = useState<string>(activeProduct?.defaultSize ?? 'One Size');
  const [selectedColor, setSelectedColor] = useState<string>(activeProduct?.defaultColor ?? '');
  const [quantity, setQuantity] = useState(1);
  const [activeSlide, setActiveSlide] = useState(0);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [showProductSupport, setShowProductSupport] = useState(false);

  const carouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeProduct) return;
    setSelectedSize(activeProduct.defaultSize);
    setSelectedColor(activeProduct.defaultColor);
    setQuantity(1);

    let cancelled = false;
    setReviewsLoading(true);
    fetchProductReviews(activeProduct.id)
      .then((list) => {
        if (!cancelled) setReviews(list);
      })
      .finally(() => {
        if (!cancelled) setReviewsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeProduct]);

  const completeLookProducts = useMemo(() => {
    if (!activeProduct) return [];
    const curated = products.filter((p) => p.inCompleteLook && p.id !== activeProduct.id);
    if (curated.length >= 4) return curated;
    return products.filter((p) => p.id !== activeProduct.id).slice(0, 5);
  }, [activeProduct, products]);

  const recentlyViewedOthers = useMemo(() => {
    if (!activeProduct) return [];
    return recentlyViewedIds
      .filter((id) => id !== activeProduct.id)
      .map((id) => products.find((p) => p.id === id))
      .filter((p): p is Product => Boolean(p));
  }, [activeProduct, products, recentlyViewedIds]);

  const handleShare = async () => {
    if (!activeProduct) return;
    const shareUrl = window.location.href;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
      }
      showToast(`Link copied for ${activeProduct.title}`);
    } catch {
      showToast(`Ready to share ${activeProduct.title}`);
    }
  };

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el) return;
    const cardWidth = el.firstElementChild?.getBoundingClientRect().width ?? 280;
    const idx = Math.round(el.scrollLeft / (cardWidth + 12));
    setActiveSlide(Math.max(0, Math.min(2, idx)));
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeProduct || !reviewComment.trim()) return;
    setSubmittingReview(true);
    try {
      await createProductReview(activeProduct.id, user, reviewRating, reviewComment.trim());
      setReviewComment('');
      setReviewRating(5);
      setReviews(await fetchProductReviews(activeProduct.id));
      showToast('Review published');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!activeProduct) return;
    await deleteProductReview(activeProduct.id, reviewId);
    setReviews((prev) => prev.filter((r) => r.id !== reviewId));
    showToast('Review deleted');
  };

  if (catalogLoading && !activeProduct) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <TopAppBar
          searchPlaceholder="Search Product Details"
          onSearchSubmit={(q) => navigateTo('shop', { searchQuery: q })}
        />
        <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl">
          <div className="h-96 rounded-xl bg-surface-2 border border-line animate-pulse" />
        </main>
      </div>
    );
  }

  if (!activeProduct) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <TopAppBar
          searchPlaceholder="Search Product Details"
          onSearchSubmit={(q) => navigateTo('shop', { searchQuery: q })}
        />
        <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl flex flex-col items-center justify-center gap-gutter-md text-center">
          <h1 className="font-headline text-headline-md text-ink">Product unavailable</h1>
          <p className="text-body-md text-ink-2">
            Select an item from the catalog to view specifications and craftsmanship details.
          </p>
          <button
            type="button"
            onClick={() => navigateTo('shop')}
            className="rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-sm font-label text-label-md cursor-pointer"
          >
            Browse Shop
          </button>
        </main>
      </div>
    );
  }

  const wishlisted = isProductWishlisted(activeProduct.id);
  const displayWishlistCount = activeProduct.wishlistCount + (wishlisted ? 1 : 0);
  const displayRating =
    reviews.length > 0
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
      : activeProduct.ratingAvg;
  const displayReviewsCount = Math.max(activeProduct.reviewsCount, reviews.length);
  const outOfStock = activeProduct.stockCount <= 0;
  const hasDiscount = Boolean(
    activeProduct.compareAtPrice && activeProduct.compareAtPrice > activeProduct.price
  );
  const discountPct = hasDiscount
    ? Math.round(
        ((activeProduct.compareAtPrice! - activeProduct.price) / activeProduct.compareAtPrice!) *
          100
      )
    : 0;
  const maxPurchasableQty = Math.max(1, Math.min(50, activeProduct.stockCount));
  const safeQuantity = Math.min(quantity, maxPurchasableQty);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopAppBar
        searchPlaceholder="Search Product Details"
        onSearchSubmit={(q) => navigateTo('shop', { searchQuery: q })}
      />

      <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl pb-44 flex flex-col gap-section">
        {/* 1. Detail Header */}
        <section aria-labelledby="product-title" className="flex flex-col gap-gutter-lg">
          <div className="relative w-full h-80 sm:h-[440px] rounded-xl overflow-hidden bg-surface-2 border border-line">
            <AuraImage
              src={activeProduct.image}
              alt={activeProduct.title}
              className="w-full h-full object-contain"
            />
            <div className="absolute top-gutter-md right-gutter-md flex items-center gap-gutter-sm">
              <button
                type="button"
                aria-label="Save to wishlist"
                aria-pressed={wishlisted}
                onClick={() => toggleWishlist(activeProduct)}
                className={`inline-flex items-center justify-center w-10 h-10 rounded-full border transition-colors duration-state-change cursor-pointer ${
                  wishlisted
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-2 text-ink border-line hover:text-primary'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[20px] ${wishlisted ? 'filled' : ''}`}
                  aria-hidden="true"
                >
                  favorite
                </span>
              </button>
              <button
                type="button"
                aria-label="Share product"
                onClick={handleShare}
                className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-2 text-ink border border-line hover:text-primary transition-colors duration-state-change cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  share
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-gutter-sm">
            <span
              className={`self-start rounded-full px-gutter-md py-gutter-xs font-label text-label-md ${
                outOfStock ? 'bg-inverse text-on-inverse' : 'bg-primary-soft text-primary'
              }`}
            >
              {outOfStock
                ? 'Out of Stock · Coming Soon'
                : activeProduct.badge || activeProduct.category}
            </span>
            <h1
              id="product-title"
              className="font-display text-display-lg-mobile md:text-display-lg text-ink text-balance"
            >
              {activeProduct.title}
            </h1>
            <div className="flex flex-wrap items-baseline gap-gutter-sm">
              <span className="font-headline text-headline-md text-ink tabular-nums">
                {formatPrice(activeProduct.price)}
              </span>
              {hasDiscount && activeProduct.compareAtPrice && (
                <>
                  <span className="font-title text-title-md text-ink-2 line-through tabular-nums">
                    {formatPrice(activeProduct.compareAtPrice)}
                  </span>
                  {discountPct > 0 && (
                    <span className="rounded-full bg-primary-soft text-primary px-gutter-sm py-0.5 font-label text-label-sm tabular-nums">
                      Save {discountPct}%
                    </span>
                  )}
                </>
              )}
            </div>
            <p className={`text-body-md ${outOfStock ? 'text-danger font-label' : 'text-ink-2'}`}>
              {outOfStock
                ? 'Out of stock · New restock coming soon'
                : activeProduct.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-gutter-md rounded-lg bg-surface-2 p-gutter-lg">
            <div className="flex flex-col items-center gap-gutter-xs">
              <span className="font-title text-title-lg text-ink tabular-nums">
                {displayRating.toFixed(1)}
              </span>
              <span className="text-body-sm text-ink-2">Rating</span>
            </div>
            <div className="flex flex-col items-center gap-gutter-xs border-x border-line">
              <span className="font-title text-title-lg text-ink tabular-nums">
                {displayReviewsCount}
              </span>
              <span className="text-body-sm text-ink-2">Reviews</span>
            </div>
            <div className="flex flex-col items-center gap-gutter-xs">
              <span className="font-title text-title-lg text-ink tabular-nums">
                {displayWishlistCount}
              </span>
              <span className="text-body-sm text-ink-2">Wishlist</span>
            </div>
          </div>
        </section>

        {/* 2. Complete the Look Carousel */}
        {completeLookProducts.length > 0 && (
          <section aria-labelledby="complete-look-heading" className="flex flex-col gap-gutter-md">
            <div className="flex items-baseline justify-between gap-gutter-md">
              <h2 id="complete-look-heading" className="font-headline text-headline-md text-ink">
                Complete the Look
              </h2>
              <button
                type="button"
                onClick={() => navigateTo('shop')}
                className="font-label text-label-lg text-primary hover:underline cursor-pointer"
              >
                View all
              </button>
            </div>

            <div
              ref={carouselRef}
              onScroll={handleCarouselScroll}
              className="flex gap-gutter-md overflow-x-auto snap-x snap-mandatory pb-gutter-xs -mx-gutter-lg px-gutter-lg sm:mx-0 sm:px-0 no-scrollbar"
            >
              {completeLookProducts.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedSize(item.defaultSize);
                    setSelectedColor(item.defaultColor);
                    navigateTo('product', { productId: item.id });
                  }}
                  className="text-left snap-start shrink-0 w-[68%] sm:w-[280px] rounded-lg bg-surface border border-line overflow-hidden flex flex-col hover:border-primary transition-colors duration-state-change cursor-pointer"
                >
                  <div className="relative w-full h-44 bg-surface-2">
                    <AuraImage src={item.image} alt={item.title} className="w-full h-full object-contain" />
                    {item.badge && (
                      <span
                        className={`absolute top-gutter-sm left-gutter-sm rounded-full px-gutter-sm py-0.5 font-label text-label-sm ${
                          item.badgeVariant === 'primary'
                            ? 'bg-primary text-on-primary'
                            : item.badgeVariant === 'primary-soft'
                              ? 'bg-primary-soft text-primary'
                              : 'bg-surface text-ink border border-line'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <div className="p-gutter-md flex items-center justify-between gap-gutter-sm w-full">
                    <h3 className="font-title text-title-md text-ink truncate">{item.title}</h3>
                    <div className="flex items-baseline gap-1.5 shrink-0">
                      <span className="font-label text-label-lg text-ink tabular-nums">
                        {formatPrice(item.price, { decimals: 0 })}
                      </span>
                      {item.compareAtPrice && item.compareAtPrice > item.price && (
                        <span className="text-body-sm text-ink-2 line-through tabular-nums">
                          {formatPrice(item.compareAtPrice, { decimals: 0 })}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-center gap-gutter-sm" aria-hidden="true">
              {[0, 1, 2].map((dotIdx) => (
                <span
                  key={dotIdx}
                  className={`h-1.5 rounded-full transition-all ${
                    activeSlide === dotIdx ? 'w-5 bg-primary' : 'w-1.5 bg-line'
                  }`}
                />
              ))}
            </div>
          </section>
        )}

        {/* 3. Product Specifications & Variant Options */}
        <section aria-labelledby="specs-heading" className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 id="specs-heading" className="font-headline text-headline-md text-ink">
              Product Specifications
            </h2>
            <button
              type="button"
              onClick={() => setShowProductSupport(true)}
              className="inline-flex items-center gap-1 rounded-full bg-surface-2 border border-line text-ink px-gutter-md py-1 font-label text-label-md hover:border-primary hover:text-primary transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                support_agent
              </span>
              <span>Ask Concierge</span>
            </button>
          </div>

          {(activeProduct.sizeOptions.length > 1 || activeProduct.colorOptions.length > 0) && (
            <div className="rounded-lg border border-line bg-surface p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
              {activeProduct.sizeOptions.length > 1 && (
                <div className="flex flex-wrap items-center gap-gutter-xs">
                  <span className="font-label text-label-md text-ink-2 mr-1">Size:</span>
                  {activeProduct.sizeOptions.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setSelectedSize(sz)}
                      className={`rounded-full px-gutter-md py-1 font-label text-label-md transition-colors cursor-pointer ${
                        selectedSize === sz
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface-2 text-ink border border-line hover:border-primary'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              )}

              {activeProduct.colorOptions.length > 0 && (
                <div className="flex flex-wrap items-center gap-gutter-xs">
                  <span className="font-label text-label-md text-ink-2 mr-1">Colorway:</span>
                  {activeProduct.colorOptions.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setSelectedColor(color)}
                      className={`rounded-full px-gutter-md py-1 font-label text-label-md transition-colors cursor-pointer ${
                        selectedColor === color
                          ? 'bg-inverse text-on-inverse'
                          : 'bg-surface-2 text-ink border border-line hover:border-primary'
                      }`}
                    >
                      {color}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <span className="text-body-md text-ink-2">Material</span>
              <span className="font-label text-label-lg text-ink text-right">
                {activeProduct.specs.material}
              </span>
            </li>
            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <span className="text-body-md text-ink-2">Colorway</span>
              <span className="font-label text-label-lg text-ink text-right">
                {selectedColor}
              </span>
            </li>
            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <span className="text-body-md text-ink-2">Fit</span>
              <span className="font-label text-label-lg text-ink text-right">
                {activeProduct.specs.fit}
              </span>
            </li>
            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <span className="text-body-md text-ink-2">Care</span>
              <span className="font-label text-label-lg text-ink text-right">
                {activeProduct.specs.care}
              </span>
            </li>
            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <span className="text-body-md text-ink-2">Origin</span>
              <span className="font-label text-label-lg text-ink text-right">
                {activeProduct.specs.origin}
              </span>
            </li>
            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <span className="text-body-md text-ink-2">Availability</span>
              <span
                className={`font-label text-label-lg text-right tabular-nums ${
                  outOfStock ? 'text-danger' : 'text-ink'
                }`}
              >
                {activeProduct.stockCount > 0
                  ? `${activeProduct.stockCount} in stock`
                  : 'Out of stock · Coming soon'}
              </span>
            </li>
          </ul>
        </section>

        {/* 4. Design & Craftsmanship Prose Block */}
        <section aria-labelledby="craft-heading" className="flex flex-col gap-gutter-md max-w-prose">
          <h2 id="craft-heading" className="font-headline text-headline-md text-ink">
            Design &amp; Craftsmanship
          </h2>
          {outOfStock ? (
            <p className="text-body-lg text-danger font-label text-pretty">
              Out of stock — this piece has sold out for now, and a fresh seasonal restock is coming soon.
            </p>
          ) : (
            <p className="text-body-lg text-ink-2 text-pretty">
              {activeProduct.craftsmanshipSummary}
            </p>
          )}
          <ul className="flex flex-col gap-gutter-sm pl-gutter-lg list-disc text-body-md text-ink">
            {activeProduct.craftsmanshipHighlights.map((bullet) => (
              <li key={bullet}>{bullet}</li>
            ))}
          </ul>
        </section>

        {/* 5. Verified Customer Reviews */}
        <section aria-labelledby="reviews-heading" className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-md">
            <h2 id="reviews-heading" className="font-headline text-headline-md text-ink">
              Customer Reviews
            </h2>
            <span className="font-label text-label-md text-ink-2 tabular-nums">
              {reviews.length} posted
            </span>
          </div>

          {user ? (
            <form
              onSubmit={handleSubmitReview}
              className="rounded-lg border border-line bg-surface p-gutter-lg flex flex-col gap-gutter-sm"
            >
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-ink">Write a review</span>
                <div className="flex items-center gap-1" role="group" aria-label="Rating">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      aria-label={`${star} stars`}
                      className={`text-title-md cursor-pointer ${
                        star <= reviewRating ? 'text-primary' : 'text-line'
                      }`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={2}
                maxLength={600}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share fit, fabric quality, or styling impressions..."
                className="w-full rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface"
                required
              />
              <button
                type="submit"
                disabled={submittingReview || !reviewComment.trim()}
                className="self-end rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-xs font-label text-label-md hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                {submittingReview ? 'Posting...' : 'Post Review'}
              </button>
            </form>
          ) : (
            <div className="rounded-lg border border-line bg-surface-2 p-gutter-md flex items-center justify-between gap-gutter-md">
              <span className="text-body-sm text-ink-2">Sign in to leave a verified product review.</span>
              <button
                type="button"
                onClick={() => navigateTo('profile')}
                className="rounded-full bg-surface border border-line text-ink px-gutter-md py-gutter-xs font-label text-label-md hover:border-primary cursor-pointer shrink-0"
              >
                Sign in
              </button>
            </div>
          )}

          {reviewsLoading ? (
            <p className="text-body-sm text-ink-2">Loading reviews...</p>
          ) : reviews.length === 0 ? (
            <p className="text-body-sm text-ink-2">No customer reviews posted yet. Be the first to share feedback.</p>
          ) : (
            <ul className="flex flex-col gap-gutter-sm">
              {reviews.map((rev) => (
                <li
                  key={rev.id}
                  className="rounded-lg border border-line bg-surface p-gutter-md flex flex-col gap-gutter-xs"
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-title text-title-md text-ink">{rev.authorName}</span>
                    <div className="flex items-center gap-gutter-sm">
                      <span className="font-label text-label-md text-primary tabular-nums">
                        {'★'.repeat(rev.rating)}
                      </span>
                      {user?.uid === rev.userId && (
                        <button
                          type="button"
                          onClick={() => handleDeleteReview(rev.id)}
                          className="text-body-sm text-danger hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-body-md text-ink-2">{rev.comment}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
        {/* 6. Recently Viewed Shelf */}
        {recentlyViewedOthers.length > 0 && (
          <section aria-labelledby="product-recent-heading" className="flex flex-col gap-gutter-md">
            <h2 id="product-recent-heading" className="font-headline text-headline-md text-ink">
              Recently Viewed
            </h2>
            <div className="flex gap-gutter-md overflow-x-auto pb-gutter-xs -mx-gutter-lg px-gutter-lg sm:mx-0 sm:px-0 no-scrollbar">
              {recentlyViewedOthers.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo('product', { productId: item.id })}
                  className="text-left shrink-0 w-40 sm:w-44 rounded-lg border border-line bg-surface overflow-hidden hover:border-primary transition-colors cursor-pointer flex flex-col"
                >
                  <div className="w-full h-32 bg-surface-2">
                    <AuraImage
                      src={item.image}
                      alt={item.title}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="p-gutter-sm flex flex-col gap-0.5">
                    <span className="font-title text-title-sm text-ink truncate">{item.title}</span>
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <span className="font-label text-label-md text-primary tabular-nums">
                        {formatPrice(item.price)}
                      </span>
                      {item.compareAtPrice && item.compareAtPrice > item.price && (
                        <span className="text-body-sm text-ink-2 line-through tabular-nums">
                          {formatPrice(item.compareAtPrice)}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        <StorefrontFooter />
      </main>

      {/* 7. Sticky Action Bar with Quantity Stepper & Buy Now */}
      <div className="fixed bottom-16 inset-x-0 z-20 bg-surface border-t border-line">
        <div className="max-w-5xl mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-md">
            <div className="flex items-baseline gap-2">
              <span className="font-title text-title-lg text-ink tabular-nums">
                {formatPrice(activeProduct.price * safeQuantity)}
              </span>
              {hasDiscount && activeProduct.compareAtPrice && (
                <span className="text-body-md text-ink-2 line-through tabular-nums">
                  {formatPrice(activeProduct.compareAtPrice * safeQuantity)}
                </span>
              )}
            </div>

            {!outOfStock && (
              <div
                className="inline-flex items-center rounded-full border border-line bg-surface-2 p-0.5"
                role="group"
                aria-label="Quantity selector"
              >
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={safeQuantity <= 1}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-ink hover:bg-surface disabled:opacity-40 cursor-pointer"
                >
                  −
                </button>
                <span className="w-7 text-center font-label text-label-md text-ink tabular-nums">
                  {safeQuantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((q) => Math.min(maxPurchasableQty, q + 1))}
                  disabled={safeQuantity >= maxPurchasableQty}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-ink hover:bg-surface disabled:opacity-40 cursor-pointer"
                >
                  +
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-gutter-xs sm:gap-gutter-sm">
            <button
              type="button"
              aria-label={wishlisted ? 'Saved in Wishlist' : 'Save to Wishlist'}
              aria-pressed={wishlisted}
              onClick={() => toggleWishlist(activeProduct)}
              className={`w-10 h-10 sm:w-auto sm:h-auto sm:px-gutter-md sm:py-gutter-sm rounded-full inline-flex items-center justify-center gap-1.5 font-label text-label-md transition-colors duration-state-change cursor-pointer shrink-0 ${
                wishlisted
                  ? 'bg-primary text-on-primary'
                  : 'bg-primary-soft text-primary hover:bg-surface-2'
              }`}
            >
              <span
                className={`material-symbols-outlined text-[18px] ${wishlisted ? 'filled' : ''}`}
                aria-hidden="true"
              >
                favorite
              </span>
              <span className="hidden md:inline">{wishlisted ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              disabled={outOfStock}
              onClick={async () => {
                await addToCart(activeProduct, selectedSize, selectedColor, safeQuantity);
                navigateTo('cart');
              }}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-gutter-xs rounded-full bg-primary text-on-primary px-gutter-md sm:px-gutter-lg py-gutter-sm sm:py-gutter-md font-label text-label-md whitespace-nowrap hover:opacity-90 disabled:opacity-40 transition-colors duration-state-change cursor-pointer disabled:cursor-not-allowed"
            >
              <FancyCartIcon size={17} />
              <span>{outOfStock ? 'Coming Soon' : 'Add to Bag'}</span>
            </button>

            <button
              type="button"
              disabled={outOfStock}
              onClick={async () => {
                await addToCart(activeProduct, selectedSize, selectedColor, safeQuantity);
                navigateTo('checkout');
              }}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center rounded-full bg-inverse text-on-inverse px-gutter-md sm:px-gutter-lg py-gutter-sm sm:py-gutter-md font-label text-label-md whitespace-nowrap hover:opacity-90 disabled:opacity-40 transition-colors duration-state-change cursor-pointer disabled:cursor-not-allowed"
            >
              Buy Now
            </button>
          </div>
        </div>
      </div>

      {showProductSupport && (
        <SupportCenterModal
          initialCategory="Product Question"
          initialSubject={`Question about ${activeProduct.title}`}
          onClose={() => setShowProductSupport(false)}
        />
      )}
    </div>
  );
}
