import { useAura } from '../context/AuraContext';
import { ScreenName } from '../types/aura';
import { FancyCartIcon } from './FancyCartIcon';

const BASE_NAV_ITEMS: { id: ScreenName; label: string; icon: string }[] = [
  { id: 'discover', label: 'Discover', icon: 'explore' },
  { id: 'shop', label: 'Shop', icon: 'storefront' },
  { id: 'cart', label: 'Cart', icon: 'shopping_bag' },
  { id: 'profile', label: 'Profile', icon: 'person' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

export function BottomTabBar() {
  const { screen, navigateTo, cartCount, isAdmin } = useAura();
  const activeTab: ScreenName = screen === 'product' ? 'shop' : screen;

  const navItems = isAdmin
    ? [...BASE_NAV_ITEMS, { id: 'admin' as ScreenName, label: 'Admin', icon: 'admin_panel_settings' }]
    : BASE_NAV_ITEMS;

  return (
    <nav aria-label="Primary Navigation" className="fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line">
      <ul
        className={`max-w-5xl mx-auto grid h-16 items-center ${
          isAdmin ? 'grid-cols-6' : 'grid-cols-5'
        }`}
      >
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => navigateTo(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex flex-col items-center justify-center gap-0.5 py-gutter-xs transition-colors duration-state-change cursor-pointer ${
                  isActive ? 'text-primary' : 'text-ink-2 hover:text-ink'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  {item.id === 'cart' ? (
                    <FancyCartIcon size={22} filled={isActive} />
                  ) : (
                    <span
                      className={`material-symbols-outlined text-[22px] ${isActive ? 'filled' : ''}`}
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                  )}
                  {item.id === 'cart' && cartCount > 0 && !isActive && (
                    <span className="absolute -top-1 -right-2 min-w-3.5 h-3.5 px-1 rounded-full bg-primary text-on-primary text-[9px] font-label leading-none flex items-center justify-center tabular-nums">
                      {cartCount}
                    </span>
                  )}
                </span>
                <span className="font-label text-label-sm">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
