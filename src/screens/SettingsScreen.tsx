import { useEffect, useState } from 'react';
import { AuthCard } from '../components/AuthCard';
import {
  CONSENT_CHANGED_EVENT,
  CookieConsentState,
  getCookieConsentSummary,
  openCookiePreferences,
  readCookieConsent,
} from '../components/CookieConsent';
import { SupportCenterModal } from '../components/SupportCenterModal';
import { TopAppBar } from '../components/TopAppBar';
import { useAura } from '../context/AuraContext';
import { CurrencyCode } from '../types/aura';
import { NIGERIAN_STATES } from '../data/nigeria';

export function SettingsScreen() {
  const {
    authReady,
    user,
    isAdmin,
    profile,
    updateProfile,
    togglePushNotifications,
    notificationPermission,
    resendVerificationEmail,
    signOut,
    changePassword,
    deleteAccount,
    points,
    annualSpend,
    orders,
    wishlist,
    currency,
    currencyLabel,
    addresses,
    defaultAddress,
    saveAddress,
    removeAddress,
    supportTickets,
    searchQuery,
    navigateTo,
    formatPrice,
    showToast,
  } = useAura();

  const [modalMode, setModalMode] = useState<'currency' | 'address' | 'instructions' | 'name' | null>(null);
  const [instructionsDraft, setInstructionsDraft] = useState('');
  const [nameDraft, setNameDraft] = useState('');
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [cookieConsent, setCookieConsent] = useState<CookieConsentState | null>(() =>
    readCookieConsent()
  );

  useEffect(() => {
    const syncConsent = () => setCookieConsent(readCookieConsent());
    window.addEventListener(CONSENT_CHANGED_EVENT, syncConsent);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, syncConsent);
  }, []);

  const [newFullName, setNewFullName] = useState('');
  const [newStreet, setNewStreet] = useState('');
  const [newUnit, setNewUnit] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newState, setNewState] = useState('Lagos');
  const [newPhone, setNewPhone] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [accountMsg, setAccountMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const hasPasswordProvider = user?.providerData.some((p) => p.providerId === 'password');
  const [newPostal, setNewPostal] = useState('');

  const q = searchQuery.trim().toLowerCase();
  const matches = (label: string, desc: string) =>
    !q || label.toLowerCase().includes(q) || desc.toLowerCase().includes(q);

  const isGoldMember = points >= 500 || annualSpend >= 1000;
  const displayName = profile?.displayName || user?.displayName || 'Aura Member';

  const handleToggle = async (
    key: 'emailNotifications' | 'signatureRequired',
    label: string
  ) => {
    if (!profile) return;
    const nextVal = !profile[key];
    await updateProfile({ [key]: nextVal });
    showToast(`${label} ${nextVal ? 'enabled' : 'disabled'}`);
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStreet.trim() || !newCity.trim() || !newPostal.trim()) return;
    await saveAddress({
      fullName: (newFullName || displayName).trim(),
      street: newStreet.trim(),
      unit: newUnit.trim(),
      city: newCity.trim(),
      state: newState,
      postalCode: newPostal.trim(),
      phone: newPhone.trim(),
      country: 'Nigeria',
    });
    setNewFullName('');
    setNewStreet('');
    setNewUnit('');
    setNewCity('');
    setNewPostal('');
    setNewPhone('');
    setModalMode(null);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <TopAppBar searchPlaceholder="Search Settings" />
        <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl">
          <div className="h-44 rounded-lg border border-line bg-surface-2 animate-pulse" />
        </main>
      </div>
    );
  }

  if (!user || !profile) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <TopAppBar searchPlaceholder="Search Settings" />
        <main className="flex-1 max-w-xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl pb-28 flex flex-col gap-section">
          <AuthCard
            title="Account & Delivery Settings"
            subtitle="Sign in with Google or email & password to configure currency, notifications, saved addresses, and support preferences."
          />
          <button
            type="button"
            onClick={openCookiePreferences}
            className="w-full rounded-lg border border-line bg-surface px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md hover:bg-surface-2 transition-colors cursor-pointer"
          >
            <div className="flex flex-col gap-0.5 text-left">
              <span className="font-title text-title-md text-ink">Cookie Preferences</span>
              <span className="text-body-sm text-ink-2">
                {getCookieConsentSummary(cookieConsent)}
              </span>
            </div>
            <span className="material-symbols-outlined text-[20px] text-ink-2" aria-hidden="true">
              chevron_right
            </span>
          </button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <TopAppBar searchPlaceholder="Search Settings" />

      <main className="flex-1 max-w-5xl w-full mx-auto px-gutter-lg sm:px-gutter-xl py-gutter-xl pb-28 flex flex-col gap-section">
        {/* 1. Detail Header */}
        <section
          aria-labelledby="settings-account-name"
          className="rounded-lg border border-line bg-surface p-gutter-xl flex flex-col gap-gutter-lg"
        >
          <div className="flex flex-wrap items-start justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h1 id="settings-account-name" className="font-headline text-headline-lg text-ink">
                {displayName}
              </h1>
              <p className="text-body-sm text-ink-2">{user.email}</p>
              <span className="self-start rounded-full bg-primary-soft text-primary px-gutter-md py-0.5 font-label text-label-md">
                {isGoldMember ? 'Aura Gold Member' : 'Aura Member'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setNameDraft(displayName);
                setModalMode('name');
              }}
              className="rounded-full bg-surface text-ink border border-line px-gutter-lg py-gutter-sm font-label text-label-md hover:bg-surface-2 cursor-pointer"
            >
              Edit Name
            </button>
          </div>

          {!user.emailVerified && (
            <div className="rounded-md border border-primary/30 bg-primary-soft/50 px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-sm">
              <span className="text-body-sm text-ink">
                Email not yet verified ({user.email}).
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
              <span className="font-title text-title-lg text-primary tabular-nums">
                {points.toLocaleString('en-US')}
              </span>
              <span className="text-body-sm text-ink-2">Points</span>
            </div>
            <div className="flex flex-col items-center gap-gutter-xs border-x border-line">
              <span className="font-title text-title-lg text-ink tabular-nums">
                {orders.length}
              </span>
              <span className="text-body-sm text-ink-2">Orders</span>
            </div>
            <div className="flex flex-col items-center gap-gutter-xs">
              <span className="font-title text-title-lg text-ink tabular-nums">
                {wishlist.length}
              </span>
              <span className="text-body-sm text-ink-2">Wishlist</span>
            </div>
          </div>
        </section>

        {/* 2. Settings Group: Preferences */}
        <section aria-labelledby="preferences-group-heading" className="flex flex-col gap-gutter-md">
          <h2 id="preferences-group-heading" className="font-headline text-headline-md text-ink">
            Preferences
          </h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {matches('Push Notifications', 'Receive flash sale alerts and order updates') && (
              <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
                <div className="flex flex-col gap-0.5">
                  <span className="font-title text-title-md text-ink">Push Notifications</span>
                  <span className="text-body-sm text-ink-2">
                    {notificationPermission === 'denied'
                      ? 'Browser permission blocked — allow notifications in site settings'
                      : 'Receive live browser and in-app alerts for drops and order updates'}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={profile.pushNotifications}
                  aria-label="Toggle Push Notifications"
                  onClick={() => togglePushNotifications(!profile.pushNotifications)}
                  className={`inline-flex items-center w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors duration-state-change cursor-pointer ${
                    profile.pushNotifications
                      ? 'bg-primary'
                      : 'bg-surface-2 border border-line'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full transition-transform duration-state-change ${
                      profile.pushNotifications
                        ? 'bg-on-primary translate-x-5'
                        : 'bg-ink-2 translate-x-0'
                    }`}
                  />
                </button>
              </li>
            )}

            {matches('Email Notifications', 'Receive order receipts, shipping alerts, and capsule previews') && (
              <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
                <div className="flex flex-col gap-0.5">
                  <span className="font-title text-title-md text-ink">Email Notifications</span>
                  <span className="text-body-sm text-ink-2">
                    Preference saved — email sending is coming soon; order updates appear in-app for now
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={profile.emailNotifications}
                  aria-label="Toggle Email Notifications"
                  onClick={() => handleToggle('emailNotifications', 'Email notifications')}
                  className={`inline-flex items-center w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors duration-state-change cursor-pointer ${
                    profile.emailNotifications
                      ? 'bg-primary'
                      : 'bg-surface-2 border border-line'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full transition-transform duration-state-change ${
                      profile.emailNotifications
                        ? 'bg-on-primary translate-x-5'
                        : 'bg-ink-2 translate-x-0'
                    }`}
                  />
                </button>
              </li>
            )}

            {matches('Currency', 'Default pricing and checkout currency') && (
              <li>
                <button
                  type="button"
                  onClick={() => setModalMode('currency')}
                  className="w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="font-title text-title-md text-ink">Currency</span>
                    <span className="text-body-sm text-ink-2">
                      Default pricing and checkout currency
                    </span>
                  </div>
                  <div className="flex items-center gap-gutter-xs shrink-0">
                    <span className="font-label text-label-md text-ink-2">{currencyLabel}</span>
                    <span
                      className="material-symbols-outlined text-[20px] text-ink-2"
                      aria-hidden="true"
                    >
                      chevron_right
                    </span>
                  </div>
                </button>
              </li>
            )}

            {matches('Biometric Sign-In', 'Use passkey or biometric confirmation at checkout') && (
              <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md opacity-75">
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-gutter-sm">
                    <span className="font-title text-title-md text-ink">Biometric Sign-In</span>
                    <span className="rounded-full bg-surface-2 border border-line px-gutter-sm py-0.5 font-label text-label-sm text-ink-2">
                      Coming soon
                    </span>
                  </div>
                  <span className="text-body-sm text-ink-2">
                    Passkey and biometric checkout confirmation is currently disabled — coming soon
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  disabled
                  aria-disabled="true"
                  aria-checked={false}
                  aria-label="Biometric Sign-In coming soon"
                  className="inline-flex items-center w-11 h-6 rounded-full p-0.5 shrink-0 bg-surface-2 border border-line cursor-not-allowed opacity-60"
                >
                  <span className="w-5 h-5 rounded-full bg-ink-2/60 translate-x-0" />
                </button>
              </li>
            )}
          </ul>
        </section>

        {/* 3. Settings Group: Delivery */}
        <section aria-labelledby="delivery-group-heading" className="flex flex-col gap-gutter-md">
          <h2 id="delivery-group-heading" className="font-headline text-headline-md text-ink">
            Delivery
          </h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {matches('Default Address', 'Primary destination for express courier orders') && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setNewFullName(displayName);
                    setModalMode('address');
                  }}
                  className="w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-title text-title-md text-ink">Default Address</span>
                    <span className="text-body-sm text-ink-2">
                      Primary destination for express courier orders
                    </span>
                  </div>
                  <div className="flex items-center gap-gutter-xs shrink-0">
                    <span className="font-label text-label-md text-ink-2">
                      {defaultAddress ? defaultAddress.street : 'Add address'}
                    </span>
                    <span
                      className="material-symbols-outlined text-[20px] text-ink-2"
                      aria-hidden="true"
                    >
                      chevron_right
                    </span>
                  </div>
                </button>
              </li>
            )}

            {matches('Delivery Instructions', 'Gate codes and concierge notes for couriers') && (
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setInstructionsDraft(profile.deliveryInstructions);
                    setModalMode('instructions');
                  }}
                  className="w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="font-title text-title-md text-ink">
                      Delivery Instructions
                    </span>
                    <span className="text-body-sm text-ink-2">
                      Gate codes and concierge notes for couriers
                    </span>
                  </div>
                  <div className="flex items-center gap-gutter-xs shrink-0 max-w-[45%]">
                    <span className="font-label text-label-md text-ink-2 truncate">
                      {profile.deliveryInstructions || 'Add notes'}
                    </span>
                    <span
                      className="material-symbols-outlined text-[20px] text-ink-2 shrink-0"
                      aria-hidden="true"
                    >
                      chevron_right
                    </span>
                  </div>
                </button>
              </li>
            )}

            {matches('Signature Required', `Require a signature on packages over ${formatPrice(200, { decimals: 0 })}`) && (
              <li className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md">
                <div className="flex flex-col gap-0.5">
                  <span className="font-title text-title-md text-ink">Signature Required</span>
                  <span className="text-body-sm text-ink-2">
                    Require a signature on packages over {formatPrice(200, { decimals: 0 })}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={profile.signatureRequired}
                  aria-label="Toggle Signature Required"
                  onClick={() => handleToggle('signatureRequired', 'Signature requirement')}
                  className={`inline-flex items-center w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors duration-state-change cursor-pointer ${
                    profile.signatureRequired
                      ? 'bg-primary'
                      : 'bg-surface-2 border border-line'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full transition-transform duration-state-change ${
                      profile.signatureRequired
                        ? 'bg-on-primary translate-x-5'
                        : 'bg-ink-2 translate-x-0'
                    }`}
                  />
                </button>
              </li>
            )}
          </ul>
        </section>

        {/* 4. Support & Account */}
        <section aria-labelledby="support-account-heading" className="flex flex-col gap-gutter-md">
          <h2 id="support-account-heading" className="font-headline text-headline-md text-ink">
            Support &amp; Account
          </h2>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            <li>
              <button
                type="button"
                onClick={() => setShowSupportModal(true)}
                className="w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="font-title text-title-md text-ink">Customer Support</span>
                  <span className="text-body-sm text-ink-2">
                    Order assistance, returns, and direct concierge replies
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

            {matches('Cookie Preferences', 'Manage privacy, personalization, and analytics cookies') && (
              <li>
                <button
                  type="button"
                  onClick={openCookiePreferences}
                  className="w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="font-title text-title-md text-ink">Cookie Preferences</span>
                    <span className="text-body-sm text-ink-2">
                      Manage privacy, personalization, and analytics cookies
                    </span>
                  </div>
                  <div className="flex items-center gap-gutter-xs shrink-0">
                    <span className="font-label text-label-md text-ink-2">
                      {getCookieConsentSummary(cookieConsent)}
                    </span>
                    <span className="material-symbols-outlined text-[20px] text-ink-2" aria-hidden="true">
                      chevron_right
                    </span>
                  </div>
                </button>
              </li>
            )}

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
                      Catalog CRUD, Media Library assets, fulfillment, users, and support desk
                    </span>
                  </div>
                  <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">
                    admin_panel_settings
                  </span>
                </button>
              </li>
            )}

            <li className="px-gutter-lg py-gutter-md flex flex-col gap-gutter-sm">
              <span className="font-title text-title-md text-ink">Account Security</span>
              {hasPasswordProvider ? (
                <>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    autoComplete="current-password"
                    aria-label="Current password"
                    className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                  />
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (8+ characters)"
                    autoComplete="new-password"
                    aria-label="New password"
                    className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                  />
                  <button
                    type="button"
                    disabled={accountBusy}
                    onClick={async () => {
                      setAccountBusy(true);
                      const res = await changePassword(currentPassword, newPassword);
                      setAccountMsg(res.message);
                      if (res.ok) { setCurrentPassword(''); setNewPassword(''); }
                      setAccountBusy(false);
                    }}
                    className="self-start rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    Change Password
                  </button>
                </>
              ) : (
                <span className="text-body-sm text-ink-2">
                  You sign in with Google, so there is no Aura password to change.
                </span>
              )}
              {accountMsg && <p className="text-body-sm text-ink-2">{accountMsg}</p>}
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="self-start font-label text-label-md text-danger hover:underline cursor-pointer"
                >
                  Delete my account
                </button>
              ) : (
                <div className="flex flex-col gap-gutter-xs">
                  <p className="text-body-sm text-danger">
                    This permanently deletes your profile, cart, wishlist, addresses, and
                    notifications. Past order records are kept for accounting. This cannot be undone.
                  </p>
                  <div className="flex gap-gutter-sm">
                    <button
                      type="button"
                      disabled={accountBusy}
                      onClick={async () => {
                        setAccountBusy(true);
                        const res = await deleteAccount(currentPassword);
                        setAccountMsg(res.message);
                        setAccountBusy(false);
                        if (res.ok) navigateTo('discover');
                      }}
                      className="rounded-full bg-danger text-white px-gutter-lg py-gutter-sm font-label text-label-md disabled:opacity-50 cursor-pointer"
                    >
                      Yes, delete my account
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-full border border-line px-gutter-lg py-gutter-sm font-label text-label-md text-ink cursor-pointer"
                    >
                      Keep my account
                    </button>
                  </div>
                </div>
              )}
            </li>

            <li>
              <button
                type="button"
                onClick={signOut}
                className="w-full text-left flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
              >
                <span className="font-title text-title-md text-danger">Sign Out</span>
                <span className="material-symbols-outlined text-[20px] text-danger" aria-hidden="true">
                  logout
                </span>
              </button>
            </li>
          </ul>
        </section>
      </main>

      {/* Edit Display Name Modal */}
      {modalMode === 'name' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="name-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-gutter-lg"
          onClick={() => setModalMode(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="name-modal-title" className="font-headline text-headline-md text-ink">
              Edit Display Name
            </h3>
            <input
              type="text"
              maxLength={80}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="w-full rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
            />
            <div className="flex justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-full bg-surface text-ink border border-line px-gutter-lg py-gutter-sm font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!nameDraft.trim()) return;
                  await updateProfile({ displayName: nameDraft.trim() });
                  showToast('Display name updated');
                  setModalMode(null);
                }}
                className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Currency Modal */}
      {modalMode === 'currency' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="currency-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-gutter-lg"
          onClick={() => setModalMode(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="currency-modal-title" className="font-headline text-headline-md text-ink">
              Select Currency
            </h3>
            <div className="flex flex-col gap-gutter-sm">
              {(
                [
                  { code: 'USD', label: 'USD ($) — US Dollar' },
                  { code: 'NGN', label: 'NGN (₦) — Nigerian Naira' },
                  { code: 'EUR', label: 'EUR (€) — Euro' },
                  { code: 'GBP', label: 'GBP (£) — British Pound' },
                ] as { code: CurrencyCode; label: string }[]
              ).map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={async () => {
                    await updateProfile({ currency: item.code });
                    showToast(`Currency updated to ${item.code}`);
                    setModalMode(null);
                  }}
                  className={`flex items-center justify-between rounded-lg px-gutter-lg py-gutter-md border text-left cursor-pointer ${
                    currency === item.code
                      ? 'border-2 border-primary bg-primary-soft/40 font-label text-primary'
                      : 'border-line bg-surface text-ink hover:border-primary'
                  }`}
                >
                  <span>{item.label}</span>
                  {currency === item.code && (
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      check
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Default Address Modal */}
      {modalMode === 'address' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="address-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-gutter-lg"
          onClick={() => setModalMode(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-md max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 id="address-modal-title" className="font-headline text-headline-md text-ink">
                Saved Addresses
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setModalMode(null)}
                className="w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {addresses.length > 0 && (
              <div className="flex flex-col gap-gutter-sm">
                {addresses.map((addr) => {
                  const isSelected = addr.id === defaultAddress?.id;
                  return (
                    <div
                      key={addr.id}
                      className={`rounded-lg p-gutter-md border flex items-center justify-between gap-gutter-sm ${
                        isSelected
                          ? 'border-2 border-primary bg-primary-soft/40'
                          : 'border-line bg-surface'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          await updateProfile({ defaultAddressId: addr.id });
                          showToast(`Default address set to ${addr.street}`);
                          setModalMode(null);
                        }}
                        className="text-left flex-1 cursor-pointer"
                      >
                        <p className="font-title text-title-md text-ink">{addr.street}</p>
                        <p className="text-body-sm text-ink-2">
                          {addr.fullName} · {addr.unit ? `${addr.unit}, ` : ''}
                          {addr.city}, {addr.state} {addr.postalCode}
                        </p>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${addr.street}`}
                        onClick={() => removeAddress(addr.id)}
                        className="text-body-sm text-danger hover:underline cursor-pointer shrink-0"
                      >
                        Delete
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <form
              onSubmit={handleAddAddress}
              className="border-t border-line pt-gutter-md flex flex-col gap-gutter-sm"
            >
              <span className="font-label text-label-md text-ink">Add New Address</span>
              <input
                type="text"
                placeholder="Recipient Name"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                required
              />
              <input
                type="text"
                placeholder="Street Address"
                value={newStreet}
                onChange={(e) => setNewStreet(e.target.value)}
                className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                required
              />
              <div className="grid grid-cols-2 gap-gutter-sm">
                <input
                  type="text"
                  placeholder="Unit (optional)"
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                />
                <input
                  type="text"
                  placeholder="City"
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-gutter-sm">
                <select
                  value={newState}
                  onChange={(e) => setNewState(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                >
                  {NIGERIAN_STATES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                  <option value="International">International / Other</option>
                </select>
                <input
                  type="text"
                  placeholder="Postal Code"
                  value={newPostal}
                  onChange={(e) => setNewPostal(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                  required
                />
              </div>
              <input
                type="tel"
                placeholder="Phone (0803 123 4567)"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
              />
              <button
                type="submit"
                className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
              >
                Save New Address
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Delivery Instructions Modal */}
      {modalMode === 'instructions' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="instructions-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-gutter-lg"
          onClick={() => setModalMode(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-md"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="instructions-modal-title" className="font-headline text-headline-md text-ink">
              Delivery Instructions
            </h3>
            <textarea
              rows={3}
              maxLength={240}
              value={instructionsDraft}
              onChange={(e) => setInstructionsDraft(e.target.value)}
              placeholder="Gate codes, concierge notes, or safe drop-off instructions"
              className="w-full rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink focus:outline-none focus:border-primary focus:bg-surface"
            />
            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-full bg-surface text-ink border border-line px-gutter-lg py-gutter-sm font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await updateProfile({
                    deliveryInstructions: instructionsDraft.trim(),
                  });
                  showToast('Delivery instructions updated');
                  setModalMode(null);
                }}
                className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {showSupportModal && (
        <SupportCenterModal onClose={() => setShowSupportModal(false)} />
      )}
    </div>
  );
}
