import { useState } from 'react';
import { useAura } from '../context/AuraContext';
import { openCookiePreferences } from './CookieConsent';
import { openLegalDocument } from './LegalDocumentModal';
import { subscribeNewsletter } from '../lib/auraService';

const FAQ_ITEMS = [
  {
    q: 'How long does delivery take?',
    a: 'Standard delivery arrives in 2–4 business days with real-time tracking updates. Express Overnight and Carbon-Neutral Courier options are also available at checkout.',
  },
  {
    q: 'Which currencies and payment methods are supported?',
    a: 'You can switch effortlessly between USD ($), EUR (€), GBP (£), and NGN (₦) in Settings, and pay securely through Paystack using cards, bank transfer, or mobile wallets.',
  },
  {
    q: 'How do promo codes and Aura Gold work?',
    a: 'Use code AURA10 in your bag for 10% off. Members also earn loyalty points on every order—reaching 500 points unlocks Aura Gold for an automatic 5% member perk.',
  },
  {
    q: 'What is your return & exchange policy?',
    a: 'Unworn items with original tags attached can be returned or exchanged within 14 days of delivery. Open a support request from your order details anytime.',
  },
  {
    q: 'How can I track an order I already placed?',
    a: 'Open Profile → Orders to view your 4-stage live progress bar (Confirmed, Preparing, Shipped, Delivered) and courier tracking number.',
  },
];

export function StorefrontFooter() {
  const { user, profile, updateProfile, navigateTo, showToast } = useAura();
  const [emailInput, setEmailInput] = useState(user?.email || '');
  const [subscribed, setSubscribed] = useState(() => {
    try {
      return Boolean(localStorage.getItem('aura_vip_subscriber_email'));
    } catch {
      return false;
    }
  });
  const [showFaqModal, setShowFaqModal] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = emailInput.trim();
    if (!cleaned || !cleaned.includes('@')) {
      showToast('Please enter a valid email address');
      return;
    }
    try {
      await subscribeNewsletter(cleaned);
      localStorage.setItem('aura_vip_subscriber_email', cleaned);
    } catch {
      showToast('Could not subscribe right now — please try again');
      return;
    }
    if (user && profile && !profile.emailNotifications) {
      await updateProfile({ emailNotifications: true });
    }
    setSubscribed(true);
    showToast('Welcome to the Aura VIP Drop List');
  };

  return (
    <>
      <footer
        aria-label="Storefront footer"
        className="mt-gutter-md rounded-xl border border-line bg-surface p-gutter-xl flex flex-col gap-gutter-lg"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-start">
          {/* Brand + Newsletter */}
          <div className="md:col-span-6 flex flex-col gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm">
              <img
                src="/assets/aistudio/Aura_Collections_Gold_Monogram_Logo_a081be99.png"
                alt="Aura Collections"
                className="w-8 h-8 rounded-full object-cover bg-inverse ring-1 ring-line"
              />
              <div>
                <h2 className="font-title text-title-md text-ink">Join the VIP Drop List</h2>
                <p className="text-body-sm text-ink-2">
                  Early access to new drops, restocks &amp; seasonal markdowns.
                </p>
              </div>
            </div>

            {subscribed ? (
              <div className="rounded-lg bg-primary-soft/60 border border-primary/25 px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-primary">
                  Subscribed to Aura VIP Drops
                </span>
                <button
                  type="button"
                  onClick={() => setSubscribed(false)}
                  className="text-body-sm text-ink-2 hover:text-ink underline cursor-pointer"
                >
                  Change email
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubscribe} className="flex items-center gap-gutter-xs">
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="Enter your email for drop alerts"
                  aria-label="Email for VIP drop alerts"
                  className="flex-1 min-w-0 rounded-full bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink placeholder:text-ink-2 focus:outline-none focus:border-primary focus:bg-surface"
                  required
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
                >
                  Subscribe
                </button>
              </form>
            )}
          </div>

          {/* Quick Care & Store Policies */}
          <div className="md:col-span-6 grid grid-cols-2 gap-gutter-md text-body-sm">
            <div className="flex flex-col gap-gutter-xs items-start">
              <span className="font-label text-label-sm uppercase tracking-wider text-ink-2">
                Customer Care
              </span>
              <button
                type="button"
                onClick={() => navigateTo('profile')}
                className="text-ink hover:text-primary transition-colors cursor-pointer"
              >
                Track Your Order
              </button>
              <button
                type="button"
                onClick={() => setShowFaqModal(true)}
                className="text-ink hover:text-primary transition-colors cursor-pointer"
              >
                FAQ &amp; Sizing Help
              </button>
              <button
                type="button"
                onClick={() => navigateTo('shop')}
                className="text-ink hover:text-primary transition-colors cursor-pointer"
              >
                Browse Full Collection
              </button>
            </div>

            <div className="flex flex-col gap-gutter-xs items-start">
              <span className="font-label text-label-sm uppercase tracking-wider text-ink-2">
                Policies &amp; Legal
              </span>
              <button
                type="button"
                onClick={() => openLegalDocument('privacy')}
                className="text-ink hover:text-primary transition-colors cursor-pointer"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => openLegalDocument('terms')}
                className="text-ink hover:text-primary transition-colors cursor-pointer"
              >
                Terms of Service
              </button>
              <button
                type="button"
                onClick={() => openLegalDocument('shipping')}
                className="text-ink hover:text-primary transition-colors cursor-pointer"
              >
                Shipping &amp; Dispatch
              </button>
              <button
                type="button"
                onClick={() => openLegalDocument('returns')}
                className="text-ink hover:text-primary transition-colors cursor-pointer"
              >
                Returns &amp; Exchanges
              </button>
              <button
                type="button"
                onClick={() => openCookiePreferences()}
                className="text-ink-2 hover:text-primary transition-colors cursor-pointer"
              >
                Cookie Preferences
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-line pt-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm text-body-sm text-ink-2">
          <span>&copy; {new Date().getFullYear()} Aura Collections. All rights reserved.</span>
          <div className="flex flex-wrap items-center gap-gutter-md">
            <button
              type="button"
              onClick={() => openLegalDocument('privacy')}
              className="hover:text-primary underline-offset-2 hover:underline cursor-pointer"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => openLegalDocument('terms')}
              className="hover:text-primary underline-offset-2 hover:underline cursor-pointer"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => openCookiePreferences()}
              className="hover:text-primary underline-offset-2 hover:underline cursor-pointer"
            >
              Cookie Preferences
            </button>
          </div>
        </div>
      </footer>

      {/* FAQ Accordion Modal */}
      {showFaqModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="faq-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-gutter-lg"
          onClick={() => setShowFaqModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-md max-h-[85vh] overflow-y-auto shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-gutter-md">
              <h3 id="faq-modal-title" className="font-headline text-headline-md text-ink">
                Frequently Asked Questions
              </h3>
              <button
                type="button"
                aria-label="Close FAQ"
                onClick={() => setShowFaqModal(false)}
                className="w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <li key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full text-left px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm hover:bg-surface-2 transition-colors cursor-pointer"
                    >
                      <span className="font-title text-title-md text-ink">{item.q}</span>
                      <span
                        className="material-symbols-outlined text-[20px] text-ink-2 shrink-0"
                        aria-hidden="true"
                      >
                        {isOpen ? 'expand_less' : 'expand_more'}
                      </span>
                    </button>
                    {isOpen && (
                      <p className="px-gutter-lg pb-gutter-md text-body-sm text-ink-2 leading-relaxed">
                        {item.a}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
