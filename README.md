# AuraCollections

Shopping storefront for Aura Collections — React 19 + Vite + Tailwind 4,
Firebase (Auth + Firestore, named database), Paystack checkout, deployed on
Vercel as serverless functions under `api/`.

## Architecture

- `src/` — storefront SPA (screens are lazy-loaded; admin included).
- `shared/pricing.ts` — **single source of truth** for prices, delivery,
  tax, currency conversion, promo terms, and loyalty points. Imported by
  both the client (`src/lib/pricing.ts`) and the server functions, so the
  cart, checkout, and charged amount cannot drift.
- `api/paystack/initialize.ts` — server-priced Paystack initialize.
  Requires a verified email; aggregates duplicate lines; enforces promo
  expiry/usage/per-user/minimum terms; stores the full order snapshot in
  Paystack metadata.
- `api/orders/complete.ts` — verifies the payment (exact amount +
  currency) and creates the order **exactly once** in a Firestore REST
  transaction as the dedicated server user (see below):
  `consumedReferences/{reference}` idempotency lock, stock decrement,
  loyalty award, cart clear, promo redemption.
- `api/paystack/webhook.ts` — HMAC-SHA512-verified webhook;
  `charge.success` completes the order from metadata even if the browser
  closed after paying.
- `api/orders/cancel.ts` — restock-once + loyalty reversal in a
  transaction, then a Paystack refund when paid (`refundStatus` tracked).
- `firestore.rules` — customers can never create orders, write products/
  stock, or raise their own points/annualSpend. Those writes belong to
  the **server user** only (`isServer()`). `firestore.rules.test.ts`
  holds emulator attack payloads.
- `api/_lib/serverDb.ts` — **no service account** (the Firebase project
  does not permit generating one). The server signs in to Firebase Auth
  as a dedicated user (`AURA_SERVER_EMAIL`/`AURA_SERVER_PASSWORD`),
  caches/refreshes its ID token, and writes via the Firestore REST API.
  Trade-off vs a service account: the credential is a password, so it
  must be strong and unique, and the account must be claimed before
  anyone else can register that email (see runbook).
- `server.ts` — local Express dev server mirroring the `api/` routes.

## Environment variables

Server (Vercel → Settings → Environment Variables; never `VITE_`-prefix):

| Name | Purpose |
| --- | --- |
| `PAYSTACK_SECRET_KEY` | Paystack secret (test or live, matching the business) |
| `AURA_SERVER_EMAIL` | Server-user email; must match `serverEmail()` in `firestore.rules` |
| `AURA_SERVER_PASSWORD` | Server-user password (strong, unique; rotate immediately if leaked) |
| `APP_URL` | Production origin, used for the Paystack callback allowlist |
| `AURA_RATE_NGN` etc. | Optional currency-rate overrides (defaults in `shared/pricing.ts`) |
| `AURA_TAX_RATE` | Optional tax rate override (keep in sync with the client value) |

Client (build-time):

| Name | Purpose |
| --- | --- |
| `VITE_FIREBASE_APPCHECK_SITE_KEY` | App Check (reCAPTCHA Enterprise) site key; monitor mode only until enforcement is enabled in the Firebase console |
| `VITE_AURA_TAX_RATE`, `VITE_AURA_RATE_*` | Mirror the server pricing overrides |

## Local development

```bash
npm ci
npm run dev        # Express + Vite middleware on :3000
npm run typecheck  # strict TypeScript
npm run lint       # ESLint (TS/React + Firestore rules)
npm test           # vitest unit tests
npm run build      # typecheck + production build
```

Node 24.x is pinned in `engines`.

## Deploy runbook (order matters — checkout must never break live)

1. **Claim the server account FIRST:** sign up on the storefront with
   `joelonoruoiza+auraserver@gmail.com` (or change `serverEmail()` in
   `firestore.rules` + the env var together), give it a strong unique
   password you generate, and verify its email. Until this account is
   claimed, anyone could register that email and inherit server rights
   the moment the rules deploy. Never reuse this password anywhere.
2. **Env:** set `AURA_SERVER_EMAIL` + `AURA_SERVER_PASSWORD` and confirm
   `PAYSTACK_SECRET_KEY` in Vercel (Production + Preview). The order
   endpoints return a clear 503 until the server env is set.
3. **Rules:** deploy `firestore.rules` to the named database
   (`ai-studio-…` in `firebase-applet-config.json`) — Firebase console →
   Firestore → Rules, or `firebase deploy --only firestore:rules` with the
   named database configured. Deploy rules **with or immediately before**
   the code: the old client order path is gone in the new code, and the
   new rules deny the old client's writes.
4. **Code:** merge/deploy. Vercel builds with `npm run build`
   (typecheck included) from `package-lock.json`.
5. **Webhook:** in the Paystack dashboard (same mode as the secret key),
   set the webhook URL to `https://<production-domain>/api/paystack/webhook`.
6. **App Check:** register the web app for App Check (reCAPTCHA
   Enterprise), set `VITE_FIREBASE_APPCHECK_SITE_KEY`, redeploy, watch
   metrics, and only then consider enforcement.
7. **Smoke test:** one test-mode purchase end to end — order appears
   once, stock decrements once, points award once; cancel it and confirm
   restock + refund status.

## Notes

- `bun.lock` is superseded by `package-lock.json` (npm is the single
  package manager) and should be deleted from the repo.
- Promo codes support `expiresAt`, `usageLimit`, `perUserLimit`,
  `minSubtotal`, and server-maintained `usedCount`; percent values are
  capped at 100 in rules and server validation.
