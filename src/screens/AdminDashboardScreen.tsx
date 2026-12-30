import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuraImage } from '../components/AuraImage';
import { TopAppBar } from '../components/TopAppBar';
import { useAura } from '../context/AuraContext';
import {
  adminDeleteProduct,
  adminFetchAllOrders,
  adminFetchAllPromoCodes,
  adminFetchAllSupportTickets,
  adminFetchAllUsers,
  adminSavePromoCode,
  adminUpdateOrderFulfillment,
  adminUpsertProduct,
  createUserNotification,
  fetchSupportMessages,
  formatOrderChargedAmount,
  sendSupportMessage,
  slugifyId,
  updateSupportTicketStatus,
} from '../lib/auraService';
import { IMG_SILK_SLIP } from '../data/catalog';
import {
  deleteCatalogImage,
  listCatalogImages,
  UploadBackdropTone,
  uploadCatalogImage,
  UploadFramingMode,
} from '../lib/storageService';
import {
  NotificationTargetScreen,
  Order,
  OrderStatus,
  Product,
  ProductCategory,
  PromoCode,
  StorageMediaAsset,
  SupportMessage,
  SupportTicket,
  SupportTicketStatus,
  UserNotification,
  UserProfileDoc,
} from '../types/aura';

type AdminTab = 'overview' | 'catalog' | 'storage' | 'orders' | 'customers' | 'support' | 'promos';

const CATEGORIES: ProductCategory[] = [
  'Ready-to-Wear',
  'Leather Goods',
  'Footwear',
  'Cashmere',
  'Jewelry',
  'Home Decor',
  'Fragrance',
];

const DEFAULT_FALLBACK_IMAGE = IMG_SILK_SLIP;

function parseList(text: string, fallback: string[]): string[] {
  const items = text.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10);
  return items.length > 0 ? items : fallback;
}

