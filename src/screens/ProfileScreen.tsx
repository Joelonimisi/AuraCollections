import { useMemo, useState } from 'react';
import { AuraImage } from '../components/AuraImage';
import { AuthCard } from '../components/AuthCard';
import { FancyCartIcon } from '../components/FancyCartIcon';
import { StorefrontFooter } from '../components/StorefrontFooter';
import { SupportCenterModal } from '../components/SupportCenterModal';
import { TopAppBar } from '../components/TopAppBar';
import { useAura } from '../context/AuraContext';
import { formatOrderChargedAmount } from '../lib/auraService';
import { Order, OrderStatus } from '../types/aura';

function statusIconFor(status: OrderStatus): string {
  switch (status) {
    case 'delivered':
      return 'check_circle';
    case 'shipped':
      return 'local_shipping';
    case 'cancelled':
      return 'cancel';
    default:
      return 'inventory_2';
  }
}

const ORDER_PROGRESS_STEPS: { status: Exclude<OrderStatus, 'cancelled'>; label: string; icon: string }[] = [
  { status: 'confirmed', label: 'Confirmed', icon: 'receipt_long' },
  { status: 'preparing', label: 'Preparing', icon: 'inventory_2' },
  { status: 'shipped', label: 'Shipped', icon: 'local_shipping' },
  { status: 'delivered', label: 'Delivered', icon: 'check_circle' },
];

function getOrderStepIndex(status: OrderStatus): number {
  const idx = ORDER_PROGRESS_STEPS.findIndex((s) => s.status === status);
  return idx >= 0 ? idx : 0;
}

