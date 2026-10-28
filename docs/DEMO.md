# Vilha visual guides

`/demo` is a public, lazy-loaded page linked immediately after Plans in the shared desktop and mobile navigation. It offers buying a house, renting a house, buying land and listing a property. The listing choice opens a second choice for house sale, house rental or land sale.

Each of the six guides has five steps, plain-English instructions, highlighted screenshots, a current-step label, clickable progress segments, Previous / Next navigation and a final Get Started link. Pictures open in the existing accessible Modal, with scrolling for large images on phones. Guide and step selection are in URL query parameters, so refresh, direct links and browser history work.

The final links reuse existing routes:

| Guide | Destination |
| --- | --- |
| Buy a House | `/properties?purpose=SALE&type=House` |
| Rent a House | `/properties?purpose=RENT&type=House` |
| Buy a Land | `/properties?purpose=SALE&type=Plot` |
| All listing guides | `/list-property` |

The listing editor and its defaults are unchanged. The guides explicitly explain choosing House / Land and Sell / Rent out in Basics. The existing RequireAuth guard redirects signed-out visitors to sign-in and preserves `/list-property` as the return destination. The demo makes no API mutations and adds no payment, authentication or property functionality.

## Screenshots

The 21 JPEG images in `apps/web/public/demo/` are captures of the actual Vilha React screens, using isolated, clearly labelled example property data. There are no stock photos or recreated interfaces. No real customer data or contact phone numbers are shown. The shared unlock/contact images show the common property access controls used by all three search flows; each flow has its own search and property-card captures. Listing captures show the actual differences between sale, rental and land forms.

To refresh images after relevant UI changes, start the normal local web server and run `node scripts/capture-demo.mjs`. The script requires the existing local Playwright installation (as do the repository's other browser QA scripts). It refuses non-local web URLs and intercepts API and Firebase responses in an isolated browser session. It neither creates real accounts nor submits listings, uploads or purchases. The green outlines are capture-only overlays; existing application components are unchanged.

## Verification

With the local web server running, use `node scripts/qa-demo.mjs`. It checks all six guide flows and their images at 375, 768, 1024 and 1440px, navigation placement, Previous / Next, progress shortcuts, image enlargement and Escape/focus return, direct URLs, refresh, invalid query parameters, final destinations and the existing sign-in return state. It also checks for horizontal overflow, overlapping desktop navigation, JavaScript errors and API writes. Evidence is saved in `docs/qa-demo/`.

The checks also exercise the signed-in desktop header with a long account name. Desktop link spacing is slightly tighter below 1280px to accommodate the new Demo link without wrapping. To repeat just these checks in PowerShell, use `$env:VILHA_QA_AUTH_ONLY='1'; node scripts/qa-demo.mjs` (remove that variable to run the full suite).

Run `npm run build -w @vilha/web` for TypeScript and the production web build. The completed verification records are in `docs/qa-demo/results.txt` and `docs/qa-demo/results-auth.txt`.
