import { lazy, Suspense } from 'react';
import { BottomTabBar } from './components/BottomTabBar';
import { CookieConsent } from './components/CookieConsent';
import { EntryDropPopup } from './components/EntryDropPopup';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LegalDocumentModal } from './components/LegalDocumentModal';
import { SeoManager } from './components/SeoManager';
import { AuraProvider, useAura } from './context/AuraContext';
const AdminDashboardScreen = lazy(() =>
  import('./screens/AdminDashboardScreen').then((m) => ({ default: m.AdminDashboardScreen }))
);
const CartScreen = lazy(() =>
  import('./screens/CartScreen').then((m) => ({ default: m.CartScreen }))
);
const CheckoutScreen = lazy(() =>
  import('./screens/CheckoutScreen').then((m) => ({ default: m.CheckoutScreen }))
);
const DiscoverScreen = lazy(() =>
  import('./screens/DiscoverScreen').then((m) => ({ default: m.DiscoverScreen }))
);
const ProductDetailsScreen = lazy(() =>
  import('./screens/ProductDetailsScreen').then((m) => ({ default: m.ProductDetailsScreen }))
);
const ProfileScreen = lazy(() =>
  import('./screens/ProfileScreen').then((m) => ({ default: m.ProfileScreen }))
);
const SettingsScreen = lazy(() =>
  import('./screens/SettingsScreen').then((m) => ({ default: m.SettingsScreen }))
);
const ShopScreen = lazy(() =>
  import('./screens/ShopScreen').then((m) => ({ default: m.ShopScreen }))
);
const NotFoundScreen = lazy(() =>
  import('./screens/NotFoundScreen').then((m) => ({ default: m.NotFoundScreen }))
);

function AuraShell() {
  const { screen, toastMessage } = useAura();

  return (
    <div className="min-h-screen bg-background text-ink font-body">
      <SeoManager />
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center" role="status" aria-label="Loading">
            <span className="font-label text-label-md text-ink-2 tracking-widest uppercase">Aura</span>
          </div>
        }
      >
      {screen === 'discover' && <DiscoverScreen />}
      {screen === 'shop' && <ShopScreen />}
      {screen === 'product' && <ProductDetailsScreen />}
      {screen === 'cart' && <CartScreen />}
      {screen === 'checkout' && <CheckoutScreen />}
      {screen === 'profile' && <ProfileScreen />}
      {screen === 'settings' && <SettingsScreen />}
      {screen === 'admin' && <AdminDashboardScreen />}
      {screen === 'notfound' && <NotFoundScreen />}
      </Suspense>

      {screen !== 'checkout' && <BottomTabBar />}
      <CookieConsent />
      <LegalDocumentModal />
      <EntryDropPopup />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 rounded-full bg-inverse text-on-inverse px-gutter-lg py-gutter-sm font-label text-label-md shadow-md whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuraProvider>
        <AuraShell />
      </AuraProvider>
    </ErrorBoundary>
  );
}