export function ProfileScreen() {
  const {
    authReady,
    user,
    isAdmin,
    profile,
    resendVerificationEmail,
    signOut,
    updateProfile,
    togglePushNotifications,
    notificationPermission,
    products,
    orders,
    cancelOrder,
    wishlist,
    removeWishlistEntry,
    activity,
    points,
    annualSpend,
    addresses,
    supportTickets,
    currency,
    currencyLabel,
    searchQuery,
    navigateTo,
    addToCart,
    formatPrice,
    showToast,
  } = useAura();

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [supportOrderId, setSupportOrderId] = useState<string | undefined>(undefined);
  const [cancelling, setCancelling] = useState(false);
  const [orderLookupQuery, setOrderLookupQuery] = useState('');

  const q = searchQuery.trim().toLowerCase();
  const lookupQ = orderLookupQuery.trim().toLowerCase();
  const isGoldMember = points >= 500 || annualSpend >= 1000;

  const filteredOrders = useMemo(() => {
    const activeQ = lookupQ || q;
    if (!activeQ) return orders;
    return orders.filter(
      (o) =>
        o.itemsSummary.toLowerCase().includes(activeQ) ||
        o.id.toLowerCase().includes(activeQ) ||
        o.trackingNumber.toLowerCase().includes(activeQ) ||
        o.status.toLowerCase().includes(activeQ)
    );
  }, [lookupQ, orders, q]);

  const handleTrackLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = orderLookupQuery.trim().toLowerCase();
    if (!raw) return;
    const exactMatch = orders.find(
      (o) =>
        o.id.toLowerCase() === raw ||
        o.trackingNumber.toLowerCase() === raw ||
        o.id.toLowerCase().includes(raw) ||
        o.trackingNumber.toLowerCase().includes(raw)
    );
    if (exactMatch) {
      setSelectedOrder(exactMatch);
    } else {
      showToast('No matching order ID or tracking number found');
    }
  };

  const filteredWishlist = useMemo(() => {
    if (!q) return wishlist;
    return wishlist.filter(
      (w) => w.title.toLowerCase().includes(q) || w.subtitle.toLowerCase().includes(q)
    );
  }, [q, wishlist]);

  const displayName = profile?.displayName || user?.displayName || 'Aura Member';
  const avatarUrl = profile?.photoURL || user?.photoURL || '';
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <TopAppBar searchPlaceholder="Search Profile" />
        <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl">
          <div className="h-44 rounded-lg border border-line bg-surface-2 animate-pulse" />
        </main>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <TopAppBar searchPlaceholder="Search Profile" />
        <main className="flex-1 max-w-xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl pb-28 flex flex-col gap-section">
          <AuthCard
            title="Sign in to your Aura Profile"
            subtitle="Access your saved wishlist, real-time order tracking, loyalty points, shipping addresses, and concierge support."
          />
          <StorefrontFooter />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopAppBar searchPlaceholder="Search Profile" />

      <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl pb-28 flex flex-col gap-section">
        {/* 1. Detail Header */}
        <section
          aria-labelledby="profile-name"
          className="rounded-lg border border-line bg-surface p-gutter-xl flex flex-col gap-gutter-lg"
        >
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-lg min-w-0">
              {avatarUrl ? (
                <AuraImage
                  src={avatarUrl}
                  alt={displayName}
                  className="w-16 h-16 rounded-full object-cover border border-line bg-surface-2 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-primary-soft text-primary border border-line flex items-center justify-center font-headline text-headline-md shrink-0">
                  {initials || 'A'}
                </div>
              )}
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <h1 id="profile-name" className="font-headline text-headline-lg text-ink truncate">
                  {displayName}
                </h1>
                <p className="text-body-sm text-ink-2 truncate">{user.email}</p>
                <div className="flex flex-wrap items-center gap-gutter-xs">
                  <span className="rounded-full bg-primary-soft text-primary px-gutter-md py-0.5 font-label text-label-md">
                    {isGoldMember ? 'Aura Gold Member' : 'Aura Member'}
                  </span>
                  {isAdmin && (
                    <span className="rounded-full bg-inverse text-on-inverse px-gutter-md py-0.5 font-label text-label-sm">
                      Store Admin
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-gutter-sm shrink-0">
              <button
                type="button"
                onClick={() => navigateTo('settings')}
                className="rounded-full bg-surface text-ink border border-line px-gutter-lg py-gutter-sm font-label text-label-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
              >
                Edit Profile
              </button>
              <button
                type="button"
                onClick={signOut}
                className="rounded-full bg-surface-2 text-ink-2 px-gutter-md py-gutter-sm font-label text-label-md hover:text-ink transition-colors duration-state-change cursor-pointer"
              >
                Sign out
              </button>
            </div>
          </div>

          {!user.emailVerified && (
            <div className="rounded-md border border-primary/30 bg-primary-soft/50 px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="text-body-sm text-ink">
                Verify your email address ({user.email}) to receive full account notifications.
              </span>
              <button
                type="button"
                onClick={resendVerificationEmail}
                className="rounded-full bg-surface border border-line text-primary px-gutter-md py-1 font-label text-label-sm hover:border-primary cursor-pointer"
              >
                Resend Verification
              </button>
            </div>
          )}

          <div className="grid grid-cols-3 gap-gutter-md rounded-lg bg-surface-2 p-gutter-lg">
            <div className="flex flex-col items-center gap-gutter-xs">
              <span className="font-title text-title-lg text-ink tabular-nums">
                {orders.length}
              </span>
              <span className="text-body-sm text-ink-2">Orders</span>
            </div>
            <div className="flex flex-col items-center gap-gutter-xs border-x border-line">
              <span className="font-title text-title-lg text-ink tabular-nums">
                {wishlist.length}
              </span>
              <span className="text-body-sm text-ink-2">Wishlist</span>
            </div>
            <div className="flex flex-col items-center gap-gutter-xs">
              <span className="font-title text-title-lg text-primary tabular-nums">
                {points.toLocaleString('en-US')}
              </span>
              <span className="text-body-sm text-ink-2">Points</span>
            </div>
          </div>
        </section>

        {/* 2. Active Orders List */}
        <section aria-labelledby="active-orders-heading" className="flex flex-col gap-gutter-md">
          <div className="flex items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center gap-gutter-sm">
                <h2 id="active-orders-heading" className="font-headline text-headline-md text-ink">
                  Orders
                </h2>
                <span className="rounded-full bg-primary-soft text-primary px-gutter-sm py-0.5 font-label text-label-md tabular-nums">
                  {filteredOrders.length}
                </span>
              </div>
              <p className="text-body-sm text-ink-2">
                Track dispatch, delivery progress, and order support
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('shop')}
              className="inline-flex items-center gap-gutter-xs text-primary font-label text-label-md hover:underline shrink-0 cursor-pointer"
            >
              <span>Shop new arrivals</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                chevron_right
              </span>
            </button>
          </div>

          {orders.length > 0 && (
            <form onSubmit={handleTrackLookup} className="flex items-center gap-gutter-sm">
              <label className="relative flex items-center flex-1">
                <span className="sr-only">Track order by ID or tracking number</span>
                <span
                  aria-hidden="true"
                  className="material-symbols-outlined text-[18px] text-ink-2 absolute left-gutter-md pointer-events-none"
                >
                  local_shipping
                </span>
                <input
                  type="search"
                  value={orderLookupQuery}
                  onChange={(e) => setOrderLookupQuery(e.target.value)}
                  placeholder="Lookup Order ID (ORD-...) or Tracking #"
                  className="w-full rounded-full bg-surface-2 border border-line pl-10 pr-gutter-md py-gutter-xs text-body-sm text-ink placeholder:text-ink-2 focus:outline-none focus:border-primary focus:bg-surface"
                />
              </label>
              <button
                type="submit"
                disabled={!orderLookupQuery.trim()}
                className="shrink-0 rounded-full bg-primary-soft text-primary px-gutter-md py-gutter-xs font-label text-label-md hover:bg-primary hover:text-on-primary disabled:opacity-45 transition-colors cursor-pointer"
              >
                Track
              </button>
            </form>
          )}

          {filteredOrders.length === 0 ? (
            <div className="rounded-lg border border-line bg-surface-2 p-gutter-xl text-center flex flex-col items-center gap-gutter-xs">
              <p className="font-title text-title-md text-ink">
                {orders.length === 0 ? 'No orders yet' : 'No matching orders'}
              </p>
              <p className="text-body-sm text-ink-2">
                {orders.length === 0
                  ? 'Completed orders and live courier tracking will appear here.'
                  : 'Try another order ID, tracking number, or item name.'}
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-gutter-md">
              {filteredOrders.map((order) => {
                const stepIdx = getOrderStepIndex(order.status);
                return (
                  <li key={order.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(order)}
                      className="w-full text-left flex items-center gap-gutter-md rounded-lg border border-line bg-surface p-gutter-md hover:border-primary transition-colors duration-state-change cursor-pointer"
                    >
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                          order.status !== 'cancelled'
                            ? 'bg-primary-soft text-primary'
                            : 'bg-surface-2 text-ink-2'
                        }`}
                      >
                        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                          {statusIconFor(order.status)}
                        </span>
                      </div>
                      <div className="flex flex-col gap-gutter-xs flex-1 min-w-0">
                        <span className="font-title text-title-md text-ink truncate">
                          {order.itemsSummary}
                        </span>
                        <span className="text-body-sm text-ink-2 truncate">
                          {order.id} ·{' '}
                          {order.status === 'cancelled'
                            ? 'Cancelled'
                            : `Step ${stepIdx + 1}/4 (${ORDER_PROGRESS_STEPS[stepIdx].label})`}{' '}
                          · {order.eta}
                        </span>
                      </div>
                      <span className="font-label text-label-lg text-ink tabular-nums shrink-0">
                        {formatOrderChargedAmount(order, currency)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* 3. Saved Wishlist List */}
        <section aria-labelledby="wishlist-heading" className="flex flex-col gap-gutter-md">
          <div className="flex items-end justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center gap-gutter-sm">
                <h2 id="wishlist-heading" className="font-headline text-headline-md text-ink">
                  Saved Wishlist
                </h2>
                <span className="rounded-full bg-surface-2 text-ink px-gutter-sm py-0.5 font-label text-label-md tabular-nums">
                  {wishlist.length}
                </span>
              </div>
              <p className="text-body-sm text-ink-2">Synced across your signed-in devices</p>
            </div>
            <button
              type="button"
              onClick={() => navigateTo('shop')}
              className="inline-flex items-center gap-gutter-xs text-primary font-label text-label-md hover:underline shrink-0 cursor-pointer"
            >
              <span>Browse Shop</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                favorite
              </span>
            </button>
          </div>

          {filteredWishlist.length === 0 ? (
            <div className="rounded-lg border border-line bg-surface-2 p-gutter-xl text-center flex flex-col items-center gap-gutter-xs">
              <p className="font-title text-title-md text-ink">No saved pieces yet</p>
              <p className="text-body-sm text-ink-2">
                Tap the heart icon on any product to save it to your wishlist.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-gutter-md">
              {filteredWishlist.map((item) => {
                const linkedProduct = products.find((p) => p.id === item.productId);
                return (
                  <li
                    key={item.id}
                    className="flex items-center gap-gutter-md rounded-lg border border-line bg-surface p-gutter-md"
                  >
                    <button
                      type="button"
                      aria-label={`Remove ${item.title} from wishlist`}
                      onClick={() => removeWishlistEntry(item.id)}
                      className="w-10 h-10 rounded-full bg-primary-soft text-primary flex items-center justify-center shrink-0 hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                        favorite
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (linkedProduct) {
                          navigateTo('product', { productId: linkedProduct.id });
                        } else {
                          navigateTo('shop');
                        }
                      }}
                      className="flex flex-col gap-gutter-xs flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <span className="font-title text-title-md text-ink hover:text-primary transition-colors truncate">
                        {item.title}
                      </span>
                      <span className="text-body-sm text-ink-2 truncate">{item.subtitle}</span>
                    </button>
                    <div className="flex items-center gap-gutter-sm shrink-0">
                      <div className="flex flex-col items-end">
                        <span className="font-label text-label-lg text-ink tabular-nums">
                          {formatPrice(linkedProduct ? linkedProduct.price : item.price)}
                        </span>
                        {linkedProduct?.compareAtPrice &&
                          linkedProduct.compareAtPrice > linkedProduct.price && (
                            <span className="text-body-sm text-ink-2 line-through tabular-nums">
                              {formatPrice(linkedProduct.compareAtPrice)}
                            </span>
                          )}
                      </div>
                      {linkedProduct && (
                        <button
                          type="button"
                          onClick={() => addToCart(linkedProduct)}
                          aria-label={`Add ${item.title} to bag`}
                          className="w-8 h-8 rounded-full bg-surface-2 text-ink hover:bg-primary hover:text-on-primary flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <FancyCartIcon size={17} />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* 4. Activity Timeline */}
        <section aria-labelledby="activity-heading" className="flex flex-col gap-gutter-md">
          <h2 id="activity-heading" className="font-headline text-headline-md text-ink">
            Recent Activity
          </h2>
          {activity.length === 0 ? (
            <div className="rounded-lg border border-line bg-surface-2 p-gutter-lg text-body-sm text-ink-2">
              Your order, loyalty, and wishlist updates will appear here.
            </div>
          ) : (
            <ul className="flex flex-col gap-gutter-md rounded-lg border border-line bg-surface p-gutter-lg">
              {activity.map((event) => (
                <li key={event.id} className="flex items-start gap-gutter-md">
                  <span
                    className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${
                      event.dotColor === 'primary'
                        ? 'bg-primary'
                        : event.dotColor === 'secondary'
                          ? 'bg-secondary'
                          : 'bg-tertiary'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-0.5 flex-1">
                    <p className="text-body-md text-ink">
                      <strong>{event.actor}</strong> {event.action}
                    </p>
                    <span className="text-body-sm text-ink-2">
                      {new Date(event.createdAtMs).toLocaleDateString()}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 5. Membership Benefits Property List */}
        <section aria-labelledby="benefits-heading" className="flex flex-col gap-gutter-md">
          <h2 id="benefits-heading" className="font-headline text-headline-md text-ink">
            Membership Benefits
          </h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <span className="text-body-md text-ink-2">Tier Status</span>
              <span className="font-label text-label-lg text-primary">
                {isGoldMember ? 'Aura Gold' : 'Aura Standard'}
              </span>
            </li>
            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <span className="text-body-md text-ink-2">Available Points</span>
              <span className="font-label text-label-lg text-ink tabular-nums">
                {points.toLocaleString('en-US')} pts
              </span>
            </li>
            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <span className="text-body-md text-ink-2">Annual Spend</span>
              <span className="font-label text-label-lg text-ink tabular-nums">
                {formatPrice(annualSpend)}
              </span>
            </li>
            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <span className="text-body-md text-ink-2">Reward Discount</span>
              <span className="font-label text-label-lg text-ink tabular-nums">
                {isGoldMember ? '5% off orders' : '5% unlocked at 500 pts'}
              </span>
            </li>
            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <span className="text-body-md text-ink-2">Shipping Perk</span>
              <span className="font-label text-label-lg text-ink">
                {isGoldMember ? 'Priority Dispatch' : 'Standard & Carbon Neutral'}
              </span>
            </li>
          </ul>
        </section>

        {/* 6. Support, Operations & Preferences */}
        <section aria-labelledby="profile-prefs-heading" className="flex flex-col gap-gutter-md">
          <h2 id="profile-prefs-heading" className="font-headline text-headline-md text-ink">
            Support &amp; Preferences
          </h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            <li>
              <button
                type="button"
                onClick={() => {
                  setSupportOrderId(undefined);
                  setShowSupportModal(true);
                }}
                className="w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-title text-title-md text-ink">Customer Support</span>
                  <span className="text-body-sm text-ink-2">
                    Open a support ticket or message our concierge desk
                  </span>
                </div>
                <div className="flex items-center gap-gutter-xs shrink-0">
                  <span className="font-label text-label-md text-primary tabular-nums">
                    {supportTickets.length} {supportTickets.length === 1 ? 'ticket' : 'tickets'}
                  </span>
                  <span className="material-symbols-outlined text-[20px] text-ink-2" aria-hidden="true">
                    chevron_right
                  </span>
                </div>
              </button>
            </li>

            {isAdmin && (
              <li>
                <button
                  type="button"
                  onClick={() => navigateTo('admin')}
                  className="w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="font-title text-title-md text-primary">
                      Admin Dashboard &amp; Media Library
                    </span>
                    <span className="text-body-sm text-ink-2">
                      Manage inventory, Media Library assets, orders, users, and support desk
                    </span>
                  </div>
                  <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">
                    admin_panel_settings
                  </span>
                </button>
              </li>
            )}

            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <div className="flex flex-col gap-0.5">
                <span className="font-title text-title-md text-ink">Push Notifications</span>
                <span className="text-body-sm text-ink-2">
                  {notificationPermission === 'denied'
                    ? 'Browser permission blocked — allow in browser site settings'
                    : 'Get live browser and in-app alerts for drops and order updates'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(profile?.pushNotifications)}
                aria-label="Toggle Push Notifications"
                onClick={() => togglePushNotifications(!profile?.pushNotifications)}
                className={`inline-flex items-center w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors duration-state-change cursor-pointer ${
                  profile?.pushNotifications ? 'bg-primary' : 'bg-surface-2 border border-line'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full transition-transform duration-state-change ${
                    profile?.pushNotifications
                      ? 'bg-on-primary translate-x-5'
                      : 'bg-ink-2 translate-x-0'
                  }`}
                />
              </button>
            </li>

            <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
              <div className="flex flex-col gap-0.5">
                <span className="font-title text-title-md text-ink">Email Notifications</span>
                <span className="text-body-sm text-ink-2">
                  Preference saved — email sending is coming soon; updates appear in-app for now
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(profile?.emailNotifications ?? true)}
                aria-label="Toggle Email Notifications"
                onClick={async () => {
                  const next = !(profile?.emailNotifications ?? true);
                  await updateProfile({ emailNotifications: next });
                  showToast(`Email notifications ${next ? 'enabled' : 'disabled'}`);
                }}
                className={`inline-flex items-center w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors duration-state-change cursor-pointer ${
                  (profile?.emailNotifications ?? true)
                    ? 'bg-primary'
                    : 'bg-surface-2 border border-line'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full transition-transform duration-state-change ${
                    (profile?.emailNotifications ?? true)
                      ? 'bg-on-primary translate-x-5'
                      : 'bg-ink-2 translate-x-0'
                  }`}
                />
              </button>
            </li>

            <li>
              <button
                type="button"
                onClick={() => navigateTo('settings')}
                className="w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-title text-title-md text-ink">Default Currency</span>
                  <span className="text-body-sm text-ink-2">Billing and catalog currency</span>
                </div>
                <div className="flex items-center gap-gutter-xs shrink-0">
                  <span className="font-label text-label-md text-ink-2">{currencyLabel}</span>
                  <span className="material-symbols-outlined text-[20px] text-ink-2" aria-hidden="true">
                    chevron_right
                  </span>
                </div>
              </button>
            </li>

            <li>
              <button
                type="button"
                onClick={() => navigateTo('settings')}
                className="w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-title text-title-md text-ink">Saved Addresses</span>
                  <span className="text-body-sm text-ink-2">Shipping destinations on file</span>
                </div>
                <div className="flex items-center gap-gutter-xs shrink-0">
                  <span className="font-label text-label-md text-ink-2 tabular-nums">
                    {addresses.length} {addresses.length === 1 ? 'address' : 'addresses'}
                  </span>
                  <span className="material-symbols-outlined text-[20px] text-ink-2" aria-hidden="true">
                    chevron_right
                  </span>
                </div>
              </button>
            </li>
          </ul>
        </section>

        <StorefrontFooter />
      </main>

      {/* Order Tracking Modal */}
      {selectedOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-gutter-lg"
          onClick={() => setSelectedOrder(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-lg max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-gutter-md">
              <div>
                <span className="text-label-md font-label text-primary">{selectedOrder.id}</span>
                <h3 id="order-detail-title" className="font-headline text-headline-md text-ink">
                  {selectedOrder.itemsSummary}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close order details"
                onClick={() => setSelectedOrder(null)}
                className="w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {selectedOrder.status === 'cancelled' ? (
              <div className="rounded-lg border border-danger/30 bg-danger/10 px-gutter-md py-gutter-sm flex items-center gap-gutter-sm text-danger">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  cancel
                </span>
                <span className="font-label text-label-md">Order Cancelled</span>
              </div>
            ) : (
              <div className="flex flex-col gap-gutter-xs" aria-label="Order progress">
                <div className="grid grid-cols-4 gap-gutter-xs">
                  {ORDER_PROGRESS_STEPS.map((step, idx) => {
                    const currentIdx = getOrderStepIndex(selectedOrder.status);
                    const reached = idx <= currentIdx;
                    return (
                      <div key={step.status} className="flex flex-col items-center gap-1 text-center">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center border transition-colors ${
                            reached
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-2 text-ink-2 border-line'
                          }`}
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                            {step.icon}
                          </span>
                        </div>
                        <span
                          className={`font-label text-[11px] ${
                            reached ? 'text-primary' : 'text-ink-2'
                          }`}
                        >
                          {step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                  <div
                    className={`h-full bg-primary transition-all duration-300 ${
                      selectedOrder.status === 'delivered'
                        ? 'w-full'
                        : selectedOrder.status === 'shipped'
                          ? 'w-3/4'
                          : selectedOrder.status === 'preparing'
                            ? 'w-2/4'
                            : 'w-1/4'
                    }`}
                  />
                </div>
              </div>
            )}

            <dl className="divide-y divide-line rounded-lg border border-line bg-surface-2">
              <div className="flex justify-between gap-2 px-gutter-md py-gutter-sm">
                <dt className="text-body-sm text-ink-2">Status</dt>
                <dd className="text-body-sm font-label text-primary text-right capitalize">
                  {selectedOrder.status}
                </dd>
              </div>
              <div className="flex justify-between gap-2 px-gutter-md py-gutter-sm">
                <dt className="text-body-sm text-ink-2">Tracking</dt>
                <dd className="text-body-sm font-label text-ink text-right">
                  {selectedOrder.trackingNumber}
                </dd>
              </div>
              <div className="flex justify-between gap-2 px-gutter-md py-gutter-sm">
                <dt className="text-body-sm text-ink-2">Method</dt>
                <dd className="text-body-sm font-label text-ink text-right">
                  {selectedOrder.deliveryMethod}
                </dd>
              </div>
              <div className="flex justify-between gap-2 px-gutter-md py-gutter-sm">
                <dt className="text-body-sm text-ink-2">Destination</dt>
                <dd className="text-body-sm text-ink text-right">
                  {selectedOrder.addressSummary}
                </dd>
              </div>
              {selectedOrder.paymentReference && (
                <div className="flex justify-between gap-2 px-gutter-md py-gutter-sm">
                  <dt className="text-body-sm text-ink-2">Payment</dt>
                  <dd className="text-body-sm font-label text-ink text-right">
                    <span className="text-primary capitalize">
                      Paystack ({selectedOrder.paymentStatus || 'paid'}
                      {selectedOrder.paymentChannel ? ` · ${selectedOrder.paymentChannel}` : ''})
                    </span>
                    <div className="text-ink-2 font-normal tabular-nums">
                      Ref: {selectedOrder.paymentReference}
                    </div>
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-2 px-gutter-md py-gutter-sm">
                <dt className="text-body-sm text-ink-2">
                  Amount {selectedOrder.currency ? `(${selectedOrder.currency})` : ''}
                </dt>
                <dd className="text-body-sm font-label text-ink tabular-nums">
                  {formatOrderChargedAmount(selectedOrder, currency)}
                </dd>
              </div>
            </dl>
            <div className="flex flex-col sm:flex-row gap-gutter-sm">
              <button
                type="button"
                onClick={() => {
                  const oid = selectedOrder.id;
                  setSelectedOrder(null);
                  setSupportOrderId(oid);
                  setShowSupportModal(true);
                }}
                className="flex-1 rounded-full bg-primary-soft text-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
              >
                Get Help with Order
              </button>
              {selectedOrder.status === 'confirmed' && (
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={async () => {
                    setCancelling(true);
                    try {
                      await cancelOrder(selectedOrder.id);
                      setSelectedOrder(null);
                    } finally {
                      setCancelling(false);
                    }
                  }}
                  className="rounded-full bg-danger/10 text-danger px-gutter-lg py-gutter-sm font-label text-label-md hover:bg-danger hover:text-on-danger transition-colors cursor-pointer"
                >
                  {cancelling ? 'Cancelling...' : 'Cancel Order'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {showSupportModal && (
        <SupportCenterModal
          initialOrderId={supportOrderId}
          onClose={() => setShowSupportModal(false)}
        />
      )}
    </div>
  );
}
