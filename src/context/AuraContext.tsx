import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  updatePassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile as firebaseUpdateAuthProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  addUserWishlistItem,
  checkIsAdmin,
  createSupportTicket,
  createUserNotification,
  CURRENCY_CONFIG,
  deleteUserAddress,
  deleteUserCartItem,
  deleteUserWishlistItem,
  ensureUserProfile,
  fetchCollections,
  fetchProducts,
  fetchUserActivity,
  fetchUserAddresses,
  formatCurrencyValue,
  lookupPromoCode,
  markAllUserNotificationsRead,
  markNotificationAsRead,
  saveUserAddress,
  seedStarterCatalog,
  updateSupportTicketStatus,
  updateUserProfileFields,
  upsertUserCartItem,
} from '../lib/auraService';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { DELIVERY_OPTIONS, resolveCatalogImageUrl } from '../data/catalog';
import { cancelOrderOnServer, completeOrderOnServer } from '../lib/paystackClient';
import { CLIENT_TAX_RATE, computeTotals, isGoldMember, validatePromo } from '../lib/pricing';
import { cartItemKey } from '../lib/cartKey';
import {
  ActivityEvent,
  CartItem,
  Collection,
  CurrencyCode,
  DeliveryOption,
  NotificationTargetScreen,
  Order,
  OrderItemLine,
  OrderStatus,
  Product,
  PromoCode,
  ScreenName,
  ShippingAddress,
  SupportCategory,
  SupportTicket,
  SupportTicketStatus,
  UserNotification,
  UserProfileDoc,
  WishlistEntry,
} from '../types/aura';

interface NavigateOptions {
  productId?: string;
  collectionId?: string | null;
  category?: string;
  searchQuery?: string;
}

export type NotificationPermissionStatus = 'default' | 'granted' | 'denied' | 'unsupported';

interface AuraContextValue {
  authReady: boolean;
  user: User | null;
  isAdmin: boolean;
  profile: UserProfileDoc | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<{ ok: boolean; message?: string }>;
  signUpWithEmail: (
    displayName: string,
    email: string,
    password: string
  ) => Promise<{ ok: boolean; message?: string }>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; message: string }>;
  resendVerificationEmail: () => Promise<void>;
  signOut: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ ok: boolean; message: string }>;
  deleteAccount: (currentPassword: string) => Promise<{ ok: boolean; message: string }>;
  updateProfile: (patch: Partial<Omit<UserProfileDoc, 'uid' | 'email'>>) => Promise<void>;

  catalogLoading: boolean;
  products: Product[];
  collections: Collection[];
  refreshCatalog: () => Promise<void>;
  loadMoreProducts: () => void;
  hasMoreProducts: boolean;
  seedCatalogAsAdmin: () => Promise<void>;

  screen: ScreenName;
  previousTab: ScreenName;
  activeProductId: string;
  activeProduct: Product | null;
  shopCategory: string;
  shopCollectionId: string | null;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  setShopCategory: (cat: string) => void;
  setShopCollectionId: (id: string | null) => void;
  navigateTo: (screen: ScreenName, options?: NavigateOptions) => void;
  goBack: () => void;

  cart: CartItem[];
  cartCount: number;
  cartSubtotal: number;
  cartDiscount: number;
  appliedPromo: PromoCode | null;
  applyPromoCode: (code: string) => Promise<{ ok: boolean; message: string }>;
  clearPromoCode: () => void;
  addToCart: (product: Product, size?: string, color?: string, qty?: number) => Promise<void>;
  updateCartQuantity: (productId: string, delta: number) => Promise<void>;
  removeFromCart: (productId: string) => Promise<void>;
  recentlyViewedIds: string[];

  selectedDeliveryId: DeliveryOption['id'];
  setSelectedDeliveryId: (id: DeliveryOption['id']) => void;
  selectedDeliveryOption: DeliveryOption;

  orders: Order[];
  cancelOrder: (orderId: string) => Promise<void>;
  wishlist: WishlistEntry[];
  isProductWishlisted: (productId: string) => boolean;
  toggleWishlist: (product: Product) => Promise<void>;
  removeWishlistEntry: (itemId: string) => Promise<void>;

  activity: ActivityEvent[];
  notifications: UserNotification[];
  unreadNotificationsCount: number;
  notificationPermission: NotificationPermissionStatus;
  togglePushNotifications: (enable: boolean) => Promise<void>;
  triggerPushNotification: (params: {
    title: string;
    body: string;
    kind: UserNotification['kind'];
    orderId?: string;
    targetScreen?: NotificationTargetScreen;
    targetProductId?: string;
    targetCategory?: string;
  }) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;

  points: number;
  annualSpend: number;
  addresses: ShippingAddress[];
  defaultAddress: ShippingAddress | null;
  saveAddress: (address: Omit<ShippingAddress, 'id'> & { id?: string }) => Promise<ShippingAddress | null>;
  removeAddress: (addressId: string) => Promise<void>;

  supportTickets: SupportTicket[];
  submitSupportTicket: (params: {
    category: SupportCategory;
    subject: string;
    description: string;
    orderId?: string;
  }) => Promise<string | null>;
  setTicketStatus: (ticketId: string, status: SupportTicketStatus) => Promise<void>;

  completeOrder: (
    shippingForm: Omit<ShippingAddress, 'id'>,
    payment?: {
      provider: 'paystack';
      reference: string;
      status: 'paid' | 'pending' | 'failed';
      channel: string;
    }
  ) => Promise<Order | null>;

  currency: CurrencyCode;
  formatPrice: (usdAmount: number, options?: { decimals?: number }) => string;
  currencyLabel: string;

  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const GUEST_CART_KEY = 'aura_guest_cart_v1';
