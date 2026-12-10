import { useEffect } from 'react';
import { useAura } from '../context/AuraContext';

const BRAND_NAME = 'Aura Collections';
const DEFAULT_LOGO_PATH = '/assets/aistudio/Aura_Collections_Gold_Monogram_Logo_a081be99.png';

function upsertMeta(attrName: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attrName}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(url: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', url);
}

function upsertJsonLd(data: Record<string, unknown>) {
  let el = document.head.querySelector<HTMLScriptElement>('script#aura-seo-jsonld');
  if (!el) {
    el = document.createElement('script');
    el.id = 'aura-seo-jsonld';
    el.type = 'application/ld+json';
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

function toAbsoluteUrl(urlOrPath: string, origin: string): string {
  if (!urlOrPath) return `${origin}${DEFAULT_LOGO_PATH}`;
  if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath;
  try {
    return new URL(urlOrPath, origin).toString();
  } catch {
    return `${origin}${DEFAULT_LOGO_PATH}`;
  }
}

function fitDescription(text: string, max = 158): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= max) return cleaned;
  return `${cleaned.slice(0, max - 1).trimEnd()}…`;
}

export function SeoManager() {
  const {
    screen,
    activeProduct,
    shopCategory,
    shopCollectionId,
    searchQuery,
    collections,
    cartCount,
    currency,
  } = useAura();

  useEffect(() => {
    const origin = window.location.origin;
    const canonicalUrl = `${origin}${window.location.pathname}`;
    const defaultImage = toAbsoluteUrl(DEFAULT_LOGO_PATH, origin);

    let title = `${BRAND_NAME} — Curated Lifestyle & Apparel`;
    let description =
      'Shop curated mulberry silk apparel, handcrafted jewelry, leather goods, and home objects at Aura Collections with live order tracking.';
    let ogType: 'website' | 'product' = 'website';
    let ogImage = defaultImage;
    let robots = 'index, follow';
    let jsonLd: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Store',
      name: BRAND_NAME,
      url: origin,
      logo: defaultImage,
      description,
    };

    switch (screen) {
      case 'discover': {
        title = `${BRAND_NAME} — Curated Fashion, Jewelry & Home`;
        description =
          'Discover daily limited drops, seasonal lookbooks, mulberry silk apparel, and handcrafted jewelry at Aura Collections with fast tracked delivery.';
        break;
      }

      case 'shop': {
        const matchedCollection = shopCollectionId
          ? collections.find((c) => c.id === shopCollectionId)
          : undefined;
        const trimmedSearch = searchQuery.trim();

        if (matchedCollection) {
          title = `${matchedCollection.title} — ${BRAND_NAME}`;
          description = fitDescription(
            `Explore ${matchedCollection.title} at Aura Collections. ${matchedCollection.subtitle}. Shop limited capsule apparel, leather goods, and jewelry.`
          );
          if (matchedCollection.image) {
            ogImage = toAbsoluteUrl(matchedCollection.image, origin);
          }
        } else if (trimmedSearch) {
          title = `Search "${trimmedSearch}" — ${BRAND_NAME}`;
          description = fitDescription(
            `Browse Aura Collections search results for "${trimmedSearch}" across ready-to-wear, leather goods, cashmere, and handcrafted jewelry.`
          );
        } else if (shopCategory && shopCategory !== 'All Items') {
          title = `${shopCategory} — Shop ${BRAND_NAME}`;
          description = fitDescription(
            `Shop curated ${shopCategory} pieces from Aura Collections featuring sustainable craftsmanship, transparent pricing, and fast tracked delivery.`
          );
        } else {
          title = `Shop All Collections — ${BRAND_NAME}`;
          description =
            'Browse the complete Aura Collections catalog across Ready-to-Wear, Leather Goods, Footwear, Cashmere, and Jewelry with instant Paystack checkout.';
        }

        jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: title,
          description,
          url: canonicalUrl,
          isPartOf: {
            '@type': 'WebSite',
            name: BRAND_NAME,
            url: origin,
          },
        };
        break;
      }

      case 'product': {
        if (activeProduct) {
          title = `${activeProduct.title} — ${BRAND_NAME}`;
          description = fitDescription(
            `${activeProduct.title}: ${activeProduct.subtitle}. ${activeProduct.specs.material}. Shop now at Aura Collections.`
          );
          ogType = 'product';
          ogImage = toAbsoluteUrl(activeProduct.image, origin);

          jsonLd = {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: activeProduct.title,
            description,
            image: [ogImage],
            sku: activeProduct.id,
            category: activeProduct.category,
            brand: {
              '@type': 'Brand',
              name: BRAND_NAME,
            },
            offers: {
              '@type': 'Offer',
              priceCurrency: currency,
              price: activeProduct.price.toFixed(2),
              availability:
                activeProduct.stockCount > 0
                  ? 'https://schema.org/InStock'
                  : 'https://schema.org/OutOfStock',
              url: canonicalUrl,
            },
            ...(activeProduct.reviewsCount > 0
              ? {
                  aggregateRating: {
                    '@type': 'AggregateRating',
                    ratingValue: activeProduct.ratingAvg.toFixed(1),
                    reviewCount: activeProduct.reviewsCount,
                  },
                }
              : {}),
          };
        } else {
          title = `Product Details — ${BRAND_NAME}`;
          description =
            'View full garment specifications, materials, sizing options, and customer reviews on Aura Collections.';
        }
        break;
      }

      case 'cart': {
        title = `Shopping Bag${cartCount > 0 ? ` (${cartCount})` : ''} — ${BRAND_NAME}`;
        description =
          'Review selected items in your Aura Collections shopping bag, apply member promo codes, and continue to secure Paystack checkout.';
        robots = 'noindex, nofollow';
        break;
      }

      case 'checkout': {
        title = `Secure Checkout — ${BRAND_NAME}`;
        description =
          'Complete your Aura Collections purchase with encrypted Paystack checkout, saved shipping addresses, and priority courier options.';
        robots = 'noindex, nofollow';
        break;
      }

      case 'profile': {
        title = `My Account & Orders — ${BRAND_NAME}`;
        description =
          'Track live 4-stage order delivery progress, manage your saved wishlist, review loyalty points, and reach Aura concierge support.';
        robots = 'noindex, nofollow';
        break;
      }

      case 'settings': {
        title = `Account Preferences — ${BRAND_NAME}`;
        description =
          'Customize your Aura Collections display currency, notification preferences, privacy choices, and saved shipping destinations.';
        robots = 'noindex, nofollow';
        break;
      }

      case 'admin': {
        title = `Store Operations — ${BRAND_NAME}`;
        description =
          'Manage Aura Collections inventory, discount pricing, customer alerts, media library, orders, and support desk.';
        robots = 'noindex, nofollow';
        break;
      }
    }

    document.title = title;
    upsertCanonical(canonicalUrl);
    upsertMeta('name', 'description', description);
    upsertMeta('name', 'robots', robots);
    upsertMeta('property', 'og:site_name', BRAND_NAME);
    upsertMeta('property', 'og:type', ogType);
    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonicalUrl);
    upsertMeta('property', 'og:image', ogImage);
    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);
    upsertMeta('name', 'twitter:image', ogImage);
    upsertJsonLd(jsonLd);
  }, [
    activeProduct,
    cartCount,
    collections,
    currency,
    screen,
    searchQuery,
    shopCategory,
    shopCollectionId,
  ]);

  return null;
}
