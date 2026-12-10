import { useEffect, useState } from 'react';
import { openCookiePreferences } from './CookieConsent';

export type LegalDocSlug = 'privacy' | 'terms' | 'shipping' | 'returns';

const OPEN_LEGAL_EVENT = 'aura:open-legal-document';

export function openLegalDocument(doc: LegalDocSlug): void {
  window.dispatchEvent(new CustomEvent(OPEN_LEGAL_EVENT, { detail: doc }));
}

interface LegalSection {
  heading: string;
  body: string;
}

interface LegalDocumentContent {
  title: string;
  updated: string;
  sections: LegalSection[];
}

const LEGAL_DOCUMENTS: Record<LegalDocSlug, LegalDocumentContent> = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'Last updated: December 2026',
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'When you create an Aura Collections account, browse our catalog, or place an order, we collect your name, email address, saved shipping addresses, order history, wishlist selections, and currency preferences so we can fulfill purchases and sync your experience across devices.',
      },
      {
        heading: '2. Payment Processing & Security',
        body: 'All card, bank transfer, and mobile wallet checkouts are processed through encrypted Paystack payment gateways. Aura Collections does not store full credit or debit card numbers on our storefront servers.',
      },
      {
        heading: '3. Cookies & Local Storage',
        body: 'We use strictly necessary browser storage for your shopping bag, currency selection, and sign-in session, alongside optional personalization and analytics preferences that you can customize or withdraw at any time.',
      },
      {
        heading: '4. Your Rights & Account Control',
        body: 'You may update your profile, manage notification opt-ins, or delete saved addresses inside Profile & Settings at any time. For privacy inquiries or data export/deletion requests, open a ticket in Customer Support.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    updated: 'Last updated: December 2026',
    sections: [
      {
        heading: '1. Eligibility & Account Responsibilities',
        body: 'By creating an Aura Collections account or placing an order, you confirm that the registration details you provide are accurate and that you are authorized to use the selected payment method. You are responsible for maintaining the confidentiality of your account credentials.',
      },
      {
        heading: '2. Product Availability, Pricing & Promotions',
        body: 'Catalog inventory updates automatically with every verified purchase. Displayed prices reflect your chosen currency; promotional codes (such as AURA10) and Aura Gold member discounts apply under published eligibility terms and are validated at checkout.',
      },
      {
        heading: '3. Orders, Dispatch & 14-Day Returns',
        body: 'Confirmed orders are reserved immediately against live inventory. Unworn garments and unused accessories in original packaging with tags attached may be returned or exchanged within 14 days of delivery through our Customer Support concierge desk.',
      },
      {
        heading: '4. Intellectual Property & Fair Use',
        body: 'All Aura Collections editorial photography, campaign films, brand marks, and product descriptions belong to Aura Collections and may not be reproduced commercially without written permission.',
      },
    ],
  },
  shipping: {
    title: 'Shipping & Dispatch Policy',
    updated: 'Standard & Priority Courier',
    sections: [
      {
        heading: 'Dispatch Schedule',
        body: 'Orders confirmed before 2:00 PM local warehouse time are prepared the same business day. Standard dispatch takes 2–4 business days, while Overnight Express prioritizes next-business-day delivery.',
      },
      {
        heading: 'Live Tracking',
        body: 'Tracking numbers are issued as soon as your parcel leaves our studio. You can follow Confirmed, Preparing, Shipped, and Delivered milestones directly inside Profile → Orders.',
      },
    ],
  },
  returns: {
    title: 'Returns & Exchanges Policy',
    updated: '14-Day Concierge Returns',
    sections: [
      {
        heading: 'Return Window',
        body: 'Aura Collections accepts returns and size exchanges within 14 days of delivery on unworn garments and unused leather or home pieces in original packaging.',
      },
      {
        heading: 'How to Request a Return',
        body: 'Open any order inside Profile → Orders and tap "Get Help with Order" to connect with our concierge team for pickup or exchange instructions.',
      },
    ],
  },
};

export function LegalDocumentModal() {
  const [activeDoc, setActiveDoc] = useState<LegalDocSlug | null>(null);

  useEffect(() => {
    const handleOpen = (e: Event) => {
      const detail = (e as CustomEvent<LegalDocSlug>).detail;
      if (detail && detail in LEGAL_DOCUMENTS) {
        setActiveDoc(detail);
      }
    };
    window.addEventListener(OPEN_LEGAL_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_LEGAL_EVENT, handleOpen);
  }, []);

  useEffect(() => {
    if (!activeDoc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveDoc(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDoc]);

  if (!activeDoc) return null;

  const doc = LEGAL_DOCUMENTS[activeDoc];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-ink/50 backdrop-blur-[1px] p-0 sm:p-gutter-lg"
      onClick={() => setActiveDoc(null)}
    >
      <div
        className="w-full sm:max-w-xl rounded-t-xl sm:rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-md max-h-[88vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-gutter-md">
          <div>
            <span className="font-label text-label-sm uppercase tracking-wider text-primary">
              {doc.updated}
            </span>
            <h2 id="legal-modal-title" className="font-headline text-headline-md text-ink">
              {doc.title}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close document"
            onClick={() => setActiveDoc(null)}
            className="w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {/* Quick Document Switcher */}
        <div className="flex flex-wrap items-center gap-gutter-xs border-b border-line pb-gutter-sm">
          {(
            [
              { slug: 'privacy', label: 'Privacy Policy' },
              { slug: 'terms', label: 'Terms of Service' },
              { slug: 'shipping', label: 'Shipping' },
              { slug: 'returns', label: 'Returns' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.slug}
              type="button"
              onClick={() => setActiveDoc(tab.slug)}
              className={`rounded-full px-gutter-md py-1 font-label text-label-sm transition-colors cursor-pointer ${
                activeDoc === tab.slug
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-2 text-ink-2 hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-gutter-md py-gutter-xs">
          {doc.sections.map((section) => (
            <section key={section.heading} className="flex flex-col gap-1">
              <h3 className="font-title text-title-md text-ink">{section.heading}</h3>
              <p className="text-body-sm text-ink-2 leading-relaxed">{section.body}</p>
            </section>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-line">
          {activeDoc === 'privacy' ? (
            <button
              type="button"
              onClick={() => {
                setActiveDoc(null);
                openCookiePreferences();
              }}
              className="rounded-full bg-surface-2 text-ink border border-line px-gutter-md py-gutter-xs font-label text-label-md hover:border-primary cursor-pointer"
            >
              Manage Cookie Settings
            </button>
          ) : (
            <span className="text-body-sm text-ink-2">Aura Collections Legal &amp; Compliance</span>
          )}
          <button
            type="button"
            onClick={() => setActiveDoc(null)}
            className="ml-auto rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
