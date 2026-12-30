import { useMemo, useRef, useState } from 'react';
import { AuraImage } from '../components/AuraImage';
import { StorefrontFooter } from '../components/StorefrontFooter';
import { TopAppBar } from '../components/TopAppBar';
import { useAura } from '../context/AuraContext';
import { Product } from '../types/aura';

const CATEGORY_CHIPS = [
  'All Items',
  'Ready-to-Wear',
  'Leather Goods',
  'Footwear',
  'Cashmere',
  'Jewelry',
] as const;

type SortMode = 'Curated' | 'Price: Low to High' | 'Price: High to Low' | 'Top Rated';

export function ShopScreen() {
  const {
    user,
    isAdmin,
    products,
    collections,
    catalogLoading,
    seedCatalogAsAdmin,
    loadMoreProducts,
    hasMoreProducts,
    navigateTo,
    searchQuery,
    setSearchQuery,
    shopCategory,
    setShopCategory,
    shopCollectionId,
    setShopCollectionId,
    addToCart,
    isProductWishlisted,
    toggleWishlist,
    formatPrice,
    showToast,
  } = useAura();

  const [localFilter, setLocalFilter] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('Curated');
  const [showAttributeFilters, setShowAttributeFilters] = useState(false);
  const [selectedSize, setSelectedSize] = useState<string>('All');
  const [onSaleOnly, setOnSaleOnly] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const [savedPresetLabel, setSavedPresetLabel] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const carouselRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLElement>(null);

  const shopCollections = useMemo(() => {
    const tagged = collections.filter((c) => c.variant === 'shop');
    return tagged.length > 0 ? tagged : collections;
  }, [collections]);

  const activeCollectionTitle = useMemo(() => {
    if (!shopCollectionId) return null;
    return collections.find((c) => c.id === shopCollectionId)?.title ?? null;
  }, [collections, shopCollectionId]);

  const saleCount = useMemo(
    () => products.filter((p) => p.compareAtPrice && p.compareAtPrice > p.price).length,
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = (localFilter || searchQuery).trim().toLowerCase();

    let base = products.filter((p) => {
      if (shopCollectionId) {
        return p.collectionIds.includes(shopCollectionId);
      }
      if (shopCategory === 'All Items' && !q && !onSaleOnly) {
        return p.inShopGrid;
      }
      return true;
    });

    if (shopCategory !== 'All Items') {
      base = base.filter((p) => p.category === shopCategory);
    }

    if (onSaleOnly) {
      base = base.filter((p) => Boolean(p.compareAtPrice && p.compareAtPrice > p.price));
    }

    if (selectedSize !== 'All') {
      base = base.filter((p) => p.sizeOptions.includes(selectedSize));
    }

    if (q) {
      base = base.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.subtitle.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      );
    }

    const sorted = [...base];
    if (sortMode === 'Price: Low to High') {
      sorted.sort((a, b) => a.price - b.price);
    } else if (sortMode === 'Price: High to Low') {
      sorted.sort((a, b) => b.price - a.price);
    } else if (sortMode === 'Top Rated') {
      sorted.sort((a, b) => b.ratingAvg - a.ratingAvg);
    }
    return sorted;
  }, [
    localFilter,
    onSaleOnly,
    products,
    searchQuery,
    selectedSize,
    shopCategory,
    shopCollectionId,
    sortMode,
  ]);

  const handleQuickAdd = async (product: Product) => {
    if (product.stockCount <= 0) {
      showToast(`${product.title} is currently out of stock`);
      return;
    }
    await addToCart(product);
    setRecentlyAddedId(product.id);
    window.setTimeout(() => {
      setRecentlyAddedId((cur) => (cur === product.id ? null : cur));
    }, 1200);
  };

  const toggleCompareItem = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 3) {
        showToast('Select up to 3 pieces to compare');
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || shopCollections.length === 0) return;
    const cardWidth = el.firstElementChild?.getBoundingClientRect().width ?? 300;
    const idx = Math.round(el.scrollLeft / (cardWidth + 16));
    setActiveSlide(Math.max(0, Math.min(shopCollections.length - 1, idx)));
  };

  const scrollToSlide = (idx: number) => {
    const el = carouselRef.current;
    if (!el) return;
    const child = el.children[idx] as HTMLElement | undefined;
    if (child) {
      el.scrollTo({ left: child.offsetLeft - el.offsetLeft, behavior: 'smooth' });
      setActiveSlide(idx);
    }
  };

  const cycleSort = () => {
    const order: SortMode[] = [
      'Curated',
      'Price: Low to High',
      'Price: High to Low',
      'Top Rated',
    ];
    const next = order[(order.indexOf(sortMode) + 1) % order.length];
    setSortMode(next);
  };

  const handleSaveFilter = () => {
    const parts = [
      shopCategory !== 'All Items' ? shopCategory : null,
      onSaleOnly ? 'On Sale' : null,
      activeCollectionTitle,
      localFilter.trim() ? `"${localFilter.trim()}"` : null,
      sortMode !== 'Curated' ? sortMode : null,
    ].filter(Boolean);
    const label = parts.length > 0 ? parts.join(' · ') : 'All Curated Pieces';
    setSavedPresetLabel(label);
    showToast(`Saved filter: ${label}`);
  };

  const compareProducts = useMemo(
    () => products.filter((p) => compareIds.includes(p.id)),
    [compareIds, products]
  );

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopAppBar searchPlaceholder="Search Aura collection" />

      <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl pb-28 flex flex-col gap-section">
        {/* 1. Curated Collections Carousel */}
        {(catalogLoading || shopCollections.length > 0) && (
          <section aria-labelledby="shop-collections-heading" className="flex flex-col gap-gutter-md">
            <div className="flex items-baseline justify-between gap-gutter-md">
              <h1 id="shop-collections-heading" className="font-headline text-headline-lg text-ink">
                Curated Collections
              </h1>
              <button
                type="button"
                onClick={() => {
                  setShopCollectionId(null);
                  setShopCategory('All Items');
                  gridRef.current?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="font-label text-label-lg text-primary hover:underline cursor-pointer"
              >
                View All
              </button>
            </div>

            {catalogLoading ? (
              <div className="flex gap-gutter-lg overflow-hidden">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="shrink-0 w-[82%] sm:w-[300px] h-56 rounded-lg bg-surface-2 border border-line animate-pulse"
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
                  {shopCollections.map((col) => {
                    const isSelected = shopCollectionId === col.id;
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => {
                          setShopCollectionId(isSelected ? null : col.id);
                          gridRef.current?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className={`text-left snap-start shrink-0 w-[82%] sm:w-[300px] rounded-lg bg-surface overflow-hidden flex flex-col transition-colors duration-state-change cursor-pointer ${
                          isSelected
                            ? 'border-2 border-primary'
                            : 'border border-line hover:border-primary'
                        }`}
                      >
                        <div className="relative w-full h-44 bg-surface-2">
                          <AuraImage src={col.image} alt={col.title} className="w-full h-full object-cover" />
                          {col.badge && (
                            <span
                              className={`absolute top-gutter-md left-gutter-md rounded-full px-gutter-md py-gutter-xs font-label text-label-sm ${
                                col.badgeVariant === 'primary'
                                  ? 'bg-primary text-on-primary'
                                  : 'bg-surface text-ink border border-line'
                              }`}
                            >
                              {col.badge}
                            </span>
                          )}
                        </div>
                        <div className="p-gutter-lg flex items-center justify-between gap-gutter-md w-full">
                          <h3 className="font-title text-title-md text-ink">{col.title}</h3>
                          <span className="text-body-sm text-ink-2 tabular-nums">{col.subtitle}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-center gap-gutter-sm">
                  {shopCollections.map((col, idx) => (
                    <button
                      key={col.id}
                      type="button"
                      aria-label={`View collection ${idx + 1}: ${col.title}`}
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

        {/* 2. Scrolling Filter Chips */}
        <section
          aria-label="Category filters"
          className="flex items-center gap-gutter-sm overflow-x-auto pb-gutter-xs -mx-gutter-lg px-gutter-lg sm:mx-0 sm:px-0 no-scrollbar"
        >
          {CATEGORY_CHIPS.map((cat) => {
            const active = shopCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setShopCategory(cat);
                  if (cat !== 'All Items') setShopCollectionId(null);
                }}
                className={`shrink-0 rounded-full px-gutter-lg py-gutter-sm font-label text-label-md transition-colors duration-state-change whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-2 text-ink border border-line hover:bg-primary-soft hover:text-primary'
                }`}
              >
                {cat}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={onSaleOnly}
            onClick={() => setOnSaleOnly((v) => !v)}
            className={`shrink-0 inline-flex items-center gap-1 rounded-full px-gutter-lg py-gutter-sm font-label text-label-md transition-colors duration-state-change whitespace-nowrap cursor-pointer ${
              onSaleOnly
                ? 'bg-primary text-on-primary'
                : 'bg-primary-soft text-primary border border-primary/25 hover:bg-primary hover:text-on-primary'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              local_offer
            </span>
            <span>On Sale{saleCount > 0 ? ` (${saleCount})` : ''}</span>
          </button>
        </section>

        {/* 3. List Toolbar */}
        <section aria-label="Collection controls" className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => setShowAttributeFilters((v) => !v)}
                className={`inline-flex items-center gap-gutter-xs rounded-full border px-gutter-md py-gutter-sm transition-colors duration-state-change cursor-pointer ${
                  showAttributeFilters || selectedSize !== 'All'
                    ? 'bg-primary-soft text-primary border-primary/40'
                    : 'bg-surface text-ink border-line hover:bg-surface-2'
                }`}
              >
                <span className="font-label text-label-md">
                  {selectedSize !== 'All'
                    ? `Category · Size ${selectedSize}`
                    : 'Category · Size · Color'}
                </span>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  expand_more
                </span>
              </button>

              <button
                type="button"
                onClick={cycleSort}
                className="inline-flex items-center gap-gutter-xs rounded-full bg-surface text-ink border border-line px-gutter-md py-gutter-sm hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
              >
                <span className="font-label text-label-md">{sortMode}</span>
                <span className="material-symbols-outlined text-[18px] text-ink-2" aria-hidden="true">
                  expand_more
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (compareMode && compareIds.length >= 2) {
                    setShowCompareModal(true);
                  } else {
                    setCompareMode((v) => !v);
                  }
                }}
                className={`inline-flex items-center gap-gutter-xs rounded-full border px-gutter-md py-gutter-sm transition-colors duration-state-change cursor-pointer ${
                  compareMode
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-2 text-ink border-line hover:bg-primary-soft hover:text-primary'
                }`}
              >
                <span className="font-label text-label-md">
                  {compareMode
                    ? compareIds.length >= 2
                      ? `Compare (${compareIds.length})`
                      : `Select (${compareIds.length}/3)`
                    : 'Compare'}
                </span>
              </button>

              {activeCollectionTitle && (
                <button
                  type="button"
                  onClick={() => setShopCollectionId(null)}
                  className="inline-flex items-center gap-gutter-xs rounded-full bg-primary-soft text-primary px-gutter-md py-gutter-sm font-label text-label-md cursor-pointer"
                >
                  <span>{activeCollectionTitle}</span>
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    close
                  </span>
                </button>
              )}
            </div>

            <span className="text-body-sm text-ink-2 tabular-nums">
              {filteredProducts.length} {filteredProducts.length === 1 ? 'piece' : 'pieces'}
            </span>
          </div>

          {showAttributeFilters && (
            <div className="rounded-lg border border-line bg-surface-2 p-gutter-md flex flex-wrap items-center gap-gutter-sm">
              <span className="font-label text-label-md text-ink-2 mr-gutter-xs">Size:</span>
              {['All', 'S', 'M', 'L', '38', 'One Size'].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setSelectedSize(sz)}
                  className={`rounded-full px-gutter-md py-gutter-xs font-label text-label-md transition-colors cursor-pointer ${
                    selectedSize === sz
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface text-ink border border-line hover:border-primary'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-gutter-sm">
            <label className="relative flex items-center flex-1">
              <span className="sr-only">Filter collection</span>
              <span
                aria-hidden="true"
                className="material-symbols-outlined text-[18px] text-ink-2 absolute left-gutter-md pointer-events-none"
              >
                tune
              </span>
              <input
                type="search"
                value={localFilter}
                onChange={(e) => setLocalFilter(e.target.value)}
                placeholder="Filter collection"
                className="w-full rounded-full bg-surface-2 border border-transparent pl-10 pr-gutter-lg py-gutter-sm text-body-md text-ink placeholder:text-ink-2 focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary"
              />
            </label>
            <button
              type="button"
              onClick={handleSaveFilter}
              className="shrink-0 rounded-full bg-primary-soft text-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:bg-primary hover:text-on-primary transition-colors duration-state-change cursor-pointer whitespace-nowrap"
            >
              Save Filter
            </button>
          </div>

          {savedPresetLabel && (
            <div className="flex items-center justify-between text-body-sm text-ink-2 px-gutter-xs">
              <span>Saved view: {savedPresetLabel}</span>
              <button
                type="button"
                onClick={() => {
                  setShopCategory('All Items');
                  setShopCollectionId(null);
                  setOnSaleOnly(false);
                  setLocalFilter('');
                  setSearchQuery('');
                  setSelectedSize('All');
                  setSortMode('Curated');
                  setSavedPresetLabel(null);
                }}
                className="text-primary font-label text-label-md hover:underline cursor-pointer"
              >
                Reset all
              </button>
            </div>
          )}
        </section>

        {/* 4. Product Card Grid */}
        <section
          ref={gridRef}
          id="catalog-grid"
          aria-label="Product catalog"
          className="grid grid-cols-2 md:grid-cols-4 gap-gutter-md sm:gap-gutter-lg items-stretch"
        >
          {catalogLoading ? (
            [0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-72 rounded-lg border border-line bg-surface-2 animate-pulse"
              />
            ))
          ) : products.length === 0 ? (
            <div className="col-span-2 md:col-span-4 rounded-lg border border-line bg-surface-2 p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
              <p className="font-title text-title-md text-ink">Storefront inventory is empty</p>
              <p className="text-body-sm text-ink-2 max-w-md">
                {isAdmin
                  ? 'Initialize the starter catalog to publish products and collections to Firestore.'
                  : 'Products are currently being added by the store administrator.'}
              </p>
              {isAdmin ? (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={async () => {
                    setSeeding(true);
                    try {
                      await seedCatalogAsAdmin();
                    } finally {
                      setSeeding(false);
                    }
                  }}
                  className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md cursor-pointer"
                >
                  {seeding ? 'Initializing...' : 'Initialize Starter Catalog'}
                </button>
              ) : !user ? (
                <button
                  type="button"
                  onClick={() => navigateTo('profile')}
                  className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md cursor-pointer"
                >
                  Sign in to Aura
                </button>
              ) : null}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="col-span-2 md:col-span-4 rounded-lg border border-line bg-surface-2 p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
              <p className="font-title text-title-md text-ink">No products match these filters</p>
              <button
                type="button"
                onClick={() => {
                  setShopCategory('All Items');
                  setShopCollectionId(null);
                  setOnSaleOnly(false);
                  setLocalFilter('');
                  setSearchQuery('');
                  setSelectedSize('All');
                }}
                className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          ) : (
            filteredProducts.map((product) => {
              const isAdded = recentlyAddedId === product.id;
              const isCompared = compareIds.includes(product.id);
              const wishlisted = isProductWishlisted(product.id);
              const outOfStock = product.stockCount <= 0;
              const hasDiscount = Boolean(
                product.compareAtPrice && product.compareAtPrice > product.price
              );
              const discountPct = hasDiscount
                ? Math.round(
                    ((product.compareAtPrice! - product.price) / product.compareAtPrice!) * 100
                  )
                : 0;
              return (
                <article
                  key={product.id}
                  className={`rounded-lg bg-surface overflow-hidden flex flex-col justify-between h-full transition-colors duration-state-change ${
                    isCompared ? 'border-2 border-primary' : 'border border-line'
                  }`}
                >
                  <div className="relative w-full aspect-square bg-surface-2">
                    <button
                      type="button"
                      onClick={() =>
                        compareMode
                          ? toggleCompareItem(product.id)
                          : navigateTo('product', { productId: product.id })
                      }
                      aria-label={compareMode ? `Select ${product.title} to compare` : `View ${product.title}`}
                      className="block w-full h-full text-left cursor-pointer"
                    >
                      <AuraImage
                        src={product.image}
                        alt={product.title}
                        className="w-full h-full object-contain"
                      />
                    </button>
                    {(outOfStock || product.badge) && (
                      <span
                        className={`pointer-events-none absolute top-gutter-sm left-gutter-sm rounded-full px-gutter-sm py-0.5 font-label text-label-sm ${
                          outOfStock
                            ? 'bg-inverse text-on-inverse'
                            : product.badgeVariant === 'primary'
                              ? 'bg-primary text-on-primary'
                              : 'bg-surface text-ink border border-line'
                        }`}
                      >
                        {outOfStock ? 'Out of Stock' : product.badge}
                      </span>
                    )}
                    {hasDiscount && !outOfStock && discountPct > 0 && !compareMode && (
                      <span className="pointer-events-none absolute bottom-gutter-sm left-gutter-sm rounded-full bg-primary text-on-primary px-gutter-sm py-0.5 font-label text-label-sm tabular-nums">
                        -{discountPct}%
                      </span>
                    )}
                    {!compareMode ? (
                      <button
                        type="button"
                        aria-label={wishlisted ? `Remove ${product.title} from wishlist` : `Save ${product.title} to wishlist`}
                        aria-pressed={wishlisted}
                        onClick={() => toggleWishlist(product)}
                        className={`absolute top-gutter-sm right-gutter-sm w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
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
                    ) : (
                      <span
                        className={`pointer-events-none absolute top-gutter-sm right-gutter-sm w-6 h-6 rounded-full flex items-center justify-center border ${
                          isCompared
                            ? 'bg-primary text-on-primary border-primary'
                            : 'bg-surface text-ink border-line'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          {isCompared ? 'check' : 'add'}
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="p-gutter-md flex flex-col gap-gutter-sm flex-1 justify-between">
                    <button
                      type="button"
                      onClick={() => navigateTo('product', { productId: product.id })}
                      className="flex flex-col gap-gutter-xs text-left cursor-pointer"
                    >
                      <h3 className="font-title text-title-md text-ink hover:text-primary transition-colors">
                        {product.title}
                      </h3>
                      <p className={`text-body-sm ${outOfStock ? 'text-danger font-label' : 'text-ink-2'}`}>
                        {outOfStock ? 'Out of stock · Coming soon' : product.subtitle}
                      </p>
                    </button>

                    <footer className="flex items-center justify-between gap-gutter-xs pt-gutter-xs">
                      <div className="flex flex-col">
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span className="font-label text-label-lg text-ink tabular-nums">
                            {formatPrice(product.price)}
                          </span>
                          {hasDiscount && product.compareAtPrice && (
                            <span className="text-body-sm text-ink-2 line-through tabular-nums">
                              {formatPrice(product.compareAtPrice)}
                            </span>
                          )}
                        </div>
                        <span className="text-body-sm text-ink-2 tabular-nums">
                          {outOfStock ? 'Restocking soon' : `${product.ratingAvg.toFixed(1)} ★`}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => handleQuickAdd(product)}
                        className={`rounded-full px-gutter-md py-gutter-xs font-label text-label-md transition-colors duration-state-change whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                          isAdded
                            ? 'bg-primary text-on-primary'
                            : 'bg-primary-soft text-primary hover:bg-primary hover:text-on-primary'
                        }`}
                      >
                        {outOfStock ? 'Coming Soon' : isAdded ? 'Added' : 'Quick Add'}
                      </button>
                    </footer>
                  </div>
                </article>
              );
            })
          )}
        </section>

                {hasMoreProducts && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={loadMoreProducts}
              className="rounded-full border border-line bg-surface px-gutter-xl py-gutter-sm font-label text-label-md text-ink hover:border-primary cursor-pointer"
            >
              Load more pieces
            </button>
          </div>
        )}

        <StorefrontFooter />
      </main>

      {/* Compare Modal */}
      {showCompareModal && compareProducts.length >= 2 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="compare-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-gutter-lg"
          onClick={() => setShowCompareModal(false)}
        >
          <div
            className="w-full max-w-3xl rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-lg max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 id="compare-modal-title" className="font-headline text-headline-md text-ink">
                Compare Pieces
              </h3>
              <button
                type="button"
                aria-label="Close comparison"
                onClick={() => setShowCompareModal(false)}
                className="w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
              {compareProducts.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-line bg-surface p-gutter-md flex flex-col gap-gutter-sm"
                >
                  <AuraImage
                    src={item.image}
                    alt={item.title}
                    className="w-full h-44 rounded-md object-contain bg-surface-2"
                  />
                  <h4 className="font-title text-title-md text-ink">{item.title}</h4>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="font-label text-label-lg text-primary tabular-nums">
                      {formatPrice(item.price)}
                    </span>
                    {item.compareAtPrice && item.compareAtPrice > item.price && (
                      <span className="text-body-sm text-ink-2 line-through tabular-nums">
                        {formatPrice(item.compareAtPrice)}
                      </span>
                    )}
                  </div>
                  <dl className="flex flex-col gap-1 text-body-sm border-t border-line pt-gutter-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-2">Material</dt>
                      <dd className="text-ink text-right">{item.specs.material}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-2">Origin</dt>
                      <dd className="text-ink text-right">{item.specs.origin}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-2">Rating</dt>
                      <dd className="text-ink tabular-nums">{item.ratingAvg.toFixed(1)} ★</dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    disabled={item.stockCount <= 0}
                    onClick={() => {
                      addToCart(item);
                      setShowCompareModal(false);
                    }}
                    className="mt-auto rounded-full bg-primary text-on-primary px-gutter-md py-gutter-xs font-label text-label-md hover:opacity-90 disabled:opacity-40 cursor-pointer"
                  >
                    {item.stockCount <= 0 ? 'Out of Stock · Coming Soon' : 'Add to Bag'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
