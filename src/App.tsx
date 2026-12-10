import { BottomTabBar } from './components/BottomTabBar';
import { CookieConsent } from './components/CookieConsent';
import { EntryDropPopup } from './components/EntryDropPopup';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LegalDocumentModal } from './components/LegalDocumentModal';
import { SeoManager } from './components/SeoManager';
import { AuraProvider, useAura } from './context/AuraContext';
import { AdminDashboardScreen } from './screens/AdminDashboardScreen';
import { CartScreen } from './screens/CartScreen';
import { CheckoutScreen } from './screens/CheckoutScreen';
import { DiscoverScreen } from './screens/DiscoverScreen';
import { ProductDetailsScreen } from './screens/ProductDetailsScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ShopScreen } from './screens/ShopScreen';

function AuraShell() {
  const { screen, toastMessage } = useAura();

  return (
    <div className="min-h-screen bg-background text-ink font-body">
      <SeoManager />
      {screen === 'discover' && <DiscoverScreen />}
      {screen === 'shop' && <ShopScreen />}
      {screen === 'product' && <ProductDetailsScreen />}
      {screen === 'cart' && <CartScreen />}
      {screen === 'checkout' && <CheckoutScreen />}
      {screen === 'profile' && <ProfileScreen />}
      {screen === 'settings' && <SettingsScreen />}
      {screen === 'admin' && <AdminDashboardScreen />}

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