const RECENTLY_VIEWED_KEY = 'aura_recently_viewed_v1';

function loadRecentlyViewed(): string[] {
  try {
    const raw = localStorage.getItem(RECENTLY_VIEWED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

function saveRecentlyViewed(ids: string[]) {
  try {
    localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(ids.slice(0, 8)));
  } catch {
    // ignore
  }
}

function loadGuestCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveGuestCart(items: CartItem[]) {
  try {
    localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

function parseRoute(): { screen: ScreenName; productId?: string } {
  const valid: ScreenName[] = [
    'discover',
    'shop',
    'product',
    'cart',
    'checkout',
    'profile',
    'settings',
    'admin',
  ];

  const pathClean = window.location.pathname.replace(/^\/+|\/+$/g, '').trim();
  if (pathClean && pathClean !== 'index.html') {
    const [route, rawParam] = pathClean.split('/');
    if (route === 'product' && rawParam) {
      return { screen: 'product', productId: decodeURIComponent(rawParam) };
    }
    if (valid.includes(route as ScreenName)) {
      return { screen: route as ScreenName };
    }
    return { screen: 'notfound' };
  }

  // Fallback for any legacy hash links (e.g. /#discover or /#checkout)
  const hashClean = window.location.hash.replace(/^#\/?/, '').trim();
  if (hashClean) {
    const [route, rawParam] = hashClean.split('/');
    if (route === 'product' && rawParam) {
      return { screen: 'product', productId: decodeURIComponent(rawParam) };
    }
    if (valid.includes(route as ScreenName)) {
      return { screen: route as ScreenName };
    }
    return { screen: 'notfound' };
  }

  return { screen: 'discover' };
}

function buildPathForScreen(nextScreen: ScreenName, productId?: string): string {
  if (nextScreen === 'discover') return '/';
  if (nextScreen === 'product' && productId) {
    return `/product/${encodeURIComponent(productId)}`;
  }
  return `/${nextScreen}`;
}

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

function getBrowserNotificationPermission(): NotificationPermissionStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

function formatAuthError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Authentication settings.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed.';
    default:
      return error instanceof Error ? error.message : 'Authentication failed.';
  }
}

const AuraContext = createContext<AuraContextValue | null>(null);

export function AuraProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);

  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogLimit, setCatalogLimit] = useState(50);
  const [products, setProducts] = useState<Product[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);

  const [guestCart, setGuestCart] = useState<CartItem[]>(loadGuestCart);
  const [userCart, setUserCart] = useState<CartItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [wishlist, setWishlist] = useState<WishlistEntry[]>([]);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [addresses, setAddresses] = useState<ShippingAddress[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermissionStatus>(
    getBrowserNotificationPermission
  );

  const knownNotifIdsRef = useRef<Set<string> | null>(null);

  const [appliedPromo, setAppliedPromo] = useState<PromoCode | null>(null);
  const [selectedDeliveryId, setSelectedDeliveryId] = useState<DeliveryOption['id']>('standard');

  const initialRoute = useMemo(() => parseRoute(), []);
  const [screen, setScreen] = useState<ScreenName>(initialRoute.screen);
  const [previousTab, setPreviousTab] = useState<ScreenName>('discover');
  const [activeProductId, setActiveProductId] = useState<string>(initialRoute.productId ?? '');
  const [shopCategory, setShopCategory] = useState<string>('All Items');
  const [shopCollectionId, setShopCollectionId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(loadRecentlyViewed);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const navigateRef = useRef<((screen: ScreenName, options?: NavigateOptions) => void) | null>(
    null
  );

  const fireBrowserNotification = useCallback(
    (
      title: string,
      body: string,
      nav?: {
        targetScreen?: NotificationTargetScreen;
        targetProductId?: string;
        targetCategory?: string;
        orderId?: string;
        kind?: UserNotification['kind'];
      }
    ) => {
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          const notif = new Notification(title, { body });
          notif.onclick = () => {
            try {
              window.focus();
            } catch {
              // ignore
            }
            const navFn = navigateRef.current;
            if (navFn && nav) {
              if (nav.targetProductId) {
                navFn('product', { productId: nav.targetProductId });
              } else if (nav.targetScreen === 'shop') {
                navFn('shop', {
                  category: nav.targetCategory || 'All Items',
                  collectionId: null,
                });
              } else if (nav.targetScreen) {
                navFn(nav.targetScreen);
              } else if (nav.orderId || nav.kind === 'order' || nav.kind === 'support') {
                navFn('profile');
              } else if (nav.kind === 'promo') {
                navFn('shop', { category: nav.targetCategory || 'All Items', collectionId: null });
              } else {
                navFn('discover');
              }
            }
            notif.close();
          };
        } catch {
          // Ignore in restricted iframe/sandboxed environments
        }
      }
    },
    []
  );

  const refreshCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const [loadedProducts, loadedCollections] = await Promise.all([
        fetchProducts(),
        fetchCollections(),
      ]);
      setProducts(loadedProducts);
      setCollections(loadedCollections);
      setActiveProductId((cur) => cur || loadedProducts[0]?.id || '');
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshCatalog();

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), limit(catalogLimit)),
      (snap) => {
        const liveProducts: Product[] = snap.docs.map((d) => {
          const data = d.data() as Omit<Product, 'id'>;
          const price = Number(data.price || 0);
          const compareAtPrice =
            typeof data.compareAtPrice === 'number' && data.compareAtPrice > price
              ? data.compareAtPrice
              : undefined;
          return {
            id: d.id,
            ...data,
            price,
            compareAtPrice,
            image: resolveCatalogImageUrl(data.image, data.title || d.id),
          };
        });
        setProducts(liveProducts);
        setActiveProductId((cur) => cur || liveProducts[0]?.id || '');
        setCatalogLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products')
    );

    return unsubProducts;
  }, [catalogLimit, refreshCatalog]);

  useEffect(() => {
    // Normalize any legacy /#route URL to a clean path on initial load (preserving query params like Paystack callback)
    if (window.location.hash) {
      const parsed = parseRoute();
      const cleanPath = buildPathForScreen(parsed.screen, parsed.productId);
      window.history.replaceState({}, '', `${cleanPath}${window.location.search}`);
    }

    const onRouteChange = () => {
      const next = parseRoute();
      setScreen(next.screen);
      if (next.productId) setActiveProductId(next.productId);
    };
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
    };
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      knownNotifIdsRef.current = null;
      if (!nextUser) {
        setIsAdmin(false);
        setProfile(null);
        setUserCart([]);
        setOrders([]);
        setWishlist([]);
        setActivity([]);
        setAddresses([]);
        setSupportTickets([]);
        setNotifications([]);
        setAuthReady(true);
        return;
      }

      try {
        const [adminFlag, ensuredProfile, loadedAddrs, loadedAct] = await Promise.all([
          checkIsAdmin(nextUser),
          ensureUserProfile(nextUser),
          fetchUserAddresses(nextUser.uid),
          fetchUserActivity(nextUser.uid),
        ]);
        setIsAdmin(adminFlag);
        setProfile(ensuredProfile);
        setAddresses(loadedAddrs);
        setActivity(loadedAct);

        const pendingGuest = loadGuestCart();
        if (pendingGuest.length > 0) {
          for (const gItem of pendingGuest) {
            await upsertUserCartItem(nextUser.uid, gItem);
          }
          saveGuestCart([]);
          setGuestCart([]);
        }
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Real-time listeners gated on authReady & authenticated user
  const uid = user?.uid ?? null;
  const pushEnabled = Boolean(profile?.pushNotifications);
  useEffect(() => {
    if (!authReady || !uid) return;

    const cartPath = `users/${uid}/cartItems`;
    const unsubCart = onSnapshot(
      query(collection(db, 'users', uid, 'cartItems'), limit(30)),
      (snap) => {
        setUserCart(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              productId: String(data.productId || d.id),
              title: String(data.title || ''),
              metaLine: String(data.metaLine || ''),
              variantSummary: String(data.variantSummary || ''),
              size: String(data.size || 'One Size'),
              color: String(data.color || ''),
              price: Number(data.price || 0),
              quantity: Number(data.quantity || 1),
              image: String(data.image || ''),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, cartPath)
    );

    const wishPath = `users/${uid}/wishlist`;
    const unsubWish = onSnapshot(
      query(collection(db, 'users', uid, 'wishlist'), limit(50)),
      (snap) => {
        setWishlist(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              productId: String(data.productId || d.id),
              title: String(data.title || ''),
              subtitle: String(data.subtitle || ''),
              price: Number(data.price || 0),
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, wishPath)
    );

    const notifPath = `users/${uid}/notifications`;
    const unsubNotif = onSnapshot(
      query(collection(db, 'users', uid, 'notifications'), limit(30)),
      (snap) => {
        const list: UserNotification[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              title: String(data.title || ''),
              body: String(data.body || ''),
              kind: (data.kind as UserNotification['kind']) || 'system',
              read: Boolean(data.read),
              orderId: typeof data.orderId === 'string' ? data.orderId : undefined,
              targetScreen:
                typeof data.targetScreen === 'string'
                  ? (data.targetScreen as NotificationTargetScreen)
                  : undefined,
              targetProductId:
                typeof data.targetProductId === 'string' ? data.targetProductId : undefined,
              targetCategory:
                typeof data.targetCategory === 'string' ? data.targetCategory : undefined,
              createdAtMs: tsToMs(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);

        if (knownNotifIdsRef.current === null) {
          knownNotifIdsRef.current = new Set(list.map((n) => n.id));
        } else {
          for (const item of list) {
            if (!knownNotifIdsRef.current.has(item.id)) {
              knownNotifIdsRef.current.add(item.id);
              if (pushEnabled) {
                fireBrowserNotification(item.title, item.body, {
                  targetScreen: item.targetScreen,
                  targetProductId: item.targetProductId,
                  targetCategory: item.targetCategory,
                  orderId: item.orderId,
                  kind: item.kind,
                });
              }
            }
          }
        }
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, notifPath)
    );

    const ordersPath = 'orders';
    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('userId', '==', uid), limit(30)),
      (snap) => {
        const list: Order[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId || uid),
              customerEmail: String(data.customerEmail || ''),
              customerName: String(data.customerName || ''),
              items: (data.items as OrderItemLine[]) || [],
              itemsSummary: String(data.itemsSummary || ''),
              subtotal: Number(data.subtotal || 0),
              shippingCost: Number(data.shippingCost || 0),
              discount: Number(data.discount || 0),
              tax: Number(data.tax || 0),
              total: Number(data.total || 0),
              currency: (data.currency as CurrencyCode) || undefined,
              exchangeRate: typeof data.exchangeRate === 'number' ? data.exchangeRate : undefined,
              chargedTotal: typeof data.chargedTotal === 'number' ? data.chargedTotal : undefined,
              paymentProvider:
                data.paymentProvider === 'paystack' ? ('paystack' as const) : undefined,
              paymentReference:
                typeof data.paymentReference === 'string' ? data.paymentReference : undefined,
              paymentStatus:
                data.paymentStatus === 'paid' ||
                data.paymentStatus === 'pending' ||
                data.paymentStatus === 'failed'
                  ? (data.paymentStatus as Order['paymentStatus'])
                  : undefined,
              paymentChannel:
                typeof data.paymentChannel === 'string' ? data.paymentChannel : undefined,
              promoCode: typeof data.promoCode === 'string' ? data.promoCode : undefined,
              customerPhone: typeof data.customerPhone === 'string' ? data.customerPhone : undefined,
              country: typeof data.country === 'string' ? data.country : undefined,
              earnedPoints: typeof data.earnedPoints === 'number' ? data.earnedPoints : undefined,
              restocked: Boolean(data.restocked),
              refundStatus:
                data.refundStatus === 'pending' || data.refundStatus === 'refunded' || data.refundStatus === 'failed'
                  ? data.refundStatus
                  : 'none',
              deliveryOptionId: (data.deliveryOptionId as Order['deliveryOptionId']) || 'standard',
              deliveryMethod: String(data.deliveryMethod || ''),
              eta: String(data.eta || ''),
              addressSummary: String(data.addressSummary || ''),
              status: (data.status as OrderStatus) || 'confirmed',
              trackingNumber: String(data.trackingNumber || ''),
              createdAtMs: tsToMs(data.createdAt),
            };
          })
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        setOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, ordersPath)
    );

    const ticketsPath = 'supportTickets';
    const unsubTickets = onSnapshot(
      query(collection(db, 'supportTickets'), where('userId', '==', uid), limit(30)),
      (snap) => {
        const list: SupportTicket[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              userId: String(data.userId || uid),
              userEmail: String(data.userEmail || ''),
              userName: String(data.userName || ''),
              orderId: typeof data.orderId === 'string' ? data.orderId : undefined,
              category: data.category as SupportCategory,
              subject: String(data.subject || ''),
              description: String(data.description || ''),
              status: (data.status as SupportTicketStatus) || 'open',
              createdAtMs: tsToMs(data.createdAt),
              updatedAtMs: tsToMs(data.updatedAt),
            };
          })
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setSupportTickets(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, ticketsPath)
    );

    return () => {
      unsubCart();
      unsubWish();
      unsubNotif();
      unsubOrders();
      unsubTickets();
    };
  }, [authReady, fireBrowserNotification, pushEnabled, uid]);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in to Aura');
    } catch (error) {
      showToast(formatAuthError(error));
    }
  }, [showToast]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        showToast('Signed in to Aura');
        return { ok: true };
      } catch (error) {
        return { ok: false, message: formatAuthError(error) };
      }
    },
    [showToast]
  );

  const signUpWithEmail = useCallback(
    async (displayName: string, email: string, password: string) => {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await firebaseUpdateAuthProfile(cred.user, {
            displayName: displayName.trim().slice(0, 80),
          });
        }
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-blocking if verification email throttled
        }
        showToast('Account created — check your inbox to verify your email');
        return { ok: true };
      } catch (error) {
        return { ok: false, message: formatAuthError(error) };
      }
    },
    [showToast]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!email.trim()) {
      return { ok: false, message: 'Enter your account email address first.' };
    }
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return { ok: true, message: 'Password reset link sent to your email.' };
    } catch (error) {
      return { ok: false, message: formatAuthError(error) };
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      showToast('Verification email sent');
    } catch (error) {
      showToast(formatAuthError(error));
    }
  }, [showToast]);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setAppliedPromo(null);
    if (screen === 'admin') {
      setScreen('discover');
      if (window.location.pathname !== '/') {
        window.history.pushState({}, '', '/');
      }
    }
    showToast('Signed out');
  }, [screen, showToast]);

  const reauthenticate = useCallback(async (currentPassword: string) => {
    const current = auth.currentUser;
    if (!current) throw new Error('Sign in first.');
    const providers = current.providerData.map((p) => p.providerId);
    if (providers.includes('password')) {
      if (!current.email || !currentPassword) {
        throw new Error('Enter your current password to confirm.');
      }
      await reauthenticateWithCredential(
        current,
        EmailAuthProvider.credential(current.email, currentPassword)
      );
    } else {
      await reauthenticateWithPopup(current, googleProvider);
    }
    return current;
  }, []);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      try {
        if (newPassword.length < 8) {
          return { ok: false, message: 'New password should be at least 8 characters.' };
        }
        const current = await reauthenticate(currentPassword);
        await updatePassword(current, newPassword);
        showToast('Password updated');
        return { ok: true, message: 'Password updated.' };
      } catch (error) {
        return { ok: false, message: formatAuthError(error) };
      }
    },
    [reauthenticate, showToast]
  );

  const deleteAccount = useCallback(
    async (currentPassword: string) => {
      try {
        const current = await reauthenticate(currentPassword);
        // Remove personal data we can delete client-side; order records are
        // retained for accounting/legal reasons (stated in the UI).
        for (const sub of ['cartItems', 'wishlist', 'addresses', 'notifications', 'activity']) {
          const snap = await getDocs(collection(db, 'users', current.uid, sub));
          await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
        }
        await deleteDoc(doc(db, 'users', current.uid));
        await deleteUser(current);
        showToast('Account deleted');
        return { ok: true, message: 'Account deleted.' };
      } catch (error) {
        return { ok: false, message: formatAuthError(error) };
      }
    },
    [reauthenticate, showToast]
  );

  const updateProfile = useCallback(
    async (patch: Partial<Omit<UserProfileDoc, 'uid' | 'email'>>) => {
      if (!user || !profile) {
        showToast('Please sign in to save settings');
        return;
      }
      setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
      await updateUserProfileFields(user.uid, patch);
    },
    [profile, showToast, user]
  );

  const triggerPushNotification = useCallback(
    async (params: {
      title: string;
      body: string;
      kind: UserNotification['kind'];
      orderId?: string;
      targetScreen?: NotificationTargetScreen;
      targetProductId?: string;
      targetCategory?: string;
    }) => {
      if (!user) return;
      await createUserNotification(user.uid, params);
      if (profile?.pushNotifications) {
        fireBrowserNotification(params.title, params.body, {
          targetScreen: params.targetScreen,
          targetProductId: params.targetProductId,
          targetCategory: params.targetCategory,
          orderId: params.orderId,
          kind: params.kind,
        });
      }
      showToast(params.title);
    },
    [fireBrowserNotification, profile?.pushNotifications, showToast, user]
  );

  const togglePushNotifications = useCallback(
    async (enable: boolean) => {
      if (!user || !profile) {
        showToast('Sign in to manage push notifications');
        return;
      }

      if (!enable) {
        await updateProfile({ pushNotifications: false });
        showToast('Push notifications disabled');
        return;
      }

      if (typeof window !== 'undefined' && 'Notification' in window) {
        let perm = Notification.permission;
        if (perm === 'default') {
          perm = await Notification.requestPermission();
        }
        setNotificationPermission(perm);

        if (perm === 'denied') {
          await updateProfile({ pushNotifications: false });
          showToast('Browser notifications blocked — enable in browser site settings');
          return;
        }
      }

      await updateProfile({ pushNotifications: true });
      await createUserNotification(user.uid, {
        title: 'Push Alerts Enabled',
        body: 'You will receive live order tracking, drop alerts, and concierge replies.',
        kind: 'system',
        targetScreen: 'settings',
      });
      fireBrowserNotification(
        'Aura Push Alerts Active',
        'You will receive live order tracking, drop alerts, and concierge replies.',
        { targetScreen: 'settings', kind: 'system' }
      );
      showToast('Push notifications enabled');
    },
    [fireBrowserNotification, profile, showToast, updateProfile, user]
  );

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!user) return;
      await markNotificationAsRead(user.uid, id);
    },
    [user]
  );

  const markAllNotificationsRead = useCallback(async () => {
    if (!user) return;
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);
    await markAllUserNotificationsRead(user.uid, unreadIds);
  }, [notifications, user]);

  const seedCatalogAsAdmin = useCallback(async () => {
    if (!isAdmin) {
      showToast('Admin authorization required');
      return;
    }
    await seedStarterCatalog();
    await refreshCatalog();
    showToast('Storefront catalog initialized in Firestore');
  }, [isAdmin, refreshCatalog, showToast]);

  const navigateTo = useCallback(
    (nextScreen: ScreenName, options?: NavigateOptions) => {
      if (screen !== 'cart' && screen !== 'checkout' && screen !== nextScreen) {
        setPreviousTab(screen);
      }
      if (options?.productId) setActiveProductId(options.productId);
      if (options?.collectionId !== undefined) setShopCollectionId(options.collectionId);
      if (options?.category !== undefined) setShopCategory(options.category);
      if (options?.searchQuery !== undefined) {
        setSearchQuery(options.searchQuery);
      } else if (nextScreen !== screen && nextScreen !== 'shop') {
        setSearchQuery('');
      }

      setScreen(nextScreen);
      const pid = options?.productId ?? activeProductId;
      const targetPath = buildPathForScreen(nextScreen, pid);
      if (window.location.pathname !== targetPath || window.location.hash) {
        window.history.pushState({}, '', targetPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeProductId, screen]
  );

  navigateRef.current = navigateTo;

  const goBack = useCallback(() => {
    if (screen === 'checkout') {
      navigateTo('cart');
      return;
    }
    navigateTo(previousTab || 'discover');
  }, [navigateTo, previousTab, screen]);

  const activeProduct = useMemo(() => {
    const found = products.find((p) => p.id === activeProductId);
    if (found) return found;
    // A requested product id that does not exist is a 404, not products[0].
    if (activeProductId && !catalogLoading) return null;
    return products[0] ?? null;
  }, [activeProductId, catalogLoading, products]);

  useEffect(() => {
    if (screen !== 'product' || !activeProduct?.id) return;
    setRecentlyViewedIds((prev) => {
      if (prev[0] === activeProduct.id) return prev;
      const next = [activeProduct.id, ...prev.filter((id) => id !== activeProduct.id)].slice(0, 8);
      saveRecentlyViewed(next);
      return next;
    });
  }, [activeProduct?.id, screen]);

  const cart = user ? userCart : guestCart;

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cart]
  );

  const points = profile?.points ?? 0;

  const goldMember = isGoldMember(
    points,
    orders.reduce((s, o) => s + (o.status !== 'cancelled' ? o.total : 0), 0)
  );

  const cartDiscount = useMemo(() => {
    if (cartSubtotal === 0) return 0;
    let promoDiscountUsd = 0;
    if (appliedPromo) {
      const verdict = validatePromo(
        { ...appliedPromo, minSubtotalUsd: appliedPromo.minSubtotal ?? null },
        { subtotalUsd: cartSubtotal, userRedemptions: 0, nowMs: Date.now() }
      );
      if (verdict.ok) promoDiscountUsd = verdict.discountUsd;
    }
    return computeTotals({
      subtotalUsd: cartSubtotal,
      goldDiscount: goldMember,
      promoDiscountUsd,
      deliveryOptionId: 'standard',
      taxRate: CLIENT_TAX_RATE,
    }).discountUsd;
  }, [appliedPromo, cartSubtotal, goldMember]);

  const applyPromoCode = useCallback(
    async (rawCode: string) => {
      if (!user) {
        return { ok: false, message: 'Sign in to apply promotional codes.' };
      }
      const trimmed = rawCode.trim().toUpperCase();
      if (!trimmed) {
        return { ok: false, message: 'Enter a promo code.' };
      }
      const found = await lookupPromoCode(trimmed);
      if (!found) {
        return { ok: false, message: 'Promo code is invalid or expired.' };
      }
      setAppliedPromo(found);
      return { ok: true, message: `${found.code} applied: ${found.description}` };
    },
    [user]
  );

  const clearPromoCode = useCallback(() => {
    setAppliedPromo(null);
  }, []);

  const addToCart = useCallback(
    async (product: Product, size?: string, color?: string, qty = 1) => {
      const liveProduct = products.find((p) => p.id === product.id) ?? product;
      if (liveProduct.stockCount <= 0) {
        showToast(`${liveProduct.title} is out of stock — coming soon`);
        return;
      }

      const requestedDelta = Math.max(1, Math.min(50, Math.round(qty)));
      const chosenSize = size ?? liveProduct.defaultSize;
      const chosenColor = color ?? liveProduct.defaultColor;
      const existing = cart.find((c) => cartItemKey(c) === cartItemKey({ productId: liveProduct.id, size: chosenSize, color: chosenColor }));
      if (existing && existing.quantity >= liveProduct.stockCount) {
        showToast(`Only ${liveProduct.stockCount} available in stock for ${liveProduct.title}`);
        return;
      }

      const nextQty = existing
        ? Math.min(liveProduct.stockCount, 50, existing.quantity + requestedDelta)
        : Math.min(liveProduct.stockCount, 50, requestedDelta);
      const item: CartItem = {
        id: cartItemKey({ productId: liveProduct.id, size: chosenSize, color: chosenColor }),
        productId: liveProduct.id,
        title: liveProduct.title,
        metaLine: `${liveProduct.shippingNote} · ${chosenColor}`,
        variantSummary:
          chosenSize === 'One Size' ? chosenColor : `Size ${chosenSize} · ${chosenColor}`,
        size: chosenSize,
        color: chosenColor,
        price: liveProduct.price,
        quantity: nextQty,
        image: liveProduct.image,
      };

      if (user) {
        await upsertUserCartItem(user.uid, item);
      } else {
        setGuestCart((prev) => {
          const next = existing
            ? prev.map((p) => (cartItemKey(p) === item.id ? item : p))
            : [...prev, item];
          saveGuestCart(next);
          return next;
        });
      }
      showToast(
        requestedDelta > 1
          ? `Added ${requestedDelta} × ${liveProduct.title} to your bag`
          : `Added ${liveProduct.title} to your bag`
      );
    },
    [cart, products, showToast, user]
  );

  const updateCartQuantity = useCallback(
    async (itemKey: string, delta: number) => {
      const target = cart.find((c) => (c.id ?? cartItemKey(c)) === itemKey);
      if (!target) return;
      const nextQty = target.quantity + delta;
      const liveProduct = products.find((p) => p.id === target.productId);

      if (delta > 0 && liveProduct) {
        if (liveProduct.stockCount <= 0) {
          showToast(`${liveProduct.title} is out of stock — coming soon`);
          return;
        }
        if (nextQty > liveProduct.stockCount) {
          showToast(`Only ${liveProduct.stockCount} left in stock for ${liveProduct.title}`);
          return;
        }
      }

      if (user) {
        if (nextQty <= 0) {
          await deleteUserCartItem(user.uid, itemKey);
        } else {
          await upsertUserCartItem(user.uid, { ...target, quantity: nextQty });
        }
      } else {
        setGuestCart((prev) => {
          const next =
            nextQty <= 0
              ? prev.filter((p) => (p.id ?? cartItemKey(p)) !== itemKey)
              : prev.map((p) =>
                  (p.id ?? cartItemKey(p)) === itemKey ? { ...p, quantity: nextQty } : p
                );
          saveGuestCart(next);
          return next;
        });
      }
    },
    [cart, products, showToast, user]
  );

  const removeFromCart = useCallback(
    async (itemKey: string) => {
      if (user) {
        await deleteUserCartItem(user.uid, itemKey);
      } else {
        setGuestCart((prev) => {
          const next = prev.filter((p) => (p.id ?? cartItemKey(p)) !== itemKey);
          saveGuestCart(next);
          return next;
        });
      }
      showToast('Item removed from bag');
    },
    [showToast, user]
  );

  const selectedDeliveryOption = useMemo(
    () => DELIVERY_OPTIONS.find((d) => d.id === selectedDeliveryId) ?? DELIVERY_OPTIONS[0],
    [selectedDeliveryId]
  );

  const isProductWishlisted = useCallback(
    (productId: string) => wishlist.some((w) => w.productId === productId),
    [wishlist]
  );

  const toggleWishlist = useCallback(
    async (product: Product) => {
      if (!user) {
        showToast('Sign in to save items to your wishlist');
        return;
      }
      const exists = wishlist.some((w) => w.productId === product.id);
      if (exists) {
        await deleteUserWishlistItem(user.uid, product.id);
        showToast(`Removed ${product.title} from wishlist`);
      } else {
        await addUserWishlistItem(user.uid, product);
        showToast(`Saved ${product.title} to wishlist`);
      }
    },
    [showToast, user, wishlist]
  );

  const removeWishlistEntry = useCallback(
    async (itemId: string) => {
      if (!user) return;
      await deleteUserWishlistItem(user.uid, itemId);
      showToast('Removed from wishlist');
    },
    [showToast, user]
  );

  const defaultAddress = useMemo(() => {
    if (addresses.length === 0) return null;
    return addresses.find((a) => a.id === profile?.defaultAddressId) ?? addresses[0];
  }, [addresses, profile?.defaultAddressId]);

  const saveAddress = useCallback(
    async (addr: Omit<ShippingAddress, 'id'> & { id?: string }) => {
      if (!user) {
        showToast('Sign in to save shipping addresses');
        return null;
      }
      const saved = await saveUserAddress(user.uid, addr);
      setAddresses((prev) => {
        const exists = prev.some((a) => a.id === saved.id);
        return exists ? prev.map((a) => (a.id === saved.id ? saved : a)) : [saved, ...prev];
      });
      if (!profile?.defaultAddressId || !addr.id) {
        await updateProfile({ defaultAddressId: saved.id });
      }
      showToast('Shipping address saved');
      return saved;
    },
    [profile?.defaultAddressId, showToast, updateProfile, user]
  );

  const removeAddress = useCallback(
    async (addressId: string) => {
      if (!user) return;
      await deleteUserAddress(user.uid, addressId);
      setAddresses((prev) => prev.filter((a) => a.id !== addressId));
      showToast('Address removed');
    },
    [showToast, user]
  );

  const currency: CurrencyCode = profile?.currency ?? 'NGN';

  const completeOrder = useCallback(
    async (
      _shippingForm: Omit<ShippingAddress, 'id'>,
      payment?: {
        provider: 'paystack';
        reference: string;
        status: 'paid' | 'pending' | 'failed';
        channel: string;
      }
    ): Promise<Order | null> => {
      if (!user || !profile) {
        showToast('Please sign in to place your order');
        return null;
      }
      if (!payment?.reference) {
        throw new Error('Payment reference missing — order cannot be completed.');
      }
      // Server verifies the payment and creates the order, decrements stock,
      // awards loyalty, and clears the cart in one transaction. Idempotent:
      // replaying the same reference returns the existing order.
      const idToken = await user.getIdToken();
      const result = await completeOrderOnServer(idToken, payment.reference);
      setProfile((prev) =>
        prev ? { ...prev, points: result.points, annualSpend: result.annualSpend } : prev
      );
      setAppliedPromo(null);
      const freshAct = await fetchUserActivity(user.uid);
      setActivity(freshAct);
      return result.order;
    },
    [profile, showToast, user]
  );

  const cancelOrder = useCallback(
    async (orderId: string) => {
      if (!user) throw new Error('Sign in to cancel an order.');
      const idToken = await user.getIdToken();
      const result = await cancelOrderOnServer(idToken, orderId);
      if (result.refundStatus === 'refunded') {
        showToast(`Order ${orderId} cancelled — refund issued to your payment method`);
      } else if (result.refundStatus === 'pending' || result.refundStatus === 'failed') {
        showToast(`Order ${orderId} cancelled — refund ${result.refundStatus}, support will follow up`);
      } else {
        showToast(`Order ${orderId} cancelled`);
      }
    },
    [showToast, user]
  );

  const submitSupportTicket = useCallback(
    async (params: {
      category: SupportCategory;
      subject: string;
      description: string;
      orderId?: string;
    }) => {
      if (!user) {
        showToast('Sign in to contact support');
        return null;
      }
      const ticketId = await createSupportTicket({
        user,
        userName: profile?.displayName || user.displayName || 'Aura Customer',
        ...params,
      });
      showToast(`Support ticket ${ticketId} created`);
      return ticketId;
    },
    [profile?.displayName, showToast, user]
  );

  const setTicketStatus = useCallback(
    async (ticketId: string, status: SupportTicketStatus) => {
      await updateSupportTicketStatus(ticketId, status);
      showToast(`Ticket updated to ${status.replace('_', ' ')}`);
    },
    [showToast]
  );

  const annualSpend = useMemo(
    () => orders.reduce((sum, o) => sum + (o.status !== 'cancelled' ? o.total : 0), 0),
    [orders]
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const formatPrice = useCallback(
    (usdAmount: number, options?: { decimals?: number }) =>
      formatCurrencyValue(usdAmount, currency, options),
    [currency]
  );

  const currencyLabel = CURRENCY_CONFIG[currency].label;

  const value: AuraContextValue = {
    authReady,
    user,
    isAdmin,
    profile,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    signOut,
    changePassword,
    deleteAccount,
    updateProfile,
    catalogLoading,
    products,
    collections,
    refreshCatalog,
    loadMoreProducts: () => setCatalogLimit((n) => n + 50),
    hasMoreProducts: products.length >= catalogLimit,
    seedCatalogAsAdmin,
    screen,
    previousTab,
    activeProductId,
    activeProduct,
    shopCategory,
    shopCollectionId,
    searchQuery,
    setSearchQuery,
    setShopCategory,
    setShopCollectionId,
    navigateTo,
    goBack,
    cart,
    cartCount,
    cartSubtotal,
    cartDiscount,
    appliedPromo,
    applyPromoCode,
    clearPromoCode,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    recentlyViewedIds,
    selectedDeliveryId,
    setSelectedDeliveryId,
    selectedDeliveryOption,
    orders,
    cancelOrder,
    wishlist,
    isProductWishlisted,
    toggleWishlist,
    removeWishlistEntry,
    activity,
    notifications,
    unreadNotificationsCount,
    notificationPermission,
    togglePushNotifications,
    triggerPushNotification,
    markNotificationRead,
    markAllNotificationsRead,
    points,
    annualSpend,
    addresses,
    defaultAddress,
    saveAddress,
    removeAddress,
    supportTickets,
    submitSupportTicket,
    setTicketStatus,
    completeOrder,
    currency,
    formatPrice,
    currencyLabel,
    toastMessage,
    showToast,
  };

  return <AuraContext.Provider value={value}>{children}</AuraContext.Provider>;
}

export function useAura() {
  const ctx = useContext(AuraContext);
  if (!ctx) throw new Error('useAura must be used inside AuraProvider');
  return ctx;
}