export function AdminDashboardScreen() {
  const {
    user,
    isAdmin,
    products,
    currency,
    refreshCatalog,
    seedCatalogAsAdmin,
    navigateTo,
    formatPrice,
    showToast,
  } = useAura();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [busy, setBusy] = useState(false);

  // Store datasets
  const [allOrders, setAllOrders] = useState<Order[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfileDoc[]>([]);
  const [allTickets, setAllTickets] = useState<SupportTicket[]>([]);
  const [allPromos, setAllPromos] = useState<PromoCode[]>([]);
  const [storageAssets, setStorageAssets] = useState<StorageMediaAsset[]>([]);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [framingMode, setFramingMode] = useState<UploadFramingMode>('fit-square');
  const [backdropTone, setBackdropTone] = useState<UploadBackdropTone>('studio');
  const [isDraggingMedia, setIsDraggingMedia] = useState(false);

  // Catalog form state
  const [editingId, setEditingId] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState<ProductCategory>('Ready-to-Wear');
  const [price, setPrice] = useState('240');
  const [compareAtPrice, setCompareAtPrice] = useState('');
  const [stockCount, setStockCount] = useState('12');
  const [badge, setBadge] = useState('New');
  const [image, setImage] = useState(DEFAULT_FALLBACK_IMAGE);
  const [material, setMaterial] = useState('100% Organic Silk');
  const [origin, setOrigin] = useState('Made in Italy');
  const [sizeOptionsText, setSizeOptionsText] = useState('S, M, L');
  const [colorOptionsText, setColorOptionsText] = useState('Obsidian, Ivory');
  const [collectionIdsText, setCollectionIdsText] = useState('');
  const [description, setDescription] = useState('');
  const [inDiscoverDrops, setInDiscoverDrops] = useState(false);
  const [inTrendingToday, setInTrendingToday] = useState(true);
  const [inShopGrid, setInShopGrid] = useState(true);
  const [inCompleteLook, setInCompleteLook] = useState(false);
  const [showMediaPicker, setShowMediaPicker] = useState(false);

  // Orders filter & inline tracking
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});

  // Support thread
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [ticketMessages, setTicketMessages] = useState<SupportMessage[]>([]);
  const [adminReply, setAdminReply] = useState('');

  // Customer alert composer
  const [alertTargetUid, setAlertTargetUid] = useState<string>('all');
  const [alertKind, setAlertKind] = useState<UserNotification['kind']>('promo');
  const [alertTargetScreen, setAlertTargetScreen] = useState<NotificationTargetScreen>('shop');
  const [alertTargetProductId, setAlertTargetProductId] = useState<string>('');
  const [alertTargetCategory, setAlertTargetCategory] = useState<string>('All Items');
  const [alertTitle, setAlertTitle] = useState('');
  const [alertBody, setAlertBody] = useState('');

  // Promo form
  const [promoCode, setPromoCode] = useState('');
  const [promoType, setPromoType] = useState<'percent' | 'fixed'>('percent');
  const [promoValue, setPromoValue] = useState('15');
  const [promoDesc, setPromoDesc] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadStorageAssets = useCallback(async () => {
    setStorageError(null);
    try {
      const items = await listCatalogImages();
      setStorageAssets(items);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to load Media Library assets.';
      setStorageError(msg);
    }
  }, []);

  const loadDashboardData = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true);
    try {
      const [ordersData, usersData, ticketsData, promosData] = await Promise.all([
        adminFetchAllOrders(),
        adminFetchAllUsers(),
        adminFetchAllSupportTickets(),
        adminFetchAllPromoCodes(),
      ]);
      setAllOrders(ordersData);
      setAllUsers(usersData);
      setAllTickets(ticketsData);
      setAllPromos(promosData);
      setTrackingDrafts((prev) => {
        const next = { ...prev };
        for (const o of ordersData) {
          if (next[o.id] === undefined) next[o.id] = o.trackingNumber;
        }
        return next;
      });
    } finally {
      setBusy(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      loadDashboardData();
      loadStorageAssets();
    }
  }, [isAdmin, loadDashboardData, loadStorageAssets]);

  const grossRevenueUsd = useMemo(
    () => allOrders.reduce((s, o) => s + (o.status !== 'cancelled' ? o.total : 0), 0),
    [allOrders]
  );

  const openTicketsCount = useMemo(
    () => allTickets.filter((t) => t.status !== 'resolved').length,
    [allTickets]
  );

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stockCount <= 3),
    [products]
  );

  const filteredOrders = useMemo(() => {
    if (orderStatusFilter === 'all') return allOrders;
    return allOrders.filter((o) => o.status === orderStatusFilter);
  }, [allOrders, orderStatusFilter]);

  const handleUploadFile = async (file: File | undefined | null) => {
    if (!file) return;
    setStorageError(null);
    setUploadProgress(0);
    try {
      const asset = await uploadCatalogImage(file, {
        framing: framingMode,
        backdrop: backdropTone,
        onProgress: (pct) => setUploadProgress(pct),
      });
      setStorageAssets((prev) => [asset, ...prev]);
      setImage(asset.url);
      const dims = asset.width && asset.height ? ` (${asset.width}×${asset.height})` : '';
      showToast(`Uploaded ${file.name}${dims} — attached to Catalog`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Media upload failed.';
      setStorageError(msg);
      showToast(msg);
    } finally {
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteAsset = async (asset: StorageMediaAsset) => {
    setBusy(true);
    try {
      await deleteCatalogImage(asset.fullPath);
      setStorageAssets((prev) => prev.filter((a) => a.fullPath !== asset.fullPath));
      showToast(`Deleted ${asset.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not delete image';
      showToast(msg);
    } finally {
      setBusy(false);
    }
  };

  const startEditProduct = (p: Product) => {
    setEditingId(p.id);
    setTitle(p.title);
    setSubtitle(p.subtitle);
    setCategory(p.category);
    setPrice(String(p.price));
    setCompareAtPrice(p.compareAtPrice && p.compareAtPrice > p.price ? String(p.compareAtPrice) : '');
    setStockCount(String(p.stockCount));
    setBadge(p.badge || '');
    setImage(p.image);
    setMaterial(p.specs.material);
    setOrigin(p.specs.origin);
    setSizeOptionsText(p.sizeOptions.join(', '));
    setColorOptionsText(p.colorOptions.join(', '));
    setCollectionIdsText(p.collectionIds.join(', '));
    setDescription(p.craftsmanshipSummary);
    setInDiscoverDrops(p.inDiscoverDrops);
    setInTrendingToday(p.inTrendingToday);
    setInShopGrid(p.inShopGrid);
    setInCompleteLook(p.inCompleteLook);
    setTab('catalog');
  };

  const resetProductForm = () => {
    setEditingId('');
    setTitle('');
    setSubtitle('');
    setPrice('240');
    setCompareAtPrice('');
    setStockCount('12');
    setBadge('New');
    setMaterial('100% Organic Silk');
    setOrigin('Made in Italy');
    setSizeOptionsText('S, M, L');
    setColorOptionsText('Obsidian, Ivory');
    setCollectionIdsText('');
    setDescription('');
    setInDiscoverDrops(false);
    setInTrendingToday(true);
    setInShopGrid(true);
    setInCompleteLook(false);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !image.trim()) return;
    const parsedPrice = Math.max(1, Number(price) || 100);
    const trimmedCompare = compareAtPrice.trim();
    const parsedCompare = trimmedCompare ? Number(trimmedCompare) : undefined;
    if (
      parsedCompare !== undefined &&
      (!Number.isFinite(parsedCompare) || parsedCompare <= parsedPrice)
    ) {
      showToast('Former price before discount must be greater than selling price');
      return;
    }

    setBusy(true);
    try {
      const existing = products.find((p) => p.id === editingId);
      const id = editingId || slugifyId(title);
      await adminUpsertProduct({
        id,
        title: title.trim(),
        subtitle: subtitle.trim() || `${category} · In Stock`,
        category,
        price: parsedPrice,
        compareAtPrice: parsedCompare,
        stockCount: Math.max(0, Math.round(Number(stockCount) || 0)),
        ratingAvg: existing?.ratingAvg ?? 5.0,
        reviewsCount: existing?.reviewsCount ?? 0,
        wishlistCount: existing?.wishlistCount ?? 0,
        badge: badge.trim() || undefined,
        badgeVariant: badge.trim() === 'New' || badge.trim() === 'New Drop' ? 'primary' : 'surface',
        image: image.trim(),
        sizeOptions: parseList(sizeOptionsText, ['S', 'M', 'L']),
        colorOptions: parseList(colorOptionsText, ['Obsidian', 'Ivory']),
        defaultSize: parseList(sizeOptionsText, ['M'])[0],
        defaultColor: parseList(colorOptionsText, ['Obsidian'])[0],
        shippingNote: `${category} · In Stock`,
        discoverTags: existing?.discoverTags ?? ['Curated'],
        collectionIds: parseList(collectionIdsText, []),
        inDiscoverDrops,
        inTrendingToday,
        inShopGrid,
        inCompleteLook,
        specs: {
          material: material.trim() || 'Fine natural fibers',
          colorway: existing?.specs.colorway ?? 'Obsidian',
          fit: existing?.specs.fit ?? 'Tailored silhouette',
          care: existing?.specs.care ?? 'Dry clean recommended',
          origin: origin.trim() || 'Crafted in Italy',
        },
        craftsmanshipSummary:
          description.trim() ||
          'Crafted in small batches using certified natural materials and precision finishing.',
        craftsmanshipHighlights: existing?.craftsmanshipHighlights ?? [
          'Ethically sourced materials',
          'Small-batch quality inspection',
        ],
      });
      await refreshCatalog();
      resetProductForm();
      showToast('Product saved to Firestore catalog');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    const product = products.find((p) => p.id === id);
    if (!window.confirm(`Delete "${product?.title ?? id}" from the catalog? This cannot be undone.`)) {
      return;
    }
    setBusy(true);
    try {
      await adminDeleteProduct(id);
      await refreshCatalog();
      showToast('Product removed from catalog');
    } finally {
      setBusy(false);
    }
  };

  const handleOrderUpdate = async (order: Order, nextStatus: OrderStatus) => {
    setBusy(true);
    try {
      const tracking =
        (trackingDrafts[order.id] ?? order.trackingNumber).trim() ||
        `AURA-${order.id.replace('ORD-', '')}`;
      await adminUpdateOrderFulfillment(order, nextStatus, tracking);
      const updated = await adminFetchAllOrders();
      setAllOrders(updated);
      showToast(`Order ${order.id} updated (${nextStatus})`);
    } finally {
      setBusy(false);
    }
  };

  const handleSendCustomerAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alertTitle.trim() || !alertBody.trim()) return;
    setBusy(true);
    try {
      const targets =
        alertTargetUid === 'all'
          ? allUsers
          : allUsers.filter((u) => u.uid === alertTargetUid);
      const chosenProductId =
        alertTargetScreen === 'product'
          ? alertTargetProductId || products[0]?.id || undefined
          : undefined;
      const chosenCategory =
        alertTargetScreen === 'shop' && alertTargetCategory !== 'All Items'
          ? alertTargetCategory
          : undefined;

      for (const target of targets) {
        await createUserNotification(target.uid, {
          title: alertTitle.trim(),
          body: alertBody.trim(),
          kind: alertKind,
          targetScreen: alertTargetScreen,
          targetProductId: chosenProductId,
          targetCategory: chosenCategory,
        });
      }
      setAlertTitle('');
      setAlertBody('');
      showToast(`Sent alert to ${targets.length} ${targets.length === 1 ? 'customer' : 'customers'}`);
    } finally {
      setBusy(false);
    }
  };

  const openTicket = async (t: SupportTicket) => {
    setSelectedTicket(t);
    setTicketMessages(await fetchSupportMessages(t.id));
  };

  const handleAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedTicket || !adminReply.trim()) return;
    setBusy(true);
    try {
      await sendSupportMessage({
        ticketId: selectedTicket.id,
        user,
        senderName: user.displayName || 'Aura Support',
        senderRole: 'support',
        body: adminReply.trim(),
      });
      if (selectedTicket.status === 'open') {
        await updateSupportTicketStatus(selectedTicket.id, 'in_progress');
      }
      if (selectedTicket.userId) {
        await createUserNotification(selectedTicket.userId, {
          title: `Concierge reply on ${selectedTicket.id}`,
          body: adminReply.trim().slice(0, 160),
          kind: 'support',
          targetScreen: 'profile',
          orderId: selectedTicket.orderId,
        });
      }
      setAdminReply('');
      setTicketMessages(await fetchSupportMessages(selectedTicket.id));
      setAllTickets(await adminFetchAllSupportTickets());
      showToast('Reply sent and customer notified');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoCode.trim()) return;
    setBusy(true);
    try {
      await adminSavePromoCode({
        code: promoCode.trim().toUpperCase(),
        type: promoType,
        value: Number(promoValue) || 10,
        active: true,
        description: promoDesc.trim() || 'Promotional discount',
      });
      setPromoCode('');
      setPromoDesc('');
      setAllPromos(await adminFetchAllPromoCodes());
      showToast('Promo code saved');
    } finally {
      setBusy(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <TopAppBar mode="modal" title="Admin Dashboard" />
        <main className="flex-1 max-w-3xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl pb-28 flex flex-col items-center justify-center gap-gutter-md text-center">
          <div className="w-12 h-12 rounded-full bg-surface-2 text-ink-2 flex items-center justify-center">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              lock
            </span>
          </div>
          <h2 className="font-headline text-headline-md text-ink">Store Administrator Access Only</h2>
          <p className="text-body-md text-ink-2 max-w-md">
            Sign in with a verified store administrator account to manage catalog inventory, Cloud
            Storage media, customer orders, and support operations.
          </p>
          <button
            type="button"
            onClick={() => navigateTo('discover')}
            className="rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
          >
            Return to Storefront
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopAppBar mode="modal" title="Admin Dashboard" />

      <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl pb-28 flex flex-col gap-section">
        {/* Header Bar */}
        <section className="rounded-lg border border-line bg-inverse text-on-inverse p-gutter-xl flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-sm uppercase tracking-wider text-primary-soft">
              Aura Operations Control
            </span>
            <h2 className="font-headline text-headline-lg text-on-inverse">
              Storefront &amp; Media Library Command
            </h2>
            <p className="text-body-sm text-on-inverse/80">
              Signed in as {user?.email} · Live catalog, fulfillment &amp; media bucket
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              loadDashboardData();
              loadStorageAssets();
              refreshCatalog();
            }}
            className="inline-flex items-center gap-gutter-xs rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              refresh
            </span>
            <span>{busy ? 'Syncing...' : 'Sync Data'}</span>
          </button>
        </section>

        {/* Admin Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Admin sections"
          className="flex items-center gap-gutter-xs overflow-x-auto pb-gutter-xs no-scrollbar"
        >
          {(
            [
              { id: 'overview', label: 'Overview', icon: 'dashboard' },
              { id: 'catalog', label: `Catalog (${products.length})`, icon: 'inventory_2' },
              { id: 'storage', label: `Media Library (${storageAssets.length})`, icon: 'photo_library' },
              { id: 'orders', label: `Orders (${allOrders.length})`, icon: 'local_shipping' },
              { id: 'customers', label: `Customers (${allUsers.length})`, icon: 'group' },
              { id: 'support', label: `Support (${openTicketsCount})`, icon: 'support_agent' },
              { id: 'promos', label: `Promos (${allPromos.length})`, icon: 'sell' },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-gutter-xs shrink-0 rounded-full px-gutter-lg py-gutter-sm font-label text-label-md transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface text-ink border border-line hover:bg-primary-soft hover:text-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* 1. OVERVIEW TAB */}
        {tab === 'overview' && (
          <div className="flex flex-col gap-section">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
              <div className="rounded-lg border border-line bg-surface p-gutter-lg flex flex-col gap-1">
                <span className="text-body-sm text-ink-2">Gross Revenue</span>
                <span className="font-headline text-headline-md text-primary tabular-nums">
                  {formatPrice(grossRevenueUsd)}
                </span>
                <span className="text-label-sm text-ink-2">Excludes cancelled orders</span>
              </div>
              <div className="rounded-lg border border-line bg-surface p-gutter-lg flex flex-col gap-1">
                <span className="text-body-sm text-ink-2">Orders Placed</span>
                <span className="font-headline text-headline-md text-ink tabular-nums">
                  {allOrders.length}
                </span>
                <span className="text-label-sm text-ink-2">
                  {allOrders.filter((o) => o.status === 'confirmed').length} awaiting dispatch
                </span>
              </div>
              <div className="rounded-lg border border-line bg-surface p-gutter-lg flex flex-col gap-1">
                <span className="text-body-sm text-ink-2">Catalog &amp; Media</span>
                <span className="font-headline text-headline-md text-ink tabular-nums">
                  {products.length} items
                </span>
                <span className="text-label-sm text-ink-2">
                  {lowStockProducts.length} low stock · {storageAssets.length} Cloud assets
                </span>
              </div>
              <div className="rounded-lg border border-line bg-surface p-gutter-lg flex flex-col gap-1">
                <span className="text-body-sm text-ink-2">Customers &amp; Support</span>
                <span className="font-headline text-headline-md text-ink tabular-nums">
                  {allUsers.length} users
                </span>
                <span className="text-label-sm text-ink-2">{openTicketsCount} open tickets</span>
              </div>
            </div>

            <div className="rounded-lg border border-line bg-surface p-gutter-xl flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-1">
                <h3 className="font-title text-title-lg text-ink">Starter Storefront Catalog</h3>
                <p className="text-body-sm text-ink-2">
                  Seed or restore the 10 curated products, 5 collections, and AURA10 / GOLD20 promo
                  codes in Firestore.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await seedCatalogAsAdmin();
                    await loadDashboardData();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-sm font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {products.length === 0 ? 'Initialize Starter Catalog' : 'Restore Starter Catalog'}
              </button>
            </div>

            <div className="rounded-lg border border-line bg-surface p-gutter-xl grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-center">
              <div className="md:col-span-5 rounded-lg overflow-hidden border border-line bg-surface-2 aspect-video">
                <video
                  src="/aura-promo-campaign.mp4"
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-contain bg-surface"
                />
              </div>
              <div className="md:col-span-7 flex flex-col gap-gutter-sm items-start">
                <span className="rounded-full bg-primary-soft text-primary px-gutter-md py-gutter-xs font-label text-label-sm">
                  1080p HD · 22s MP4 with Audio
                </span>
                <h3 className="font-title text-title-lg text-ink">
                  Aura Promotional Campaign Video
                </h3>
                <p className="text-body-sm text-ink-2">
                  Featured live on your Discover storefront. Download the 1920×1080 MP4 directly to
                  share on Instagram, WhatsApp Status, TikTok, or paid social ads.
                </p>
                <a
                  href="/aura-promo-campaign.mp4"
                  download="aura-collections-promo.mp4"
                  className="inline-flex items-center gap-gutter-xs rounded-full bg-inverse text-on-inverse px-gutter-xl py-gutter-sm font-label text-label-md hover:opacity-90"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    download
                  </span>
                  <span>Download Promo Video (.mp4)</span>
                </a>
              </div>
            </div>

            {allOrders.length > 0 && (
              <div className="flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-headline-md text-ink">Latest Orders</h3>
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="font-label text-label-md text-primary hover:underline cursor-pointer"
                  >
                    Manage all orders →
                  </button>
                </div>
                <ul className="flex flex-col gap-gutter-sm">
                  {allOrders.slice(0, 5).map((o) => (
                    <li
                      key={o.id}
                      className="rounded-lg border border-line bg-surface p-gutter-md flex items-center justify-between gap-gutter-md"
                    >
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-ink truncate">
                          {o.id} · {o.customerName}
                        </p>
                        <p className="text-body-sm text-ink-2 truncate">
                          {o.itemsSummary} · {o.status}
                        </p>
                      </div>
                      <span className="font-label text-label-lg text-ink tabular-nums shrink-0">
                        {formatOrderChargedAmount(o, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* 2. CATALOG & INVENTORY TAB */}
        {tab === 'catalog' && (
          <div className="flex flex-col gap-gutter-lg">
            <form
              onSubmit={handleSaveProduct}
              className="rounded-lg border border-line bg-surface p-gutter-lg grid grid-cols-1 sm:grid-cols-2 gap-gutter-md"
            >
              <div className="sm:col-span-2 flex items-center justify-between">
                <h3 className="font-headline text-headline-md text-ink">
                  {editingId ? `Edit Product (${editingId})` : 'Add Catalog Product'}
                </h3>
                {editingId && (
                  <button
                    type="button"
                    onClick={resetProductForm}
                    className="font-label text-label-md text-primary hover:underline cursor-pointer"
                  >
                    Cancel edit
                  </button>
                )}
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">Product Title</span>
                <input
                  type="text"
                  placeholder="Silk Wrap Dress"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                  required
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">Category</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProductCategory)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="sm:col-span-2 flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">Subtitle</span>
                <input
                  type="text"
                  placeholder="100% Mulberry Silk · Express Dispatch"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">
                  Selling Price in USD (≈ {formatPrice(Number(price) || 0)})
                </span>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink tabular-nums"
                  required
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">
                  Former Price Before Discount (USD · Optional)
                </span>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  placeholder="Leave blank if not on discount"
                  value={compareAtPrice}
                  onChange={(e) => setCompareAtPrice(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink tabular-nums"
                />
                {compareAtPrice.trim() && Number(compareAtPrice) > (Number(price) || 0) && (
                  <span className="text-label-sm text-primary tabular-nums">
                    Preview: {formatPrice(Number(price) || 0)}{' '}
                    <span className="line-through text-ink-2">
                      {formatPrice(Number(compareAtPrice))}
                    </span>{' '}
                    ({Math.round(
                      ((Number(compareAtPrice) - (Number(price) || 0)) / Number(compareAtPrice)) *
                        100
                    )}
                    % OFF)
                  </span>
                )}
                {compareAtPrice.trim() && Number(compareAtPrice) <= (Number(price) || 0) && (
                  <span className="text-label-sm text-danger">
                    Former price must be higher than selling price to display strikethrough.
                  </span>
                )}
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">Stock Count</span>
                <input
                  type="number"
                  min="0"
                  value={stockCount}
                  onChange={(e) => setStockCount(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink tabular-nums"
                  required
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">Material</span>
                <input
                  type="text"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">Badge (Optional)</span>
                <input
                  type="text"
                  placeholder="New Drop"
                  value={badge}
                  onChange={(e) => setBadge(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">Sizes (comma-separated)</span>
                <input
                  type="text"
                  placeholder="XS, S, M, L"
                  value={sizeOptionsText}
                  onChange={(e) => setSizeOptionsText(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">Colors (comma-separated)</span>
                <input
                  type="text"
                  placeholder="Obsidian, Ivory"
                  value={colorOptionsText}
                  onChange={(e) => setColorOptionsText(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">Collections (comma-separated IDs)</span>
                <input
                  type="text"
                  placeholder="silk-satin, evening-gala"
                  value={collectionIdsText}
                  onChange={(e) => setCollectionIdsText(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                />
              </label>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-ink-2">Description</span>
                <input
                  type="text"
                  placeholder="Craftsmanship summary shown on the product page"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                />
              </label>

              <div className="sm:col-span-2 flex flex-col gap-gutter-xs">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <span className="font-label text-label-sm text-ink-2">Product Image URL</span>
                  <div className="flex flex-wrap items-center gap-gutter-xs">
                    <button
                      type="button"
                      onClick={() => setShowMediaPicker((v) => !v)}
                      className="font-label text-label-sm text-primary hover:underline cursor-pointer"
                    >
                      {showMediaPicker ? 'Hide Media Picker' : 'Pick from Media Library'}
                    </button>
                    <span className="text-ink-2">·</span>
                    <label className="font-label text-label-sm text-primary hover:underline cursor-pointer">
                      <span>Quick Upload (No-Crop 1000×1000)</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleUploadFile(e.target.files?.[0])}
                        className="sr-only"
                      />
                    </label>
                    <span className="text-ink-2">·</span>
                    <button
                      type="button"
                      onClick={() => setTab('storage')}
                      className="font-label text-label-sm text-primary hover:underline cursor-pointer"
                    >
                      Framing Options
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-gutter-sm">
                  <AuraImage
                    src={image}
                    alt="Preview"
                    className="w-12 h-12 rounded-md object-contain border border-line bg-surface-2 shrink-0"
                  />
                  <input
                    type="text"
                    placeholder="/api/media?id=... or https://..."
                    value={image}
                    onChange={(e) => setImage(e.target.value)}
                    className="flex-1 rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                    required
                  />
                </div>

                {showMediaPicker && (
                  <div className="mt-gutter-xs rounded-md border border-line bg-surface-2 p-gutter-md flex flex-col gap-gutter-sm">
                    <span className="font-label text-label-sm text-ink">
                      Aura Media Library Assets ({storageAssets.length})
                    </span>
                    {storageAssets.length === 0 ? (
                      <p className="text-body-sm text-ink-2">
                        No uploaded assets in your Media Library yet. Upload an image in the Media
                        Library tab (free on Firebase Spark plan) or paste any image URL above.
                      </p>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-gutter-sm">
                        {storageAssets.map((asset) => (
                          <button
                            key={asset.fullPath}
                            type="button"
                            onClick={() => {
                              setImage(asset.url);
                              setShowMediaPicker(false);
                              showToast(`Selected ${asset.name}`);
                            }}
                            className={`rounded-md overflow-hidden border p-0.5 bg-surface cursor-pointer ${
                              image === asset.url
                                ? 'border-2 border-primary'
                                : 'border-line hover:border-primary'
                            }`}
                          >
                            <AuraImage
                              src={asset.previewUrl || asset.url}
                              alt={asset.name}
                              className="w-full h-16 object-contain bg-surface-2 rounded-sm"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center gap-gutter-md pt-gutter-xs">
                <label className="inline-flex items-center gap-2 text-body-sm text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inDiscoverDrops}
                    onChange={(e) => setInDiscoverDrops(e.target.checked)}
                    className="accent-[#6B4DF7]"
                  />
                  <span>Daily Drops Carousel</span>
                </label>
                <label className="inline-flex items-center gap-2 text-body-sm text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inTrendingToday}
                    onChange={(e) => setInTrendingToday(e.target.checked)}
                    className="accent-[#6B4DF7]"
                  />
                  <span>Trending Today</span>
                </label>
                <label className="inline-flex items-center gap-2 text-body-sm text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inShopGrid}
                    onChange={(e) => setInShopGrid(e.target.checked)}
                    className="accent-[#6B4DF7]"
                  />
                  <span>Shop Grid</span>
                </label>
                <label className="inline-flex items-center gap-2 text-body-sm text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={inCompleteLook}
                    onChange={(e) => setInCompleteLook(e.target.checked)}
                    className="accent-[#6B4DF7]"
                  />
                  <span>Complete the Look</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="sm:col-span-2 rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-sm font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {editingId ? 'Save Product Changes' : 'Publish Product'}
              </button>
            </form>

            <ul className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              {products.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-gutter-md rounded-lg border border-line bg-surface p-gutter-md"
                >
                  <div className="flex items-center gap-gutter-md min-w-0">
                    <AuraImage
                      src={p.image}
                      alt={p.title}
                      className="w-14 h-14 rounded-md object-contain bg-surface-2 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="font-title text-title-md text-ink truncate">{p.title}</p>
                      <p className="text-body-sm text-ink-2 truncate tabular-nums">
                        {p.category} · {formatPrice(p.price)}
                        {p.compareAtPrice && p.compareAtPrice > p.price && (
                          <>
                            {' '}
                            <span className="line-through text-ink-2/70">
                              {formatPrice(p.compareAtPrice)}
                            </span>{' '}
                            <span className="text-primary font-label">
                              -{Math.round(((p.compareAtPrice - p.price) / p.compareAtPrice) * 100)}%
                            </span>
                          </>
                        )}{' '}
                        ·{' '}
                        <span className={p.stockCount <= 3 ? 'text-danger font-label' : ''}>
                          Stock: {p.stockCount}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-gutter-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditProduct(p)}
                      className="rounded-full bg-surface-2 text-ink px-gutter-md py-gutter-xs font-label text-label-sm hover:bg-line cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteProduct(p.id)}
                      className="rounded-full bg-danger/10 text-danger px-gutter-md py-gutter-xs font-label text-label-sm hover:bg-danger hover:text-on-danger cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 3. FREE MEDIA LIBRARY TAB */}
        {tab === 'storage' && (
          <div className="flex flex-col gap-gutter-lg">
            <div className="rounded-lg border border-line bg-surface p-gutter-xl flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center justify-between gap-gutter-md">
                <div>
                  <h3 className="font-headline text-headline-md text-ink">
                    Aura Media Library (Free Spark Plan)
                  </h3>
                  <p className="text-body-sm text-ink-2">
                    Uploads are automatically framed without cropping, compressed to crisp WebP, and
                    saved directly in Firestore — no paid Storage upgrade required.
                  </p>
                </div>
                <div className="flex items-center gap-gutter-sm">
                  <button
                    type="button"
                    onClick={loadStorageAssets}
                    className="rounded-full bg-surface-2 text-ink border border-line px-gutter-md py-gutter-sm font-label text-label-md hover:bg-line cursor-pointer"
                  >
                    Refresh
                  </button>
                  <label className="inline-flex items-center gap-gutter-xs rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer">
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      upload
                    </span>
                    <span>Upload Image</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleUploadFile(e.target.files?.[0])}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              {/* Studio Auto-Fit Framing & Dimension Guide */}
              <div className="rounded-md border border-line bg-surface-2 p-gutter-md flex flex-col gap-gutter-md">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-ink">
                      Auto-Fit Upload Framing (No-Crop Studio Canvas)
                    </span>
                    <div className="flex flex-wrap gap-gutter-xs">
                      {(
                        [
                          {
                            id: 'fit-square',
                            label: '1:1 Square · 1000×1000 (Best)',
                          },
                          {
                            id: 'fit-portrait',
                            label: '4:5 Portrait · 800×1000',
                          },
                          {
                            id: 'original',
                            label: 'Original Aspect Ratio',
                          },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFramingMode(opt.id)}
                          className={`rounded-full px-gutter-md py-1 font-label text-label-sm transition-colors cursor-pointer ${
                            framingMode === opt.id
                              ? 'bg-primary text-on-primary'
                              : 'bg-surface text-ink border border-line hover:border-primary'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-sm text-ink">
                      Canvas Backdrop Fill
                    </span>
                    <div className="flex flex-wrap gap-gutter-xs">
                      {(
                        [
                          { id: 'studio', label: 'Soft Studio (#F3F5F7)' },
                          { id: 'white', label: 'Pure White (#FFFFFF)' },
                        ] as const
                      ).map((tone) => (
                        <button
                          key={tone.id}
                          type="button"
                          disabled={framingMode === 'original'}
                          onClick={() => setBackdropTone(tone.id)}
                          className={`rounded-full px-gutter-md py-1 font-label text-label-sm transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            backdropTone === tone.id && framingMode !== 'original'
                              ? 'bg-inverse text-on-inverse'
                              : 'bg-surface text-ink border border-line hover:border-primary'
                          }`}
                        >
                          {tone.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <p className="text-body-sm text-ink-2">
                  <span className="font-label text-ink">Recommended upload size:</span>{' '}
                  <strong>1000 × 1000 px (1:1 square)</strong> for universal storefront cards, or{' '}
                  <strong>800 × 1000 px (4:5 portrait)</strong> for full-length coats and dresses
                  (max 12 MB). Using <strong>1:1 Square Auto-Fit</strong> automatically centers your
                  entire photo inside a 1000×1000 canvas so sleeves, heads, and hems are never cut
                  off.
                </p>
              </div>

              {/* Drag and Drop Upload Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingMedia(true);
                }}
                onDragLeave={() => setIsDraggingMedia(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingMedia(false);
                  handleUploadFile(e.dataTransfer.files?.[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`rounded-lg border-2 border-dashed p-gutter-lg text-center transition-colors cursor-pointer flex flex-col items-center gap-gutter-xs ${
                  isDraggingMedia
                    ? 'border-primary bg-primary-soft/40'
                    : 'border-line bg-surface-2/60 hover:border-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[28px] text-primary" aria-hidden="true">
                  add_photo_alternate
                </span>
                <p className="font-label text-label-md text-ink">
                  Drop an image here or click to choose a photo
                </p>
                <p className="text-body-sm text-ink-2">
                  Active output:{' '}
                  {framingMode === 'fit-square'
                    ? '1000 × 1000 px (1:1 No-Crop Studio Canvas)'
                    : framingMode === 'fit-portrait'
                      ? '800 × 1000 px (4:5 No-Crop Portrait Canvas)'
                      : 'Original Aspect Ratio (Max 1000 px)'}
                </p>
              </div>

              {uploadProgress !== null && (
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between text-label-sm font-label text-primary">
                    <span>Framing &amp; optimizing image...</span>
                    <span className="tabular-nums">{uploadProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {storageError && (
                <div className="rounded-md bg-danger/10 border border-danger/30 p-gutter-md text-body-sm text-danger">
                  <p className="font-label">Media Library Notice: {storageError}</p>
                </div>
              )}
            </div>

            {storageAssets.length === 0 ? (
              <div className="rounded-lg border border-line bg-surface-2 p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[32px] text-ink-2" aria-hidden="true">
                  photo_library
                </span>
                <p className="font-title text-title-md text-ink">No uploaded images yet</p>
                <p className="text-body-sm text-ink-2 max-w-md">
                  Upload your product photography above to auto-frame and store it on your free
                  Firestore plan, or click &ldquo;Restore Starter Catalog&rdquo; in Overview to use
                  the built-in studio images.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-gutter-md">
                {storageAssets.map((asset) => (
                  <div
                    key={asset.fullPath}
                    className="rounded-lg border border-line bg-surface overflow-hidden flex flex-col"
                  >
                    <AuraImage
                      src={asset.previewUrl || asset.url}
                      alt={asset.name}
                      className="w-full aspect-square object-contain bg-surface-2"
                    />
                    <div className="p-gutter-md flex flex-col gap-gutter-sm flex-1 justify-between">
                      <div>
                        <p className="font-label text-label-sm text-ink truncate" title={asset.name}>
                          {asset.name}
                        </p>
                        {(asset.sizeBytes || (asset.width && asset.height)) && (
                          <p className="text-label-sm text-ink-2 tabular-nums">
                            {asset.sizeBytes ? `${Math.round(asset.sizeBytes / 1024)} KB` : ''}
                            {asset.width && asset.height
                              ? `${asset.sizeBytes ? ' · ' : ''}${asset.width}×${asset.height} px`
                              : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setImage(asset.url);
                            setTab('catalog');
                            showToast('Image attached to Catalog form');
                          }}
                          className="rounded-full bg-primary text-on-primary px-gutter-md py-1 font-label text-label-sm hover:opacity-90 cursor-pointer"
                        >
                          Use in Product
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard?.writeText(asset.url);
                              showToast('Image path copied');
                            } catch {
                              showToast('Copy failed');
                            }
                          }}
                          className="rounded-full bg-surface-2 text-ink px-gutter-md py-1 font-label text-label-sm hover:bg-line cursor-pointer"
                        >
                          Copy Path
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteAsset(asset)}
                          className="rounded-full bg-danger/10 text-danger px-gutter-md py-1 font-label text-label-sm hover:bg-danger hover:text-on-danger cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. ORDERS & FULFILLMENT TAB */}
        {tab === 'orders' && (
          <div className="flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center gap-gutter-xs">
              {(['all', 'confirmed', 'preparing', 'shipped', 'delivered', 'cancelled'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOrderStatusFilter(st)}
                    className={`rounded-full px-gutter-md py-gutter-xs font-label text-label-sm capitalize cursor-pointer ${
                      orderStatusFilter === st
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface border border-line text-ink hover:border-primary'
                    }`}
                  >
                    {st}
                  </button>
                )
              )}
            </div>

            {filteredOrders.length === 0 ? (
              <div className="rounded-lg border border-line bg-surface-2 p-gutter-xl text-center text-body-sm text-ink-2">
                No orders match this status filter.
              </div>
            ) : (
              filteredOrders.map((o) => (
                <div
                  key={o.id}
                  className="rounded-lg border border-line bg-surface p-gutter-lg flex flex-col gap-gutter-md"
                >
                  <div className="flex flex-wrap items-start justify-between gap-gutter-md">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-gutter-xs">
                        <span className="font-title text-title-md text-ink">{o.id}</span>
                        <span className="rounded-full bg-primary-soft text-primary px-gutter-sm py-0.5 font-label text-label-sm capitalize">
                          {o.status}
                        </span>
                        {o.currency && (
                          <span className="rounded-full bg-surface-2 text-ink-2 px-gutter-sm py-0.5 font-label text-label-sm">
                            {o.currency}
                          </span>
                        )}
                        {o.paymentReference && (
                          <span className="rounded-full bg-primary-soft text-primary px-gutter-sm py-0.5 font-label text-label-sm capitalize">
                            Paystack {o.paymentStatus || 'paid'}
                            {o.paymentChannel ? ` · ${o.paymentChannel}` : ''}
                          </span>
                        )}
                      </div>
                      <p className="text-body-sm text-ink mt-1">
                        {o.customerName} ({o.customerEmail})
                      </p>
                      <p className="text-body-sm text-ink-2">
                        {o.itemsSummary} · {o.addressSummary}
                      </p>
                      {o.paymentReference && (
                        <p className="text-label-sm text-ink-2 mt-0.5 tabular-nums">
                          Paystack Ref: {o.paymentReference}
                        </p>
                      )}
                    </div>
                    <span className="font-title text-title-md text-primary tabular-nums shrink-0">
                      {formatOrderChargedAmount(o, currency)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-gutter-sm pt-gutter-sm border-t border-line">
                    <label className="flex items-center gap-gutter-xs flex-1 min-w-[200px]">
                      <span className="font-label text-label-sm text-ink-2 shrink-0">Tracking:</span>
                      <input
                        type="text"
                        value={trackingDrafts[o.id] ?? o.trackingNumber}
                        onChange={(e) =>
                          setTrackingDrafts((prev) => ({ ...prev, [o.id]: e.target.value }))
                        }
                        className="flex-1 rounded-md bg-surface-2 border border-line px-gutter-sm py-1 text-body-sm text-ink"
                      />
                    </label>
                    <select
                      value={o.status}
                      disabled={busy}
                      onChange={(e) => handleOrderUpdate(o, e.target.value as OrderStatus)}
                      className="rounded-full bg-surface-2 border border-line px-gutter-md py-1 font-label text-label-sm text-ink"
                    >
                      {(['confirmed', 'preparing', 'shipped', 'delivered', 'cancelled'] as OrderStatus[]).map(
                        (st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        )
                      )}
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleOrderUpdate(o, o.status)}
                      className="rounded-full bg-primary text-on-primary px-gutter-md py-1 font-label text-label-sm hover:opacity-90 cursor-pointer"
                    >
                      Update &amp; Notify
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* 5. CUSTOMERS & NOTIFICATIONS TAB */}
        {tab === 'customers' && (
          <div className="flex flex-col gap-gutter-lg">
            <form
              onSubmit={handleSendCustomerAlert}
              className="rounded-lg border border-line bg-surface p-gutter-lg flex flex-col gap-gutter-sm"
            >
              <h3 className="font-headline text-headline-md text-ink">
                Dispatch Push &amp; In-App Notification
              </h3>
              <p className="text-body-sm text-ink-2">
                Send a clickable drop alert, discount notice, or bulletin that opens the selected
                section when tapped.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-ink-2">Audience</span>
                  <select
                    value={alertTargetUid}
                    onChange={(e) => setAlertTargetUid(e.target.value)}
                    className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                  >
                    <option value="all">All Customers ({allUsers.length})</option>
                    {allUsers.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({u.email})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-ink-2">Notification Type</span>
                  <select
                    value={alertKind}
                    onChange={(e) => setAlertKind(e.target.value as UserNotification['kind'])}
                    className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                  >
                    <option value="promo">Promo / Drop</option>
                    <option value="order">Order Update</option>
                    <option value="support">Support Concierge</option>
                    <option value="system">Store Bulletin</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-ink-2">
                    Open Section When Clicked
                  </span>
                  <select
                    value={alertTargetScreen}
                    onChange={(e) =>
                      setAlertTargetScreen(e.target.value as NotificationTargetScreen)
                    }
                    className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                  >
                    <option value="shop">Shop Catalog</option>
                    <option value="product">Specific Product Page</option>
                    <option value="discover">Discover Home</option>
                    <option value="cart">Shopping Bag (Cart)</option>
                    <option value="checkout">Checkout</option>
                    <option value="profile">Profile, Orders &amp; Support</option>
                    <option value="settings">Account Settings</option>
                  </select>
                </label>

                {alertTargetScreen === 'product' && (
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-ink-2">Target Product</span>
                    <select
                      value={alertTargetProductId || products[0]?.id || ''}
                      onChange={(e) => setAlertTargetProductId(e.target.value)}
                      className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} ({formatPrice(p.price)})
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {alertTargetScreen === 'shop' && (
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-ink-2">
                      Shop Category Filter
                    </span>
                    <select
                      value={alertTargetCategory}
                      onChange={(e) => setAlertTargetCategory(e.target.value)}
                      className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                    >
                      <option value="All Items">All Items</option>
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label
                  className={`flex flex-col gap-1 ${
                    alertTargetScreen === 'product' || alertTargetScreen === 'shop'
                      ? 'sm:col-span-2'
                      : ''
                  }`}
                >
                  <span className="font-label text-label-sm text-ink-2">Alert Title</span>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="Alert Title (e.g. Flash Sale: 25% Off Cashmere)"
                    value={alertTitle}
                    onChange={(e) => setAlertTitle(e.target.value)}
                    className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                    required
                  />
                </label>
              </div>
              <textarea
                rows={2}
                maxLength={400}
                placeholder="Message body..."
                value={alertBody}
                onChange={(e) => setAlertBody(e.target.value)}
                className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                required
              />
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <span className="text-label-sm text-ink-2">
                  Click action:{' '}
                  <strong className="text-ink">
                    {alertTargetScreen === 'product'
                      ? `Opens "${
                          products.find((p) => p.id === (alertTargetProductId || products[0]?.id))
                            ?.title || 'Product'
                        }"`
                      : alertTargetScreen === 'shop'
                        ? `Opens Shop (${alertTargetCategory})`
                        : alertTargetScreen === 'profile'
                          ? 'Opens Profile, Orders & Support'
                          : alertTargetScreen === 'discover'
                            ? 'Opens Discover Home'
                            : alertTargetScreen === 'cart'
                              ? 'Opens Shopping Bag'
                              : alertTargetScreen === 'checkout'
                                ? 'Opens Checkout'
                                : 'Opens Settings'}
                  </strong>
                </span>
                <button
                  type="submit"
                  disabled={busy || allUsers.length === 0}
                  className="rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-sm font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  Send Notification
                </button>
              </div>
            </form>

            <ul className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              {allUsers.map((u) => (
                <li
                  key={u.uid}
                  className="rounded-lg border border-line bg-surface p-gutter-md flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-title text-title-md text-ink truncate">
                      {u.displayName}
                    </span>
                    <span className="rounded-full bg-primary-soft text-primary px-gutter-sm py-0.5 font-label text-label-sm tabular-nums">
                      {u.points} pts
                    </span>
                  </div>
                  <p className="text-body-sm text-ink-2 truncate">{u.email}</p>
                  <div className="flex flex-wrap items-center gap-gutter-xs pt-1 text-label-sm text-ink-2">
                    <span>Currency: {u.currency}</span>
                    <span>·</span>
                    <span>Push: {u.pushNotifications ? 'On' : 'Off'}</span>
                    <span>·</span>
                    <span>Email: {u.emailNotifications ? 'On' : 'Off'}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 6. SUPPORT DESK TAB */}
        {tab === 'support' && (
          <div className="flex flex-col gap-gutter-md">
            {selectedTicket ? (
              <div className="rounded-lg border border-line bg-surface p-gutter-lg flex flex-col gap-gutter-md">
                <button
                  type="button"
                  onClick={() => setSelectedTicket(null)}
                  className="self-start font-label text-label-md text-primary hover:underline cursor-pointer"
                >
                  ← Back to all tickets
                </button>
                <div className="rounded-lg border border-line bg-surface-2 p-gutter-md flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-label text-label-md text-primary">
                      {selectedTicket.id} · {selectedTicket.userName} ({selectedTicket.userEmail})
                    </span>
                    <select
                      value={selectedTicket.status}
                      onChange={async (e) => {
                        const next = e.target.value as SupportTicketStatus;
                        await updateSupportTicketStatus(selectedTicket.id, next);
                        setSelectedTicket({ ...selectedTicket, status: next });
                        setAllTickets(await adminFetchAllSupportTickets());
                      }}
                      className="rounded-full bg-surface border border-line px-gutter-md py-1 text-label-sm font-label text-ink"
                    >
                      <option value="open">open</option>
                      <option value="in_progress">in_progress</option>
                      <option value="resolved">resolved</option>
                    </select>
                  </div>
                  <p className="font-title text-title-md text-ink">{selectedTicket.subject}</p>
                  <p className="text-body-sm text-ink-2">{selectedTicket.description}</p>
                </div>

                <div className="flex flex-col gap-gutter-sm max-h-64 overflow-y-auto">
                  {ticketMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-lg p-gutter-md border ${
                        m.senderRole === 'support'
                          ? 'bg-primary-soft border-primary/20'
                          : 'bg-surface border-line'
                      }`}
                    >
                      <p className="text-body-sm font-label text-ink">
                        {m.senderName} ({m.senderRole})
                      </p>
                      <p className="text-body-md text-ink">{m.body}</p>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAdminReply} className="flex gap-gutter-sm">
                  <input
                    type="text"
                    value={adminReply}
                    onChange={(e) => setAdminReply(e.target.value)}
                    placeholder="Reply as Aura Support..."
                    className="flex-1 rounded-full bg-surface-2 border border-line px-gutter-lg py-gutter-sm text-body-md text-ink"
                  />
                  <button
                    type="submit"
                    disabled={busy || !adminReply.trim()}
                    className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md cursor-pointer"
                  >
                    Reply
                  </button>
                </form>
              </div>
            ) : allTickets.length === 0 ? (
              <div className="rounded-lg border border-line bg-surface-2 p-gutter-xl text-center text-body-sm text-ink-2">
                No customer support tickets yet.
              </div>
            ) : (
              <ul className="flex flex-col gap-gutter-sm">
                {allTickets.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => openTicket(t)}
                      className="w-full text-left rounded-lg border border-line bg-surface p-gutter-md hover:border-primary flex items-center justify-between gap-gutter-md cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-ink truncate">{t.subject}</p>
                        <p className="text-body-sm text-ink-2 truncate">
                          {t.userName} · {t.category} · {t.id}
                        </p>
                      </div>
                      <span className="rounded-full bg-primary-soft text-primary px-gutter-md py-0.5 font-label text-label-sm shrink-0">
                        {t.status.replace('_', ' ')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* 7. PROMO CODES TAB */}
        {tab === 'promos' && (
          <div className="flex flex-col gap-gutter-md">
            <form
              onSubmit={handleSavePromo}
              className="rounded-lg border border-line bg-surface p-gutter-lg grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm"
            >
              <input
                type="text"
                placeholder="CODE (e.g. AURA15)"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink uppercase"
                required
              />
              <select
                value={promoType}
                onChange={(e) => setPromoType(e.target.value as 'percent' | 'fixed')}
                className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
              >
                <option value="percent">Percent (%)</option>
                <option value="fixed">Fixed USD ($)</option>
              </select>
              <input
                type="number"
                min="1"
                value={promoValue}
                onChange={(e) => setPromoValue(e.target.value)}
                className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink tabular-nums"
                required
              />
              <input
                type="text"
                placeholder="Description"
                value={promoDesc}
                onChange={(e) => setPromoDesc(e.target.value)}
                className="sm:col-span-2 rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-full bg-primary text-on-primary px-gutter-md py-gutter-sm font-label text-label-md cursor-pointer"
              >
                Save Code
              </button>
            </form>

            <ul className="flex flex-col gap-gutter-sm">
              {allPromos.map((pr) => (
                <li
                  key={pr.code}
                  className="flex items-center justify-between gap-gutter-md rounded-lg border border-line bg-surface p-gutter-md"
                >
                  <div>
                    <p className="font-title text-title-md text-ink">
                      {pr.code} · {pr.type === 'percent' ? `${pr.value}%` : formatPrice(pr.value)}
                    </p>
                    <p className="text-body-sm text-ink-2">{pr.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await adminSavePromoCode({ ...pr, active: !pr.active });
                      setAllPromos(await adminFetchAllPromoCodes());
                    }}
                    className={`rounded-full px-gutter-md py-gutter-xs font-label text-label-sm cursor-pointer ${
                      pr.active ? 'bg-primary-soft text-primary' : 'bg-surface-2 text-ink-2'
                    }`}
                  >
                    {pr.active ? 'Active' : 'Inactive'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}
