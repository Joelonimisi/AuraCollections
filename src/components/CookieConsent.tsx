import { useEffect, useState } from 'react';
import { useAura } from '../context/AuraContext';
import { openLegalDocument } from './LegalDocumentModal';

export interface CookieConsentState {
  necessary: true;
  preferences: boolean;
  analytics: boolean;
  updatedAt: number;
  version: 1;
}

const COOKIE_STORAGE_KEY = 'aura_cookie_consent_v1';
const OPEN_COOKIE_MODAL_EVENT = 'aura:open-cookie-preferences';
const CONSENT_CHANGED_EVENT = 'aura:cookie-consent-changed';

export function readCookieConsent(): CookieConsentState | null {
  try {
    const raw = window.localStorage.getItem(COOKIE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentState>;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.preferences !== 'boolean' ||
      typeof parsed.analytics !== 'boolean'
    ) {
      return null;
    }
    return {
      necessary: true,
      preferences: parsed.preferences,
      analytics: parsed.analytics,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      version: 1,
    };
  } catch {
    return null;
  }
}

function writeCookieConsent(next: CookieConsentState): void {
  try {
    window.localStorage.setItem(COOKIE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write failures in restricted browsing modes
  }
  window.dispatchEvent(new CustomEvent(CONSENT_CHANGED_EVENT, { detail: next }));
}

export function getCookieConsentSummary(consent: CookieConsentState | null): string {
  if (!consent) return 'Action needed';
  if (consent.preferences && consent.analytics) return 'All cookies accepted';
  if (consent.preferences) return 'Essential & personalization';
  if (consent.analytics) return 'Essential & analytics';
  return 'Essential only';
}

export function openCookiePreferences(): void {
  window.dispatchEvent(new CustomEvent(OPEN_COOKIE_MODAL_EVENT));
}

export { CONSENT_CHANGED_EVENT };

export function CookieConsent() {
  const { screen, showToast } = useAura();
  const [consent, setConsent] = useState<CookieConsentState | null>(() => readCookieConsent());
  const [showModal, setShowModal] = useState(false);

  const [draftPreferences, setDraftPreferences] = useState<boolean>(
    () => readCookieConsent()?.preferences ?? true
  );
  const [draftAnalytics, setDraftAnalytics] = useState<boolean>(
    () => readCookieConsent()?.analytics ?? false
  );

  useEffect(() => {
    const handleOpen = () => {
      const current = readCookieConsent();
      setDraftPreferences(current?.preferences ?? true);
      setDraftAnalytics(current?.analytics ?? false);
      setShowModal(true);
    };
    window.addEventListener(OPEN_COOKIE_MODAL_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_COOKIE_MODAL_EVENT, handleOpen);
  }, []);

  useEffect(() => {
    if (!showModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showModal]);

  const saveDecision = (preferences: boolean, analytics: boolean, toastText: string) => {
    const next: CookieConsentState = {
      necessary: true,
      preferences,
      analytics,
      updatedAt: Date.now(),
      version: 1,
    };
    writeCookieConsent(next);
    setConsent(next);
    setDraftPreferences(preferences);
    setDraftAnalytics(analytics);
    setShowModal(false);
    showToast(toastText);
  };

  const showBanner = !consent && !showModal;

  return (
    <>
      {showBanner && (
        <aside
          role="region"
          aria-label="Cookie consent"
          className={`fixed inset-x-0 z-40 px-gutter-md sm:px-gutter-lg pointer-events-none ${
            screen === 'checkout' ? 'bottom-4' : 'bottom-20'
          }`}
        >
          <div className="max-w-5xl mx-auto pointer-events-auto rounded-xl border border-line bg-surface shadow-xl p-gutter-lg sm:p-gutter-xl flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
            <div className="flex items-start gap-gutter-md min-w-0">
              <div className="w-10 h-10 rounded-full bg-primary-soft text-primary flex items-center justify-center shrink-0 mt-0.5">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  cookie
                </span>
              </div>
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-headline text-title-lg text-ink">
                  Your privacy &amp; cookies
                </h2>
                <p className="text-body-sm text-ink-2">
                  Aura uses essential cookies to keep your shopping bag, currency, and secure Paystack checkout working, plus optional cookies to personalize drops and measure performance.{' '}
                  <button
                    type="button"
                    onClick={() => openLegalDocument('privacy')}
                    className="font-label text-primary hover:underline cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-gutter-xs sm:gap-gutter-sm shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDraftPreferences(true);
                  setDraftAnalytics(false);
                  setShowModal(true);
                }}
                className="rounded-full bg-surface text-ink border border-line px-gutter-md py-gutter-sm font-label text-label-md hover:bg-surface-2 transition-colors duration-state-change cursor-pointer"
              >
                Customize
              </button>
              <button
                type="button"
                onClick={() => saveDecision(false, false, 'Essential cookies saved')}
                className="rounded-full bg-surface-2 text-ink px-gutter-md py-gutter-sm font-label text-label-md hover:bg-line transition-colors duration-state-change cursor-pointer"
              >
                Essential Only
              </button>
              <button
                type="button"
                onClick={() => saveDecision(true, true, 'All cookie preferences accepted')}
                className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 transition-opacity duration-state-change cursor-pointer"
              >
                Accept All
              </button>
            </div>
          </div>
        </aside>
      )}

      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cookie-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/45 backdrop-blur-[1px] p-0 sm:p-gutter-lg"
          onClick={() => setShowModal(false)}
        >
          <div
            className="w-full sm:max-w-lg rounded-t-xl sm:rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-lg max-h-[88vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <div className="w-9 h-9 rounded-full bg-primary-soft text-primary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    cookie
                  </span>
                </div>
                <div>
                  <h2 id="cookie-modal-title" className="font-headline text-headline-md text-ink">
                    Cookie Preferences
                  </h2>
                  <p className="text-body-sm text-ink-2">
                    Manage how Aura stores local preferences on this device.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close cookie preferences"
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="flex flex-col divide-y divide-line rounded-lg border border-line bg-surface">
              {/* Strictly Necessary */}
              <div className="flex items-start justify-between gap-gutter-md p-gutter-lg">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-gutter-sm">
                    <span className="font-title text-title-md text-ink">Strictly Necessary</span>
                    <span className="rounded-full bg-primary-soft text-primary px-gutter-sm py-0.5 font-label text-label-sm">
                      Always Active
                    </span>
                  </div>
                  <p className="text-body-sm text-ink-2">
                    Required for sign-in sessions, shopping bag items, and secure Paystack payment verification.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  disabled
                  aria-disabled="true"
                  aria-checked={true}
                  aria-label="Strictly Necessary cookies always active"
                  className="inline-flex items-center w-11 h-6 rounded-full p-0.5 shrink-0 bg-primary/70 cursor-not-allowed mt-0.5"
                >
                  <span className="w-5 h-5 rounded-full bg-on-primary translate-x-5" />
                </button>
              </div>

              {/* Preferences & Personalization */}
              <div className="flex items-start justify-between gap-gutter-md p-gutter-lg">
                <div className="flex flex-col gap-1">
                  <span className="font-title text-title-md text-ink">
                    Personalization &amp; Currency
                  </span>
                  <p className="text-body-sm text-ink-2">
                    Remembers your preferred currency (NGN, USD, EUR, GBP), recently viewed capsules, and tailored drop highlights.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draftPreferences}
                  aria-label="Toggle Personalization and Currency cookies"
                  onClick={() => setDraftPreferences((prev) => !prev)}
                  className={`inline-flex items-center w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors duration-state-change cursor-pointer mt-0.5 ${
                    draftPreferences ? 'bg-primary' : 'bg-surface-2 border border-line'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full transition-transform duration-state-change ${
                      draftPreferences ? 'bg-on-primary translate-x-5' : 'bg-ink-2 translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Analytics & Performance */}
              <div className="flex items-start justify-between gap-gutter-md p-gutter-lg">
                <div className="flex flex-col gap-1">
                  <span className="font-title text-title-md text-ink">
                    Analytics &amp; Performance
                  </span>
                  <p className="text-body-sm text-ink-2">
                    Helps us understand popular collections and optimize image loading speed across mobile devices.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draftAnalytics}
                  aria-label="Toggle Analytics and Performance cookies"
                  onClick={() => setDraftAnalytics((prev) => !prev)}
                  className={`inline-flex items-center w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors duration-state-change cursor-pointer mt-0.5 ${
                    draftAnalytics ? 'bg-primary' : 'bg-surface-2 border border-line'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full transition-transform duration-state-change ${
                      draftAnalytics ? 'bg-on-primary translate-x-5' : 'bg-ink-2 translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs">
              <button
                type="button"
                onClick={() => saveDecision(false, false, 'Essential cookies only saved')}
                className="rounded-full bg-surface text-ink border border-line px-gutter-md py-gutter-sm font-label text-label-md hover:bg-surface-2 cursor-pointer"
              >
                Essential Only
              </button>
              <div className="flex items-center gap-gutter-sm ml-auto">
                <button
                  type="button"
                  onClick={() =>
                    saveDecision(draftPreferences, draftAnalytics, 'Cookie preferences saved')
                  }
                  className="rounded-full bg-surface-2 text-ink px-gutter-lg py-gutter-sm font-label text-label-md hover:bg-line cursor-pointer"
                >
                  Save Choices
                </button>
                <button
                  type="button"
                  onClick={() => saveDecision(true, true, 'All cookie preferences accepted')}
                  className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
                >
                  Accept All
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
