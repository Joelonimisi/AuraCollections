import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  resolveCatalogImageUrl,
  STARTER_COLLECTIONS,
  STARTER_PRODUCTS,
  STARTER_PROMO_CODES,
} from '../data/catalog';
import {
  ActivityEvent,
  CartItem,
  Collection,
  CurrencyCode,
  NotificationTargetScreen,
  Order,
  OrderItemLine,
  OrderStatus,
  Product,
  ProductReview,
  PromoCode,
  ShippingAddress,
  SupportCategory,
  SupportMessage,
  SupportTicket,
  SupportTicketStatus,
  UserNotification,
  UserProfileDoc,
} from '../types/aura';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';

export const CURRENCY_CONFIG: Record<
  CurrencyCode,
  { symbol: string; rate: number; label: string; defaultDecimals: number }
> = {
  USD: { symbol: '$', rate: 1, label: 'USD ($)', defaultDecimals: 2 },
  EUR: { symbol: '€', rate: 0.92, label: 'EUR (€)', defaultDecimals: 2 },
  GBP: { symbol: '£', rate: 0.79, label: 'GBP (£)', defaultDecimals: 2 },
  NGN: { symbol: '₦', rate: 1600, label: 'NGN (₦)', defaultDecimals: 0 },
};

export function convertUsdToCurrency(usdAmount: number, currency: CurrencyCode): number {
  const cfg = CURRENCY_CONFIG[currency];
  const raw = usdAmount * cfg.rate;
  return currency === 'NGN' ? Math.round(raw) : Math.round(raw * 100) / 100;
}

