# DeltaDev Link

**A bilingual storefront for Mekong Delta Vietnamese sausage.** Customers can browse the catalogue, build a cart and send an order request. The shop confirms stock, delivery and payment details before accepting each order.

> **Version 3.6.1** · **Node.js 20+** · **MIT License**

## Screenshots

The screenshots below were captured from the English storefront running locally. The browser session kept analytics disabled and used essential storage only.

<p align="center">
  <img src="docs/screenshots/storefront-en.png" alt="DeltaDev Link English storefront and Mekong buffalo mascot" width="820">
</p>

<p align="center">
  <img src="docs/screenshots/discovery-en.png" alt="English product discovery with category chips, search, sorting, price range and currency controls" width="820">
</p>

<p align="center">
  <img src="docs/screenshots/catalog-en.png" alt="English product catalogue with prices and add-to-cart controls" width="820">
  <img src="docs/screenshots/checkout-en.png" alt="English cart drawer with delivery details, payment preference and privacy consent" width="820">
</p>

## What it includes

- English and Vietnamese storefront with product search, categories, sorting and price filters.
- Cart, wishlist, product details, order request form and private order tracking.
- VND pricing with indicative USD/EUR display rates. Orders are recorded and settled in VND.
- Shop operations for stock, order status, delivery fee, tracking number and manual payment status, when Supabase is configured.
- PWA metadata, service worker, privacy notice and terms of service.
- Optional analytics remain disabled until the visitor opts in and a valid analytics ID is configured.

## Order, delivery and payment model

This is a shop storefront, not an automated delivery marketplace. Delivery coverage, fee and timing are confirmed with the customer on Zalo. The shop confirms product availability and the final amount before accepting an order.

The order form lists COD, bank transfer, MoMo, ZaloPay and VNPay as **preferred payment methods**. The shop shares instructions after confirming the request. This site does not collect payments, initiate gateway transactions or receive payment callbacks; staff verify and record payment status manually. It also does not provide live courier or GPS tracking.

## Run locally

Requirements: Node.js 20 or newer and npm.

```sh
git clone https://github.com/TheHien04/Deltadev-link-.git
cd Deltadev-link-
npm ci
npm run build:css
npm start
```

Open <http://localhost:8000>. The storefront can be previewed without Supabase credentials. Database-backed order handling and shop operations remain unavailable until the server environment is configured.

After changing Tailwind classes or theme settings, regenerate the tracked stylesheet:

```sh
npm run build:css
```

## Configure order operations

1. Create a Supabase project and apply [`database/schema.sql`](database/schema.sql). For an existing database, review and apply the migrations in [`database/migrations/`](database/migrations/) in date order.
2. Set the following values in the host’s **server-only** environment. [`.env.example`](.env.example) contains placeholders for local setup.

   | Variable | Purpose |
   | --- | --- |
   | `SUPABASE_URL` | Supabase project URL |
   | `SUPABASE_SECRET_KEY` | Server-only database access |
   | `ADMIN_PASSWORD` | Unique operator password, at least 16 characters |
   | `ADMIN_SESSION_SECRET` | Random signing secret, at least 32 characters |
   | `SITE_ORIGIN` | Canonical storefront origin |

3. Deploy using one host adapter: [`api/`](api/) for Vercel or [`netlify/functions/`](netlify/functions/) for Netlify. Keep secrets in the server runtime, never in public build variables.
4. Sign in at `/admin.html`, enter verified stock counts and review the fulfilment process before accepting live orders.

Unknown stock must stay unconfirmed until the shop enters real quantities. Merchant credentials for online payment collection have not been configured.

## Development commands

```sh
npm run dev          # Local storefront and API server
npm run build:css    # Compile Tailwind utilities
npm run lint         # Lint JavaScript source and adapters
npm test             # Run the Node.js test suite
npm run format:check # Check formatting
```

GitHub Actions runs the lint, unit-test and CSS-build checks on pushes and pull requests. Browser preview does not replace a production database, fulfilment or payment-provider review.

## Project structure

```text
.
├── index.html                  # Storefront
├── admin.html                  # Shop operations
├── track-order.html            # Private order tracking
├── privacy-policy.html
├── terms-of-service.html
├── api/                         # Vercel adapter
├── netlify/functions/           # Netlify adapter
├── server/
│   ├── api/                     # Shared validation, sessions and database logic
│   └── dev-server.js            # Local static and API server
├── database/
│   ├── schema.sql
│   └── migrations/              # Supabase schema upgrades
├── src/
│   ├── assets/images/           # Brand and product artwork
│   ├── css/                     # Base, component and layout styles
│   └── js/                      # Components, managers, services, state and utilities
├── docs/screenshots/            # English product screenshots
├── tests/                       # Node.js unit tests
├── .github/                     # CI and Dependabot configuration
└── service-worker.js
```

The root HTML files and host adapters are intentional entry points for the static hosting providers. The storefront uses native JavaScript modules; the generated Tailwind stylesheet is committed so production pages load it from the same origin.

## Security and privacy

- Never commit `.env` or expose `SUPABASE_SECRET_KEY`, `ADMIN_PASSWORD` or `ADMIN_SESSION_SECRET` to browser code. `.gitignore` excludes local secrets; only placeholders belong in `.env.example`.
- The API validates product IDs, stock and prices on the server. Admin sessions use signed, HttpOnly cookies backed by revocable database sessions.
- Order tracking links contain private tokens. Share them only with the intended customer.
- Analytics are opt-in. The essential-only preference does not enable optional analytics.
- Read [`SECURITY.md`](SECURITY.md) for vulnerability reporting and production security notes. Review [`privacy-policy.html`](privacy-policy.html) before collecting customer details.

## Contributing and license

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for development conventions. This project is available under the [MIT License](LICENSE).
