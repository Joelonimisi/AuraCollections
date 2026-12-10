import { useEffect, useRef, useState } from 'react';
import { useAura } from '../context/AuraContext';
import { FancyCartIcon } from './FancyCartIcon';

interface TopAppBarProps {
  mode?: 'search' | 'modal';
  title?: string;
  searchPlaceholder?: string;
  onSearchSubmit?: (query: string) => void;
}

const SITE_LOGO_SRC = '/assets/aistudio/Aura_Collections_Gold_Monogram_Logo_a081be99.png';

const ANNOUNCEMENTS = [
  {
    icon: 'local_offer',
    text: 'Seasonal Edit & Sale Markdowns Live — Explore Now',
    actionScreen: 'shop' as const,
  },
  {
    icon: 'auto_awesome',
    text: 'Use code AURA10 at checkout for 10% off your bag',
    actionScreen: 'cart' as const,
  },
  {
    icon: 'local_shipping',
    text: '2–4 day express dispatch · Track every order live in Profile',
    actionScreen: 'profile' as const,
  },
];

export function TopAppBar({
  mode = 'search',
  title = '',
  searchPlaceholder = 'Search Aura',
  onSearchSubmit,
}: TopAppBarProps) {
  const {
    user,
    isAdmin,
    profile,
    screen,
    searchQuery,
    setSearchQuery,
    cartCount,
    notifications,
    unreadNotificationsCount,
    notificationPermission,
    togglePushNotifications,
    triggerPushNotification,
    markNotificationRead,
    markAllNotificationsRead,
    navigateTo,
    goBack,
  } = useAura();
  const inputRef = useRef<HTMLInputElement>(null);
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('aura_announcement_closed') === '1';
    } catch {
      return false;
    }
  });
  const [announcementIdx, setAnnouncementIdx] = useState(0);

  useEffect(() => {
    if (mode !== 'search' || bannerDismissed) return;
    const id = window.setInterval(() => {
      setAnnouncementIdx((prev) => (prev + 1) % ANNOUNCEMENTS.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [bannerDismissed, mode]);

  if (mode === 'modal') {
    return (
      <header className="sticky top-0 z-30 bg-surface border-b border-line">
        <div className="max-w-5xl mx-auto px-gutter-lg sm:px-gutter-xl h-16 flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm sm:gap-gutter-md min-w-0">
            <button
              type="button"
              onClick={goBack}
              aria-label={`Close ${title.toLowerCase()}`}
              className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-2 text-ink hover:bg-line transition-colors duration-state-change cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                close
              </span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('discover')}
              aria-label="Aura Collections home"
              className="shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
            >
              <img
                src={SITE_LOGO_SRC}
                alt="Aura Collections"
                className="w-9 h-9 rounded-full object-cover ring-1 ring-line bg-inverse"
              />
            </button>
            <h1 className="font-headline text-headline-md text-ink truncate">{title}</h1>
          </div>
          {isAdmin && screen !== 'admin' && (
            <button
              type="button"
              onClick={() => navigateTo('admin')}
              className="inline-flex items-center gap-1 rounded-full bg-primary-soft text-primary px-gutter-md py-1.5 font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                admin_panel_settings
              </span>
              <span>Admin</span>
            </button>
          )}
        </div>
      </header>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (onSearchSubmit) {
      onSearchSubmit(searchQuery);
    } else {
      inputRef.current?.focus();
    }
  };

  const activeAnnouncement = ANNOUNCEMENTS[announcementIdx];

  return (
    <>
      {!bannerDismissed && (
        <div className="bg-gradient-to-r from-[#2D1A69] via-primary to-[#4E2ECF] text-on-primary border-b border-on-primary/15 shadow-xs">
          <div className="max-w-5xl mx-auto px-gutter-lg sm:px-gutter-xl py-2 flex items-center justify-between gap-gutter-sm">
            <button
              type="button"
              onClick={() => navigateTo(activeAnnouncement.actionScreen)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 text-center font-label text-label-sm sm:text-label-md text-on-primary hover:opacity-90 transition-opacity truncate cursor-pointer"
            >
              <span
                className="material-symbols-outlined text-[15px] text-amber-200 shrink-0"
                aria-hidden="true"
              >
                {activeAnnouncement.icon}
              </span>
              <span className="truncate">{activeAnnouncement.text}</span>
              <span aria-hidden="true" className="text-amber-200 shrink-0">
                →
              </span>
            </button>
            <button
              type="button"
              aria-label="Dismiss announcement"
              onClick={() => {
                setBannerDismissed(true);
                try {
                  sessionStorage.setItem('aura_announcement_closed', '1');
                } catch {
                  // ignore
                }
              }}
              className="text-on-primary/75 hover:text-on-primary flex items-center justify-center shrink-0 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        </div>
      )}
      <header className="sticky top-0 z-30 bg-surface border-b border-line">
        <div className="max-w-5xl mx-auto px-gutter-lg sm:px-gutter-xl h-16 flex items-center gap-gutter-sm sm:gap-gutter-md">
          <button
            type="button"
            onClick={() => navigateTo('discover')}
            aria-label="Aura Collections home"
            className="inline-flex items-center gap-gutter-sm shrink-0 group cursor-pointer focus:outline-none"
          >
            <img
              src={SITE_LOGO_SRC}
              alt="Aura Collections"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full object-cover ring-1 ring-line bg-inverse shadow-sm group-hover:ring-primary transition-all"
            />
            <div className="hidden md:flex flex-col text-left leading-tight">
              <span className="font-headline text-title-md tracking-wide text-ink group-hover:text-primary transition-colors">
                AURA
              </span>
              <span className="font-label text-[10px] tracking-[0.2em] uppercase text-ink-2">
                Collections
              </span>
            </div>
          </button>

          <form onSubmit={handleSubmit} className="relative flex items-center flex-1 min-w-0">
            <label className="relative flex items-center flex-1">
              <span className="sr-only font-label text-label-md">{searchPlaceholder}</span>
              <span
                aria-hidden="true"
                className="material-symbols-outlined text-[20px] text-ink-2 absolute left-gutter-lg pointer-events-none"
              >
                search
              </span>
              <input
                ref={inputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full rounded-full bg-surface-2 border border-transparent pl-11 pr-gutter-lg py-gutter-sm text-body-md text-ink placeholder:text-ink-2 focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary"
              />
            </label>
          </form>

          <div className="flex items-center gap-gutter-xs sm:gap-gutter-sm shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigateTo('admin')}
                aria-label="Open Admin Dashboard"
                className="inline-flex items-center gap-1 rounded-full bg-primary-soft text-primary px-gutter-md h-10 font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors duration-state-change cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  admin_panel_settings
                </span>
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}

            {user && (
              <button
                type="button"
                onClick={() => setShowNotifPanel(true)}
                aria-label="Notifications"
                className="relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-2 text-ink hover:bg-line transition-colors duration-state-change cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  notifications
                </span>
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-primary text-on-primary text-label-sm flex items-center justify-center tabular-nums">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => navigateTo('cart')}
              aria-label="Shopping bag"
              className="relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-2 text-ink hover:bg-line transition-colors duration-state-change cursor-pointer"
            >
              <FancyCartIcon size={20} filled={cartCount > 0} />
              {cartCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-primary text-on-primary text-label-sm flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Notifications Drawer / Modal */}
      {showNotifPanel && user && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="notifications-modal-title"
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-ink/40 p-gutter-lg pt-16 sm:pt-gutter-lg"
          onClick={() => setShowNotifPanel(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-md max-h-[82vh] overflow-y-auto shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-gutter-sm">
              <div>
                <h2 id="notifications-modal-title" className="font-headline text-headline-md text-ink">
                  Notifications
                </h2>
                <p className="text-body-sm text-ink-2">
                  {profile?.pushNotifications
                    ? 'Push alerts active on this device'
                    : 'Push alerts paused'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close notifications"
                onClick={() => setShowNotifPanel(false)}
                className="w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-gutter-xs rounded-lg bg-surface-2 border border-line px-gutter-md py-gutter-sm">
              <span className="text-body-sm text-ink-2">
                {notificationPermission === 'denied'
                  ? 'Browser alerts blocked in site settings'
                  : profile?.pushNotifications
                    ? 'Live browser & in-app alerts enabled'
                    : 'Enable alerts for drop & order tracking updates'}
              </span>
              <div className="flex items-center gap-gutter-xs">
                {profile?.pushNotifications ? (
                  <button
                    type="button"
                    onClick={() =>
                      triggerPushNotification({
                        title: 'Aura Drop Dispatch',
                        body: 'Live order and daily drop alerts are synced to your device.',
                        kind: 'system',
                        targetScreen: 'shop',
                      })
                    }
                    className="rounded-full bg-primary-soft text-primary px-gutter-md py-1 font-label text-label-sm hover:bg-primary hover:text-on-primary transition-colors cursor-pointer"
                  >
                    Send Test Alert
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => togglePushNotifications(true)}
                    className="rounded-full bg-primary text-on-primary px-gutter-md py-1 font-label text-label-sm hover:opacity-90 cursor-pointer"
                  >
                    Enable Push
                  </button>
                )}
              </div>
            </div>

            {unreadNotificationsCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="self-end font-label text-label-sm text-primary hover:underline cursor-pointer"
              >
                Mark all as read ({unreadNotificationsCount})
              </button>
            )}

            {notifications.length === 0 ? (
              <div className="rounded-lg border border-line bg-surface-2 p-gutter-xl text-center flex flex-col gap-1">
                <p className="font-title text-title-md text-ink">You are all caught up</p>
                <p className="text-body-sm text-ink-2">
                  Order confirmations, shipping dispatches, and drop alerts appear here.
                </p>
              </div>
            ) : (
              <ul className="flex flex-col gap-gutter-sm">
                {notifications.map((n) => {
                  const destinationLabel = n.targetProductId
                    ? 'View Product'
                    : n.targetScreen === 'shop'
                      ? n.targetCategory
                        ? `Shop ${n.targetCategory}`
                        : 'Browse Shop'
                      : n.targetScreen === 'discover'
                        ? 'Explore Discover'
                        : n.targetScreen === 'cart'
                          ? 'Open Bag'
                          : n.targetScreen === 'checkout'
                            ? 'Go to Checkout'
                            : n.targetScreen === 'settings'
                              ? 'Open Settings'
                              : n.targetScreen === 'profile' ||
                                  n.orderId ||
                                  n.kind === 'order' ||
                                  n.kind === 'support'
                                ? 'View Orders & Support'
                                : n.kind === 'promo'
                                  ? 'Browse Shop'
                                  : 'Open Discover';

                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!n.read) await markNotificationRead(n.id);
                          setShowNotifPanel(false);
                          if (n.targetProductId) {
                            navigateTo('product', { productId: n.targetProductId });
                          } else if (n.targetScreen === 'shop') {
                            navigateTo('shop', {
                              category: n.targetCategory || 'All Items',
                              collectionId: null,
                            });
                          } else if (n.targetScreen) {
                            navigateTo(n.targetScreen);
                          } else if (n.orderId || n.kind === 'order' || n.kind === 'support') {
                            navigateTo('profile');
                          } else if (n.kind === 'promo') {
                            navigateTo('shop', { category: 'All Items', collectionId: null });
                          } else {
                            navigateTo('discover');
                          }
                        }}
                        className={`w-full text-left rounded-lg border p-gutter-md transition-colors hover:border-primary cursor-pointer flex items-center justify-between gap-gutter-sm ${
                          n.read
                            ? 'bg-surface border-line opacity-85 hover:opacity-100'
                            : 'bg-primary-soft/35 border-primary/40'
                        }`}
                      >
                        <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                          <div className="flex items-center gap-gutter-xs">
                            {!n.read && (
                              <span
                                className="w-2 h-2 rounded-full bg-primary shrink-0"
                                aria-label="Unread"
                              />
                            )}
                            <span className="font-title text-title-md text-ink truncate">
                              {n.title}
                            </span>
                          </div>
                          <p className="text-body-sm text-ink-2">{n.body}</p>
                          <div className="flex flex-wrap items-center gap-gutter-xs pt-0.5">
                            <span className="text-label-sm text-ink-2">
                              {new Date(n.createdAtMs).toLocaleString()}
                            </span>
                            <span className="text-ink-2">·</span>
                            <span className="font-label text-label-sm text-primary">
                              {destinationLabel}
                            </span>
                          </div>
                        </div>
                        <span
                          className="material-symbols-outlined text-[18px] text-primary shrink-0"
                          aria-hidden="true"
                        >
                          chevron_right
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </>
  );
}
