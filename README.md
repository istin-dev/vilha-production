# Vilha

Current release: [28 October 2026 production update](docs/launch-20261028/README.md). Live at https://vilha.in. Thirty sample listings are retired; the other published listing is preserved. Cashfree production checkout is enabled, but a successful real purchase-to-credit journey has not yet been verified. See the release report for verified checks and remaining launch steps.

Vilha is a mobile-first, owner-to-customer property marketplace for a single Tamil Nadu district. The repository contains a React/Vite web app for Cloudflare Pages and a TypeScript/Hono API for Cloudflare Workers, backed by D1, R2, Firebase Authentication and Razorpay.

No production listings, prices or business identity are fabricated. The application intentionally shows honest empty/configuration states until client data and accounts are connected.

## Progress

- [x] Responsive public site, search, details, authentication screens and legal placeholders
- [x] Customer, owner and admin application surfaces
- [x] D1 schema, constraints and indexes
- [x] Firebase ID-token verification using rotating Google JWKS
- [x] Server-side roles, ownership, blocking, local session revocation and listing quotas
- [x] Private staged R2 upload and approved-only publication flow
- [x] Razorpay order creation, raw-body signature verification and idempotent entitlement handling
- [x] Durable Object rate limiting, CORS and security headers
- [x] Reproducible staging/production configuration and operational documentation
- [x] Connect the client-owned Firebase and Cloudflare accounts
- [x] Configure Firebase web app, Email/Password, Google sign-in and password reset
- [x] Provision development, staging and production D1 databases in APAC
- [x] Create the Cloudflare Pages project (`vilha.pages.dev`)
- [x] New responsive UI aligned to the brand; broken flows fixed (see docs/DESIGN.md)
- [x] Contact form stored in D1 with admin inbox; Turnstile-ready
- [x] Order-safe Razorpay webhook handling and checkout activation polling
- [x] API integration tests (21) and browser QA at phone/tablet/desktop (28 checks)
- [x] Deployed 14 Oct 2026: migration 0006 (production), Worker version e08387a2, Pages deployment 1b9599cf at https://vilha.pages.dev
- [x] 14 Oct evening: houses and land only, free-to-view properties (fake-account safe), admin plan/people controls, client logo, higher photo quality — deployed (Pages `c9cb90ba`)
- [x] vilha.in and www.vilha.in connected to Pages (Active)
- [x] Admin can permanently delete listings
- [ ] Enable R2 after client approval
- [ ] Configure district, custom domain and approved business content
- [ ] Staging integration tests and production deployment/smoke test

## Local setup

Requirements: Node.js 24.12+, npm, and a Cloudflare account for remote integration testing.

1. Run `npm install`.
2. Copy `.env.example` to `apps/web/.env.local` and add the public Firebase web configuration.
3. Copy only development secrets to `apps/api/.dev.vars`. Never commit that file.
4. Run `npm run db:migrate:local`.
5. Run `npm run dev`.

Web: `http://localhost:5173`; API: `http://localhost:8787`; health: `http://localhost:8787/health`.

## Quality checks

Run `npm run check` for frontend/API type checks, API integration tests and production builds.

Browser QA: start `npm run dev`, seed the local database once with `node scripts/qa-seed-local.mjs <small.jpg>` (local only), then run `VILHA_QA_URL=http://localhost:5173 node scripts/qa-browser.mjs`. Screenshots go to `docs/qa`.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Frontend design and structure](docs/DESIGN.md)
- [API](docs/API.md)
- [Deployment and rollback](docs/DEPLOYMENT.md)
- [Security notes](docs/SECURITY.md)
- [Operations, backup and restore](docs/OPERATIONS.md)
- [Admin manual](docs/ADMIN_MANUAL.md)
- [Costs and platform limits](docs/COSTS.md)
- [Test report](docs/TEST_REPORT.md)
- [Client handover](docs/HANDOVER.md)

## Important limitation

The site is a client-rendered SPA. Per-page titles and descriptions are set in the browser; social link previews of individual properties use the site-wide metadata. See docs/DESIGN.md.
