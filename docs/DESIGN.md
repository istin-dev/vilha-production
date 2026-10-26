# Frontend design and structure

The web app was rebuilt on 14 October 2026 with a new visual design aligned to the client logo (ink navy `#151035` with a teal-to-blue gradient), and readable, conventional React code.

## Design system

- Tokens live in `apps/web/src/index.css` (`@theme`): colours (`ink`, `brand`, `sky`, `canvas`, `line`, `muted`, status colours), radius and shadows. Tailwind utilities such as `bg-ink` and `text-muted` come from these tokens.
- Component classes in the same file: `.btn` (`-primary`, `-accent`, `-outline`, `-ghost`, `-danger`, sizes), `.field`, `.label`, `.help`, `.panel`, `.badge`, `.notice`, `.data-table`, `.dialog`, `.property-card`, `.skeleton`, `.spinner`.
- Font: Plus Jakarta Sans (Google Fonts) with system fallbacks.
- Mobile first. Verified without horizontal overflow at 375, 768 and 1440 px (`scripts/qa-browser.mjs`).

## Structure

```text
apps/web/src/
  App.tsx              routes (lazy-loaded pages, auth/role guards, error boundary, /premium → /plans)
  AuthContext.tsx      Firebase session, D1 profile, friendly auth errors
  lib/api.ts           fetch wrapper with ApiError (status + code)
  lib/format.ts        ₹ formatting (lakh/crore), area in sq.ft / cents / acres, dates
  lib/hooks.ts         usePageMeta (title/description/OG), useConfig (/v1/config), useDebounced
  components/          Layout (header, mobile menu, footer), ui (dialogs, notices, states, pagination,
                       badges), PropertyCard, Gallery (lightbox), Workspace (dashboard shell, RequireAuth),
                       DataTable, PrivateImage, Turnstile, Brand
  pages/               Home, SearchPage, PropertyDetail, AuthPage, Dashboard, ListingEditor, Admin,
                       Plans, Contact, Legal, NotFound
```

## Pages

| Route | Page |
|---|---|
| `/` | Hero search (Buy/Rent/Land), categories, latest listings, how it works, owner call to action, FAQ |
| `/properties` | URL-driven filters (locality, purpose, type, budget, bedrooms, area), sort, filter chips, pagination, mobile filter drawer |
| `/properties/:slug` | Gallery + lightbox, key facts, locked/unlocked states, call/WhatsApp/enquiry, save, share, sticky mobile action bar |
| `/login`, `/register`, `/reset-password` | Email/password and Google; returns the user to the page they came from |
| `/dashboard` | Overview, My listings (owners), Enquiries (received/sent), Saved, Unlocked, Access plan, Profile |
| `/list-property` | Four-step editor with live preview, area units, photo upload/reorder/cover, draft saving |
| `/admin` | Overview, Listings review queue, People, Messages, Plans, Payments, Subscriptions, Audit log, Settings |
| `/plans` | Plans and Razorpay checkout with server-confirmed activation |
| `/contact`, `/privacy`, `/terms`, `/refund` | Contact form (stored in D1) and legal drafts |

## Fixed in the rebuild

- Contact form did nothing; it now posts to `POST /v1/contact` and appears in the admin console.
- Search had no pagination, budget or area filters, and fired a request on every keystroke.
- Auth pages used full-page reloads (`<a href>`); navigation now stays in the app and returns users to where they were.
- Property cards never showed photos; the first approved photo is now shown (admin setting).
- Saved state was not shown on property pages and could not be removed there.
- New accounts were stored with the email prefix instead of the chosen name.
- Transparent PNG uploads turned black (invalid canvas fill colour).
- Hard-coded "five" and "10" limits ignored admin settings.
- Hero image was a 3 MB PNG; now responsive 116 KB / 300 KB JPEGs.
- Workspaces used a separate header with a "Back to website" link; one header is now used everywhere.

## SPA limitation

The site is client-rendered. Page titles, descriptions and Open Graph tags are set in the browser per page, which Google renders; social-media link previews of individual properties show the site-wide metadata. Per-listing link previews would need an edge HTML rewriter (Pages Function) — a possible future improvement.

## Update — 14 October 2026 (evening)

- **Logo:** the symbol (V + house + location pin) was cut from the client artwork (`docs/brand/vilha-logo-original.jpeg`) with a transparent background: `apps/web/public/logo-mark.png` (header/footer) and favicon/app icons (`favicon-32/48.png`, `apple-touch-icon.png`, `icon-192/512.png`). A full-resolution transparent copy is in `docs/brand/vilha-symbol-transparent.png`. The site's navy (`--color-ink`) now matches the logo exactly (`#150F3B`).
- **Navigation:** plain-language links — Buy a house · Rent a house · Buy land · Plans (desktop from 1024px; menu button below).
- **Home search:** three labelled steps — 1. what (Buy a house / Rent a house / Buy land), 2. where, 3. budget (lakh/crore for buying, per month for renting) — and one “Show …” button. A “Free to view” section lists the free properties.
- **Search:** quick chips Houses for sale / Houses for rent / Land for sale / Free to view; a “Looking for” choice replaces separate purpose and type filters.
- **Photos:** `apps/web/src/lib/photos.ts` — size check (refuse < 480px, warn < 1000px), step-down resizing to 2048px, WebP 0.9 / JPEG fallback, up to 1.4 MB.