export function formatCurrencyValue(
  usdAmount: number,
  currency: CurrencyCode,
  options?: { decimals?: number }
): string {
  const cfg = CURRENCY_CONFIG[currency];
  const converted = usdAmount * cfg.rate;
  const decimals = options?.decimals ?? cfg.defaultDecimals;
  return `${cfg.symbol}${converted.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatOrderChargedAmount(
  order: Order,
  fallbackCurrency: CurrencyCode
): string {
  if (order.currency && typeof order.chargedTotal === 'number') {
    const cfg = CURRENCY_CONFIG[order.currency];
    return `${cfg.symbol}${order.chargedTotal.toLocaleString('en-US', {
      minimumFractionDigits: cfg.defaultDecimals,
      maximumFractionDigits: cfg.defaultDecimals,
    })}`;
  }
  return formatCurrencyValue(order.total, fallbackCurrency);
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

export function clampStr(val: string, max: number): string {
  return val.trim().slice(0, max);
}

export function slugifyId(text: string): string {
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || `item-${Date.now()}`;
}

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === BOOTSTRAPPED_ADMIN_EMAIL) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

// ---------------------------------------------------------
// Public Catalog & Reviews
// ---------------------------------------------------------
export async function fetchProducts(): Promise<Product[]> {
  const path = 'products';
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs.map((d) => {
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
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchCollections(): Promise<Collection[]> {
  const path = 'collections';
  try {
    const snap = await getDocs(query(collection(db, path), limit(30)));
    return snap.docs.map((d) => {
      const data = d.data() as Omit<Collection, 'id'>;
      return {
        id: d.id,
        ...data,
        image: resolveCatalogImageUrl(data.image, data.title || d.id),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchProductReviews(productId: string): Promise<ProductReview[]> {
  const path = `products/${productId}/reviews`;
  try {
    const snap = await getDocs(
      query(collection(db, 'products', productId, 'reviews'), orderBy('createdAt', 'desc'), limit(30))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        productId: String(data.productId || productId),
        userId: String(data.userId || ''),
        authorName: String(data.authorName || 'Aura Customer'),
        rating: Number(data.rating || 5),
        comment: String(data.comment || ''),
        createdAtMs: tsToMs(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createProductReview(
  productId: string,
  user: User,
  rating: number,
  comment: string
): Promise<void> {
  const reviewId = `rev_${user.uid.slice(0, 12)}_${Date.now()}`;
  const path = `products/${productId}/reviews/${reviewId}`;
  const safeRating = Math.min(5, Math.max(1, Math.round(rating)));
  try {
    await setDoc(doc(db, 'products', productId, 'reviews', reviewId), {
      productId,
      userId: user.uid,
      authorName: clampStr(user.displayName || user.email?.split('@')[0] || 'Aura Member', 80),
      rating: safeRating,
      comment: clampStr(comment, 600),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteProductReview(productId: string, reviewId: string): Promise<void> {
  const path = `products/${productId}/reviews/${reviewId}`;
  try {
    await deleteDoc(doc(db, 'products', productId, 'reviews', reviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------
// User Profile & Settings
// ---------------------------------------------------------
export async function ensureUserProfile(user: User): Promise<UserProfileDoc> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      const hasEmailPref = typeof data.emailNotifications === 'boolean';
      if (!hasEmailPref) {
        await updateDoc(ref, {
          emailNotifications: true,
          updatedAt: serverTimestamp(),
        });
      }
      return {
        uid: user.uid,
        displayName: String(data.displayName || user.displayName || 'Aura Member'),
        email: String(data.email || user.email || ''),
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : user.photoURL || undefined,
        currency: (data.currency as CurrencyCode) || 'USD',
        pushNotifications: Boolean(data.pushNotifications ?? true),
        emailNotifications: hasEmailPref ? Boolean(data.emailNotifications) : true,
        biometricSignIn: false,
        signatureRequired: Boolean(data.signatureRequired ?? false),
        deliveryInstructions: String(data.deliveryInstructions ?? ''),
        defaultAddressId: String(data.defaultAddressId ?? ''),
        points: Number(data.points ?? 0),
        annualSpend: Number(data.annualSpend ?? 0),
      };
    }

    const newProfile: Record<string, unknown> = {
      uid: user.uid,
      displayName: clampStr(user.displayName || user.email?.split('@')[0] || 'Aura Member', 80),
      email: clampStr(user.email || '', 160),
      currency: 'USD',
      pushNotifications: false,
      emailNotifications: true,
      biometricSignIn: false,
      signatureRequired: false,
      deliveryInstructions: '',
      defaultAddressId: '',
      points: 0,
      annualSpend: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL) {
      newProfile.photoURL = clampStr(user.photoURL, 1024);
    }

    await setDoc(ref, newProfile);
    return {
      uid: user.uid,
      displayName: String(newProfile.displayName),
      email: String(newProfile.email),
      photoURL: user.photoURL || undefined,
      currency: 'USD',
      pushNotifications: false,
      emailNotifications: true,
      biometricSignIn: false,
      signatureRequired: false,
      deliveryInstructions: '',
      defaultAddressId: '',
      points: 0,
      annualSpend: 0,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfileFields(
  uid: string,
  patch: Partial<Omit<UserProfileDoc, 'uid' | 'email'>>
): Promise<void> {
  const path = `users/${uid}`;
  const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.displayName !== undefined) cleanPatch.displayName = clampStr(patch.displayName, 80);
  if (patch.photoURL !== undefined) cleanPatch.photoURL = clampStr(patch.photoURL, 1024);
  if (patch.currency !== undefined) cleanPatch.currency = patch.currency;
  if (patch.pushNotifications !== undefined) cleanPatch.pushNotifications = patch.pushNotifications;
  if (patch.emailNotifications !== undefined) {
    cleanPatch.emailNotifications = patch.emailNotifications;
  }
  if (patch.biometricSignIn !== undefined) cleanPatch.biometricSignIn = false;
  if (patch.signatureRequired !== undefined) cleanPatch.signatureRequired = patch.signatureRequired;
  if (patch.deliveryInstructions !== undefined) {
    cleanPatch.deliveryInstructions = clampStr(patch.deliveryInstructions, 240);
  }
  if (patch.defaultAddressId !== undefined) {
    cleanPatch.defaultAddressId = clampStr(patch.defaultAddressId, 128);
  }
  if (patch.points !== undefined) cleanPatch.points = Math.max(0, Math.round(patch.points));
  if (patch.annualSpend !== undefined) cleanPatch.annualSpend = Math.max(0, patch.annualSpend);

  try {
    await updateDoc(doc(db, 'users', uid), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------
// Notifications
// ---------------------------------------------------------
const VALID_NOTIFICATION_SCREENS = new Set<NotificationTargetScreen>([
  'discover',
  'shop',
  'product',
  'cart',
  'checkout',
  'profile',
  'settings',
]);

export async function createUserNotification(
  uid: string,
  params: {
    title: string;
    body: string;
    kind: UserNotification['kind'];
    orderId?: string;
    targetScreen?: NotificationTargetScreen;
    targetProductId?: string;
    targetCategory?: string;
  }
): Promise<void> {
  const id = `notif_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const path = `users/${uid}/notifications/${id}`;
  const payload: Record<string, unknown> = {
    title: clampStr(params.title, 120),
    body: clampStr(params.body, 400),
    kind: params.kind,
    read: false,
    createdAt: serverTimestamp(),
  };
  if (params.orderId) {
    payload.orderId = clampStr(params.orderId, 128);
  }
  if (params.targetScreen && VALID_NOTIFICATION_SCREENS.has(params.targetScreen)) {
    payload.targetScreen = params.targetScreen;
  }
  if (params.targetProductId) {
    const cleanPid = params.targetProductId.trim().slice(0, 128);
    if (/^[a-zA-Z0-9_-]+$/.test(cleanPid)) {
      payload.targetProductId = cleanPid;
    }
  }
  if (params.targetCategory) {
    const cleanCat = clampStr(params.targetCategory, 40);
    if (cleanCat.length >= 1) {
      payload.targetCategory = cleanCat;
    }
  }
  try {
    await setDoc(doc(db, 'users', uid, 'notifications', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markNotificationAsRead(uid: string, notificationId: string): Promise<void> {
  const path = `users/${uid}/notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notificationId), {
      read: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllUserNotificationsRead(
  uid: string,
  unreadIds: string[]
): Promise<void> {
  if (unreadIds.length === 0) return;
  const path = `users/${uid}/notifications`;
  try {
    const batch = writeBatch(db);
    for (const id of unreadIds.slice(0, 30)) {
      batch.update(doc(db, 'users', uid, 'notifications', id), { read: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------
// Cart Items
// ---------------------------------------------------------
export async function upsertUserCartItem(uid: string, item: CartItem): Promise<void> {
  const path = `users/${uid}/cartItems/${item.productId}`;
  const ref = doc(db, 'users', uid, 'cartItems', item.productId);
  try {
    const existing = await getDoc(ref);
    const clampedQty = Math.min(50, Math.max(1, Math.round(item.quantity)));
    if (existing.exists()) {
      await updateDoc(ref, {
        quantity: clampedQty,
        size: clampStr(item.size, 32),
        color: clampStr(item.color, 40),
        variantSummary: clampStr(item.variantSummary, 80),
        metaLine: clampStr(item.metaLine, 180),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        productId: item.productId,
        title: clampStr(item.title, 120),
        metaLine: clampStr(item.metaLine, 180),
        variantSummary: clampStr(item.variantSummary, 80),
        size: clampStr(item.size, 32),
        color: clampStr(item.color, 40),
        price: Number(item.price),
        quantity: clampedQty,
        image: clampStr(item.image, 1024),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserCartItem(uid: string, productId: string): Promise<void> {
  const path = `users/${uid}/cartItems/${productId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'cartItems', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------
// Wishlist
// ---------------------------------------------------------
export async function addUserWishlistItem(uid: string, product: Product): Promise<void> {
  const path = `users/${uid}/wishlist/${product.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'wishlist', product.id), {
      productId: product.id,
      title: clampStr(product.title, 120),
      subtitle: clampStr(`${product.badge ?? product.category} · ${product.defaultColor}`, 180),
      price: Number(product.price),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserWishlistItem(uid: string, itemId: string): Promise<void> {
  const path = `users/${uid}/wishlist/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'wishlist', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------
// Addresses & Activity
// ---------------------------------------------------------
export async function fetchUserAddresses(uid: string): Promise<ShippingAddress[]> {
  const path = `users/${uid}/addresses`;
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'addresses'), limit(20)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        fullName: String(data.fullName || ''),
        street: String(data.street || ''),
        unit: String(data.unit || ''),
        city: String(data.city || ''),
        state: String(data.state || ''),
        postalCode: String(data.postalCode || ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserAddress(
  uid: string,
  addr: Omit<ShippingAddress, 'id'> & { id?: string }
): Promise<ShippingAddress> {
  const id = addr.id || `addr_${Date.now()}`;
  const path = `users/${uid}/addresses/${id}`;
  const ref = doc(db, 'users', uid, 'addresses', id);
  const payload = {
    fullName: clampStr(addr.fullName, 80),
    street: clampStr(addr.street, 160),
    unit: clampStr(addr.unit, 60),
    city: clampStr(addr.city, 80),
    state: clampStr(addr.state, 20),
    postalCode: clampStr(addr.postalCode, 20),
  };
  try {
    if (addr.id) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
    return { id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUserAddress(uid: string, addressId: string): Promise<void> {
  const path = `users/${uid}/addresses/${addressId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'addresses', addressId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchUserActivity(uid: string): Promise<ActivityEvent[]> {
  const path = `users/${uid}/activity`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'activity'), orderBy('createdAt', 'desc'), limit(25))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        actor: String(data.actor || ''),
        action: String(data.action || ''),
        dotColor: (data.dotColor as ActivityEvent['dotColor']) || 'primary',
        createdAtMs: tsToMs(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function logUserActivity(
  uid: string,
  actor: string,
  action: string,
  dotColor: ActivityEvent['dotColor'] = 'primary'
): Promise<void> {
  const id = `act_${Date.now()}`;
  const path = `users/${uid}/activity/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'activity', id), {
      actor: clampStr(actor, 80),
      action: clampStr(action, 240),
      dotColor,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// ---------------------------------------------------------
// Promo Codes & Orders
// ---------------------------------------------------------
export async function lookupPromoCode(code: string): Promise<PromoCode | null> {
  const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (normalized.length < 3 || normalized.length > 20) return null;
  const path = `promoCodes/${normalized}`;
  try {
    const snap = await getDoc(doc(db, 'promoCodes', normalized));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (!data.active) return null;
    return {
      id: snap.id,
      code: String(data.code),
      type: data.type as 'percent' | 'fixed',
      value: Number(data.value),
      active: Boolean(data.active),
      description: String(data.description || ''),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function placeCustomerOrder(params: {
  user: User;
  profile: UserProfileDoc;
  cart: CartItem[];
  subtotal: number;
  shippingCost: number;
  discount: number;
  tax: number;
  total: number;
  currency: CurrencyCode;
  promoCode: string | null;
  deliveryOptionId: 'standard' | 'overnight' | 'green';
  deliveryMethod: string;
  eta: string;
  customerName: string;
  addressSummary: string;
  payment?: {
    provider: 'paystack';
    reference: string;
    status: 'paid' | 'pending' | 'failed';
    channel: string;
  };
}): Promise<Order> {
  const orderNum = Math.floor(100000 + Math.random() * 899999);
  const orderId = `ORD-${orderNum}`;
  const path = `orders/${orderId}`;
  const trackingNumber = `AURA-${orderNum}`;
  const items: OrderItemLine[] = params.cart.slice(0, 30).map((c) => ({
    productId: c.productId,
    title: clampStr(c.title, 120),
    variantSummary: clampStr(c.variantSummary, 80),
    price: Number(c.price),
    quantity: Number(c.quantity),
  }));
  const itemsSummary =
    items.length === 1
      ? items[0].title
      : `${items[0].title} + ${items.length - 1} more`;

  const earnedPoints = Math.max(10, Math.round(params.subtotal * 0.2));
  const exchangeRate = CURRENCY_CONFIG[params.currency].rate;
  const chargedTotal = convertUsdToCurrency(params.total, params.currency);

  const orderDoc: Record<string, unknown> = {
    userId: params.user.uid,
    customerEmail: clampStr(params.user.email || params.profile.email, 160),
    customerName: clampStr(params.customerName, 80),
    items,
    itemsSummary: clampStr(itemsSummary, 180),
    subtotal: Number(params.subtotal),
    shippingCost: Number(params.shippingCost),
    discount: Number(params.discount),
    tax: Number(params.tax),
    total: Number(params.total),
    currency: params.currency,
    exchangeRate,
    chargedTotal,
    deliveryOptionId: params.deliveryOptionId,
    deliveryMethod: clampStr(params.deliveryMethod, 80),
    eta: clampStr(params.eta, 80),
    addressSummary: clampStr(params.addressSummary, 240),
    status: 'confirmed',
    trackingNumber,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.promoCode) {
    orderDoc.promoCode = clampStr(params.promoCode, 20);
  }
  if (params.payment) {
    orderDoc.paymentProvider = params.payment.provider;
    orderDoc.paymentReference = clampStr(params.payment.reference, 120);
    orderDoc.paymentStatus = params.payment.status;
    orderDoc.paymentChannel = clampStr(params.payment.channel, 40);
  }

  try {
    // Idempotency guard: prevent duplicate orders/stock deductions if the same verified Paystack reference is replayed
    if (params.payment?.reference) {
      const existingOrderSnap = await getDocs(
        query(
          collection(db, 'orders'),
          where('userId', '==', params.user.uid),
          where('paymentReference', '==', params.payment.reference),
          limit(1)
        )
      );
      if (!existingOrderSnap.empty) {
        const d = existingOrderSnap.docs[0];
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || params.user.uid),
          customerEmail: String(data.customerEmail || orderDoc.customerEmail),
          customerName: String(data.customerName || orderDoc.customerName),
          items: (data.items as OrderItemLine[]) || items,
          itemsSummary: String(data.itemsSummary || orderDoc.itemsSummary),
          subtotal: Number(data.subtotal ?? params.subtotal),
          shippingCost: Number(data.shippingCost ?? params.shippingCost),
          discount: Number(data.discount ?? params.discount),
          tax: Number(data.tax ?? params.tax),
          total: Number(data.total ?? params.total),
          currency: (data.currency as CurrencyCode) || params.currency,
          exchangeRate: Number(data.exchangeRate ?? exchangeRate),
          chargedTotal: Number(data.chargedTotal ?? chargedTotal),
          paymentProvider: 'paystack',
          paymentReference: String(data.paymentReference || params.payment.reference),
          paymentStatus: (data.paymentStatus as 'paid' | 'pending' | 'failed') || params.payment.status,
          paymentChannel: String(data.paymentChannel || params.payment.channel),
          promoCode: typeof data.promoCode === 'string' ? data.promoCode : undefined,
          deliveryOptionId: (data.deliveryOptionId as Order['deliveryOptionId']) || params.deliveryOptionId,
          deliveryMethod: String(data.deliveryMethod || orderDoc.deliveryMethod),
          eta: String(data.eta || params.eta),
          addressSummary: String(data.addressSummary || orderDoc.addressSummary),
          status: (data.status as OrderStatus) || 'confirmed',
          trackingNumber: String(data.trackingNumber || trackingNumber),
          createdAtMs: tsToMs(data.createdAt),
        };
      }
    }

    const qtyByProduct = new Map<string, { title: string; quantity: number }>();
    for (const c of params.cart) {
      const prev = qtyByProduct.get(c.productId);
      qtyByProduct.set(c.productId, {
        title: c.title,
        quantity: (prev?.quantity ?? 0) + Math.max(1, Math.round(c.quantity)),
      });
    }

    await runTransaction(db, async (tx) => {
      // Phase 1: Read all product docs & user doc before any writes
      const productEntries: Array<{
        productId: string;
        nextStock: number;
      }> = [];

      for (const [productId, req] of qtyByProduct.entries()) {
        const prodRef = doc(db, 'products', productId);
        const prodSnap = await tx.get(prodRef);
        if (!prodSnap.exists()) {
          throw new Error(`"${req.title}" is no longer available in the catalog.`);
        }
        const prodData = prodSnap.data();
        const currentStock = Number(prodData.stockCount ?? 0);
        const liveTitle = String(prodData.title || req.title);

        if (currentStock <= 0) {
          throw new Error(`"${liveTitle}" is out of stock — coming soon.`);
        }
        if (currentStock < req.quantity) {
          throw new Error(`Only ${currentStock} left in stock for "${liveTitle}".`);
        }

        productEntries.push({
          productId,
          nextStock: currentStock - req.quantity,
        });
      }

      // Phase 2: Atomic writes — create order, decrement stock, clear cart, update loyalty & feed
      tx.set(doc(db, 'orders', orderId), orderDoc);

      for (const entry of productEntries) {
        tx.update(doc(db, 'products', entry.productId), {
          stockCount: entry.nextStock,
          updatedAt: serverTimestamp(),
        });
      }

      for (const c of params.cart) {
        tx.delete(doc(db, 'users', params.user.uid, 'cartItems', c.productId));
      }

      tx.update(doc(db, 'users', params.user.uid), {
        points: params.profile.points + earnedPoints,
        annualSpend: params.profile.annualSpend + params.total,
        updatedAt: serverTimestamp(),
      });

      const actId = `act_${Date.now()}`;
      tx.set(doc(db, 'users', params.user.uid, 'activity', actId), {
        actor: clampStr(params.customerName, 80),
        action: clampStr(`placed ${orderId} (${itemsSummary}) and earned ${earnedPoints} pts`, 240),
        dotColor: 'primary',
        createdAt: serverTimestamp(),
      });

      const notifId = `notif_${Date.now()}`;
      tx.set(doc(db, 'users', params.user.uid, 'notifications', notifId), {
        title: `Order ${orderId} Confirmed`,
        body: clampStr(
          `${itemsSummary} · Charged ${formatCurrencyValue(params.total, params.currency)} (${params.deliveryMethod})`,
          400
        ),
        kind: 'order',
        read: false,
        orderId,
        targetScreen: 'profile',
        createdAt: serverTimestamp(),
      });
    });

    return {
      id: orderId,
      userId: params.user.uid,
      customerEmail: String(orderDoc.customerEmail),
      customerName: String(orderDoc.customerName),
      items,
      itemsSummary: String(orderDoc.itemsSummary),
      subtotal: params.subtotal,
      shippingCost: params.shippingCost,
      discount: params.discount,
      tax: params.tax,
      total: params.total,
      currency: params.currency,
      exchangeRate,
      chargedTotal,
      paymentProvider: params.payment?.provider,
      paymentReference: params.payment?.reference,
      paymentStatus: params.payment?.status,
      paymentChannel: params.payment?.channel,
      promoCode: params.promoCode || undefined,
      deliveryOptionId: params.deliveryOptionId,
      deliveryMethod: String(orderDoc.deliveryMethod),
      eta: params.eta,
      addressSummary: String(orderDoc.addressSummary),
      status: 'confirmed',
      trackingNumber,
      createdAtMs: Date.now(),
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('out of stock') ||
        error.message.includes('left in stock') ||
        error.message.includes('no longer available'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function cancelCustomerOrder(orderId: string): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------
// Customer Support Tickets & Replies
// ---------------------------------------------------------
export async function createSupportTicket(params: {
  user: User;
  userName: string;
  category: SupportCategory;
  subject: string;
  description: string;
  orderId?: string;
}): Promise<string> {
  const ticketId = `TKT-${Math.floor(100000 + Math.random() * 899999)}`;
  const path = `supportTickets/${ticketId}`;
  const docData: Record<string, unknown> = {
    userId: params.user.uid,
    userEmail: clampStr(params.user.email || '', 160),
    userName: clampStr(params.userName, 80),
    category: params.category,
    subject: clampStr(params.subject, 140),
    description: clampStr(params.description, 1200),
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.orderId) {
    docData.orderId = clampStr(params.orderId, 128);
  }

  try {
    await setDoc(doc(db, 'supportTickets', ticketId), docData);
    return ticketId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function sendSupportMessage(params: {
  ticketId: string;
  user: User;
  senderName: string;
  senderRole: 'customer' | 'support';
  body: string;
}): Promise<void> {
  const msgId = `msg_${Date.now()}`;
  const path = `supportTickets/${params.ticketId}/messages/${msgId}`;
  try {
    await setDoc(doc(db, 'supportTickets', params.ticketId, 'messages', msgId), {
      ticketId: params.ticketId,
      senderId: params.user.uid,
      senderName: clampStr(params.senderName, 80),
      senderRole: params.senderRole,
      body: clampStr(params.body, 1000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSupportTicketStatus(
  ticketId: string,
  status: SupportTicketStatus
): Promise<void> {
  const path = `supportTickets/${ticketId}`;
  try {
    await updateDoc(doc(db, 'supportTickets', ticketId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchSupportMessages(ticketId: string): Promise<SupportMessage[]> {
  const path = `supportTickets/${ticketId}/messages`;
  try {
    const snap = await getDocs(
      query(collection(db, 'supportTickets', ticketId, 'messages'), orderBy('createdAt', 'asc'), limit(50))
    );
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ticketId: String(data.ticketId || ticketId),
        senderId: String(data.senderId || ''),
        senderName: String(data.senderName || ''),
        senderRole: (data.senderRole as 'customer' | 'support') || 'customer',
        body: String(data.body || ''),
        createdAtMs: tsToMs(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------
// Admin Store Operations
// ---------------------------------------------------------
export async function seedStarterCatalog(): Promise<void> {
  const path = 'products';
  try {
    const batch = writeBatch(db);
    for (const p of STARTER_PRODUCTS) {
      batch.set(doc(db, 'products', p.id), {
        title: p.title,
        subtitle: p.subtitle,
        category: p.category,
        price: p.price,
        stockCount: p.stockCount,
        ratingAvg: p.ratingAvg,
        reviewsCount: p.reviewsCount,
        wishlistCount: p.wishlistCount,
        ...(p.badge ? { badge: p.badge } : {}),
        ...(p.badgeVariant ? { badgeVariant: p.badgeVariant } : {}),
        image: p.image,
        sizeOptions: p.sizeOptions,
        colorOptions: p.colorOptions,
        defaultSize: p.defaultSize,
        defaultColor: p.defaultColor,
        shippingNote: p.shippingNote,
        discoverTags: p.discoverTags,
        collectionIds: p.collectionIds,
        inDiscoverDrops: p.inDiscoverDrops,
        inTrendingToday: p.inTrendingToday,
        inShopGrid: p.inShopGrid,
        inCompleteLook: p.inCompleteLook,
        specs: p.specs,
        craftsmanshipSummary: p.craftsmanshipSummary,
        craftsmanshipHighlights: p.craftsmanshipHighlights,
        updatedAt: serverTimestamp(),
      });
    }
    for (const col of STARTER_COLLECTIONS) {
      batch.set(doc(db, 'collections', col.id), {
        title: col.title,
        subtitle: col.subtitle,
        piecesCount: col.piecesCount,
        ...(col.priceLabel ? { priceLabel: col.priceLabel } : {}),
        ...(col.badge ? { badge: col.badge } : {}),
        ...(col.badgeVariant ? { badgeVariant: col.badgeVariant } : {}),
        image: col.image,
        variant: col.variant,
      });
    }
    for (const promo of STARTER_PROMO_CODES) {
      batch.set(doc(db, 'promoCodes', promo.code), {
        code: promo.code,
        type: promo.type,
        value: promo.value,
        active: promo.active,
        description: promo.description,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminUpsertProduct(product: Product): Promise<void> {
  const id = product.id || slugifyId(product.title);
  const path = `products/${id}`;
  const cleanPrice = Math.min(100000, Math.max(0.01, Math.round(Number(product.price) * 100) / 100));
  const rawCompare =
    typeof product.compareAtPrice === 'number' && Number.isFinite(product.compareAtPrice)
      ? Math.min(200000, Math.round(product.compareAtPrice * 100) / 100)
      : undefined;
  const cleanCompare = rawCompare !== undefined && rawCompare > cleanPrice ? rawCompare : undefined;

  try {
    await setDoc(doc(db, 'products', id), {
      title: clampStr(product.title, 120),
      subtitle: clampStr(product.subtitle, 200),
      category: product.category,
      price: cleanPrice,
      ...(cleanCompare !== undefined ? { compareAtPrice: cleanCompare } : {}),
      stockCount: Math.max(0, Math.round(product.stockCount)),
      ratingAvg: Math.min(5, Math.max(0, Number(product.ratingAvg))),
      reviewsCount: Math.max(0, Math.round(product.reviewsCount)),
      wishlistCount: Math.max(0, Math.round(product.wishlistCount)),
      ...(product.badge ? { badge: clampStr(product.badge, 32) } : {}),
      ...(product.badgeVariant ? { badgeVariant: product.badgeVariant } : {}),
      image: clampStr(product.image, 1024),
      sizeOptions: product.sizeOptions.slice(0, 10),
      colorOptions: product.colorOptions.slice(0, 10),
      defaultSize: clampStr(product.defaultSize, 32),
      defaultColor: clampStr(product.defaultColor, 40),
      shippingNote: clampStr(product.shippingNote, 120),
      discoverTags: product.discoverTags.slice(0, 6),
      collectionIds: product.collectionIds.slice(0, 10),
      inDiscoverDrops: Boolean(product.inDiscoverDrops),
      inTrendingToday: Boolean(product.inTrendingToday),
      inShopGrid: Boolean(product.inShopGrid),
      inCompleteLook: Boolean(product.inCompleteLook),
      specs: {
        material: clampStr(product.specs.material, 120),
        colorway: clampStr(product.specs.colorway, 120),
        fit: clampStr(product.specs.fit, 120),
        care: clampStr(product.specs.care, 120),
        origin: clampStr(product.specs.origin, 120),
      },
      craftsmanshipSummary: clampStr(product.craftsmanshipSummary, 1000),
      craftsmanshipHighlights: product.craftsmanshipHighlights.slice(0, 6),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminDeleteProduct(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminFetchAllOrders(): Promise<Order[]> {
  const path = 'orders';
  try {
    const snap = await getDocs(query(collection(db, 'orders'), limit(50)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || ''),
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
          paymentReference: typeof data.paymentReference === 'string' ? data.paymentReference : undefined,
          paymentStatus:
            data.paymentStatus === 'paid' ||
            data.paymentStatus === 'pending' ||
            data.paymentStatus === 'failed'
              ? (data.paymentStatus as Order['paymentStatus'])
              : undefined,
          paymentChannel: typeof data.paymentChannel === 'string' ? data.paymentChannel : undefined,
          promoCode: typeof data.promoCode === 'string' ? data.promoCode : undefined,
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
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateOrderFulfillment(
  order: Order,
  status: OrderStatus,
  trackingNumber: string
): Promise<void> {
  const path = `orders/${order.id}`;
  try {
    await updateDoc(doc(db, 'orders', order.id), {
      status,
      trackingNumber: clampStr(trackingNumber, 60),
      updatedAt: serverTimestamp(),
    });
    if (order.userId) {
      await createUserNotification(order.userId, {
        title: `Order ${order.id} is ${status}`,
        body: `Your order (${order.itemsSummary}) status is now "${status}". Tracking: ${trackingNumber}`,
        kind: 'order',
        orderId: order.id,
        targetScreen: 'profile',
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminFetchAllUsers(): Promise<UserProfileDoc[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(50)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid || d.id),
        displayName: String(data.displayName || 'Aura Member'),
        email: String(data.email || ''),
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : undefined,
        currency: (data.currency as CurrencyCode) || 'USD',
        pushNotifications: Boolean(data.pushNotifications),
        emailNotifications: Boolean(data.emailNotifications ?? true),
        biometricSignIn: false,
        signatureRequired: Boolean(data.signatureRequired),
        deliveryInstructions: String(data.deliveryInstructions || ''),
        defaultAddressId: String(data.defaultAddressId || ''),
        points: Number(data.points || 0),
        annualSpend: Number(data.annualSpend || 0),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminFetchAllSupportTickets(): Promise<SupportTicket[]> {
  const path = 'supportTickets';
  try {
    const snap = await getDocs(query(collection(db, 'supportTickets'), limit(50)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          userId: String(data.userId || ''),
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
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminFetchAllPromoCodes(): Promise<PromoCode[]> {
  const path = 'promoCodes';
  try {
    const snap = await getDocs(query(collection(db, 'promoCodes'), limit(30)));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        code: String(data.code || d.id),
        type: (data.type as 'percent' | 'fixed') || 'percent',
        value: Number(data.value || 0),
        active: Boolean(data.active),
        description: String(data.description || ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminSavePromoCode(promo: Omit<PromoCode, 'id'>): Promise<void> {
  const code = promo.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  if (code.length < 3) throw new Error('Promo code must be at least 3 alphanumeric characters.');
  const path = `promoCodes/${code}`;
  try {
    await setDoc(doc(db, 'promoCodes', code), {
      code,
      type: promo.type,
      value: Math.min(1000, Math.max(1, Number(promo.value))),
      active: Boolean(promo.active),
      description: clampStr(promo.description, 160),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
