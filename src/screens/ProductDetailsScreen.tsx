import { useEffect, useMemo, useRef, useState } from 'react';
import { AuraImage } from '../components/AuraImage';
import { FancyCartIcon } from '../components/FancyCartIcon';
import { TopAppBar } from '../components/TopAppBar';
import { useAura } from '../context/AuraContext';
import {
  createProductReview,
  deleteProductReview,
  fetchProductReviews,
} from '../lib/auraService';
import { ProductReview } from '../types/aura';

export function ProductDetailsScreen() {
  const {
    user,
    products,
    catalogLoading,
    activeProduct,
    navigateTo,
    addToCart,
    isProductWishlisted,
    toggleWishlist,
    formatPrice,
    showToast,
  } = useAura();

  const [selectedSize, setSelectedSize] = useState<string>(activeProduct?.defaultSize ?? 'One Size');
  const [selectedColor, setSelectedColor] = useState<string>(activeProduct?.defaultColor ?? '');
  const [activeSlide, setActiveSlide] = useState(0);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const carouselRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeProduct) return;
    setSelectedSize(activeProduct.defaultSize);
    setSelectedColor(activeProduct.defaultColor);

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

        {/* 3. Product Specifications Property List */}
        <section aria-labelledby="specs-heading" className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <h2 id="specs-heading" className="font-headline text-headline-md text-ink">
              Product Specifications
            </h2>
            {activeProduct.sizeOptions.length > 1 && (
              <div className="flex items-center gap-gutter-xs">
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
          </div>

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
      </main>

      {/* 6. Sticky Action Bar */}
      <div className="fixed bottom-16 inset-x-0 z-20 bg-surface border-t border-line">
        <div className="max-w-5xl mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-md flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
          <div className="flex items-center justify-between sm:block">
            <span className="text-body-sm text-ink-2 sm:hidden">Price</span>
            <div className="flex items-baseline gap-2">
              <span className="font-title text-title-lg text-ink tabular-nums">
                {formatPrice(activeProduct.price)}
              </span>
              {hasDiscount && activeProduct.compareAtPrice && (
                <span className="text-body-md text-ink-2 line-through tabular-nums">
                  {formatPrice(activeProduct.compareAtPrice)}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => toggleWishlist(activeProduct)}
              className="inline-flex items-center justify-center rounded-full bg-primary-soft text-primary px-gutter-md sm:px-gutter-lg py-gutter-sm sm:py-gutter-md font-label text-label-md whitespace-nowrap hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
            >
              {wishlisted ? 'Saved in Wishlist' : 'Save to Wishlist'}
            </button>
            <button
              type="button"
              disabled={outOfStock}
              onClick={async () => {
                await addToCart(activeProduct, selectedSize, selectedColor);
                navigateTo('cart');
              }}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-gutter-xs sm:gap-gutter-sm rounded-full bg-primary text-on-primary px-gutter-md sm:px-gutter-xl py-gutter-sm sm:py-gutter-md font-label text-label-md whitespace-nowrap hover:opacity-90 disabled:opacity-40 transition-colors duration-state-change cursor-pointer disabled:cursor-not-allowed"
            >
              <FancyCartIcon size={18} />
              <span className="tabular-nums">
                {outOfStock
                  ? 'Out of Stock · Coming Soon'
                  : `Add to Bag · ${formatPrice(activeProduct.price, { decimals: 0 })}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
