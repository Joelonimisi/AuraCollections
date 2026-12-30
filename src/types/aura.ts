export type ScreenName =
  | 'discover'
  | 'shop'
  | 'product'
  | 'cart'
  | 'checkout'
  | 'profile'
  | 'settings'
  | 'admin'
  | 'notfound';

export type NotificationTargetScreen = Exclude<ScreenName, 'admin' | 'notfound'>;

export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'NGN';

export type ProductCategory =
  | 'Ready-to-Wear'
  | 'Leather Goods'
  | 'Footwear'
  | 'Cashmere'
  | 'Jewelry'
  | 'Home Decor'
  | 'Fragrance';

export interface ProductSpec {
  material: string;
  colorway: string;
  fit: string;
  care: string;
  origin: string;
}

export interface Product {
  id: string;
  title: string;
  subtitle: string;
  category: ProductCategory;
  price: number;
  compareAtPrice?: number;
  stockCount: number;
  ratingAvg: number;
  reviewsCount: number;
  wishlistCount: number;
  badge?: string;
  badgeVariant?: 'primary' | 'surface' | 'primary-soft';
  image: string;
  sizeOptions: string[];
  colorOptions: string[];
  defaultSize: string;
  defaultColor: string;
  shippingNote: string;
  discoverTags: string[];
  collectionIds: string[];
  inDiscoverDrops: boolean;
  inTrendingToday: boolean;
  inShopGrid: boolean;
  inCompleteLook: boolean;
  specs: ProductSpec;
  craftsmanshipSummary: string;
  craftsmanshipHighlights: string[];
  updatedAt?: unknown;
}

export interface ProductReview {
  id: string;
  productId: string;
  userId: string;
  authorName: string;
  rating: number;
  comment: string;
  createdAtMs: number;
}

export interface Collection {
  id: string;
  title: string;
  subtitle: string;
  piecesCount: number;
  priceLabel?: string;
  badge?: string;
  badgeVariant?: 'primary' | 'surface';
  image: string;
  variant: 'discover' | 'shop';
}

export interface PromoCode {
  id: string;
  code: string;
  type: 'percent' | 'fixed';
  value: number;
  active: boolean;
  description: string;
  expiresAtMs?: number | null;
  usageLimit?: number | null;
  perUserLimit?: number | null;
  usedCount?: number;
  minSubtotal?: number | null;
}

export interface CartItem {
  /** Composite variant key (productId__size__color); legacy docs use productId. */
  id?: string;
  productId: string;
  title: string;
  metaLine: string;
  variantSummary: string;
  size: string;
  color: string;
  price: number;
  quantity: number;
  image: string;
}

export type OrderStatus = 'confirmed' | 'preparing' | 'shipped' | 'delivered' | 'cancelled';

export interface OrderItemLine {
  productId: string;
  title: string;
  variantSummary: string;
  price: number;
  quantity: number;
}

export interface Order {
  id: string;
  userId: string;
  customerEmail: string;
  customerName: string;
  items: OrderItemLine[];
  itemsSummary: string;
  subtotal: number;
  shippingCost: number;
  discount: number;
  tax: number;
  total: number;
  currency?: CurrencyCode;
  exchangeRate?: number;
  chargedTotal?: number;
  paymentProvider?: 'paystack';
  paymentReference?: string;
  paymentStatus?: 'paid' | 'pending' | 'failed';
  paymentChannel?: string;
  promoCode?: string;
  customerPhone?: string;
  country?: string;
  earnedPoints?: number;
  restocked?: boolean;
  refundStatus?: 'none' | 'pending' | 'refunded' | 'failed';
  deliveryOptionId: 'standard' | 'overnight' | 'green';
  deliveryMethod: string;
  eta: string;
  addressSummary: string;
  status: OrderStatus;
  trackingNumber: string;
  createdAtMs: number;
}

export interface WishlistEntry {
  id: string;
  productId: string;
  title: string;
  subtitle: string;
  price: number;
}

export interface ActivityEvent {
  id: string;
  actor: string;
  action: string;
  dotColor: 'primary' | 'secondary' | 'tertiary';
  createdAtMs: number;
}

export interface UserNotification {
  id: string;
  title: string;
  body: string;
  kind: 'order' | 'promo' | 'support' | 'system';
  read: boolean;
  orderId?: string;
  targetScreen?: NotificationTargetScreen;
  targetProductId?: string;
  targetCategory?: string;
  createdAtMs: number;
}

export interface DeliveryOption {
  id: 'standard' | 'overnight' | 'green';
  label: string;
  price: number;
  etaText: string;
}

export interface ShippingAddress {
  id: string;
  fullName: string;
  street: string;
  unit: string;
  city: string;
  state: string;
  postalCode: string;
  phone: string;
  country: string;
}

export interface UserProfileDoc {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  currency: CurrencyCode;
  pushNotifications: boolean;
  emailNotifications: boolean;
  biometricSignIn: boolean;
  signatureRequired: boolean;
  deliveryInstructions: string;
  defaultAddressId: string;
  points: number;
  annualSpend: number;
}

export type SupportCategory =
  | 'Order Issue'
  | 'Shipping & Delivery'
  | 'Returns & Exchanges'
  | 'Product Question'
  | 'Account & Billing';

export type SupportTicketStatus = 'open' | 'in_progress' | 'resolved';

export interface SupportTicket {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  orderId?: string;
  category: SupportCategory;
  subject: string;
  description: string;
  status: SupportTicketStatus;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SupportMessage {
  id: string;
  ticketId: string;
  senderId: string;
  senderName: string;
  senderRole: 'customer' | 'support';
  body: string;
  createdAtMs: number;
}

export interface StorageMediaAsset {
  fullPath: string;
  name: string;
  url: string;
  previewUrl?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
}
