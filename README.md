# DeltaDev Link

Bilingual storefront and order operations for a Vietnamese food shop in the Mekong Delta. The storefront supports product discovery, cart checkout requests, order tracking and shop-managed order review.

> **Release:** 3.6.1 · **Runtime:** Node.js 20+ · **License:** MIT

## Product preview

Screenshots are captured from the local application and kept in [`docs/screenshots/`](docs/screenshots/).

![Desktop storefront](docs/screenshots/storefront-desktop.png)

![Product catalogue](docs/screenshots/catalog-desktop.png)

![Cart and checkout](docs/screenshots/cart-checkout.png)

## Capabilities

- Vietnamese and English storefront, product catalogue, search, category filters, cart and checkout request form.
- Server-backed order requests with server-side product and price validation, private tracking links and an operator order dashboard, when the database environment is configured.
- Shop-entered inventory, delivery fee, order status, tracking number and payment status.
- Currency display and local browser preferences; core catalogue content remains available without optional analytics.
- Responsive static pages, installable web app metadata, service worker, privacy notice and terms.

### Payment and delivery status

Customers may select COD, bank transfer, MoMo, ZaloPay or VNPay as their preferred payment method. The site **does not initiate a payment, collect card data, or receive automatic payment callbacks**. The shop confirms the order and total, shares payment instructions, then records a verified payment status in the operations dashboard.

Delivery availability and fee are confirmed with the customer through Zalo for each order. The shop enters the agreed fee before confirming the order. Tracking shows shop-entered order events and any carrier number; live GPS and courier integrations are not included.

## Quick start

Requirements: Node.js 20 or newer and npm.

```sh
git clone https://github.com/TheHien04/Deltadev-link-.git
cd Deltadev-link-
npm ci
npm run build:css
npm start
```

Open <http://localhost:8000>. The development server serves the storefront and local API adapter. Without server credentials, the storefront still loads, while database-dependent order operations report that the API is unavailable and offer the configured shop contact path.

For CSS utility changes, rebuild and commit the generated stylesheet:

```sh
npm run build:css
```

## Configure order operations

The public storefront can be previewed without a database. To accept and manage saved order requests, configure a Supabase project and the host environment first.

1. Create a Supabase project and run [`database/schema.sql`](database/schema.sql). For an existing database, apply each applicable migration in [`database/migrations/`](database/migrations/) in date order.
2. Add these **server-only** environment values in the hosting provider:

   | Variable | Purpose |
   | --- | --- |
   | `SUPABASE_URL` | Supabase project URL |
   | `SUPABASE_SECRET_KEY` | Server-side database access key |
   | `ADMIN_PASSWORD` | Unique operator password, at least 16 characters |
   | `ADMIN_SESSION_SECRET` | Random signing secret, at least 32 characters |
   | `SITE_ORIGIN` | Canonical HTTPS storefront origin |

   The placeholder template is [`.env.example`](.env.example). Keep real values in a local ignored `.env` file or the host's secret manager. Never expose them in browser variables, commits, screenshots or chat.
3. Deploy through the Vercel adapter in [`api/`](api/) or the Netlify adapter in [`netlify/functions/`](netlify/functions/). Configure the environment values for the server runtime, not as public build variables.
4. Sign in at `/admin.html`, enter verified stock counts, and process a controlled order. Keep customer ordering closed until the production database, host security headers, operator access and fulfilment steps have been checked.

An unconfigured or unverified database is not an order-processing setup. Stock starts unknown; enter real quantities before confirming orders. Customer payment choices are preferences only until the shop confirms and manually verifies payment.

## Development and quality commands

```sh
npm run dev          # same local API and storefront server as npm start
npm run build:css    # compile Tailwind utilities into the tracked stylesheet
npm run lint         # lint JavaScript source, API adapters and configuration
npm test             # run the Node.js test suite
npm run format:check # check the project formatter on covered source files
```

The repository's GitHub Actions workflow installs locked dependencies, runs lint and tests, rebuilds CSS and checks that the generated stylesheet is current. Local browser preview and screenshots do not substitute for a production database test or a payment-provider certification.

## Repository layout

```text
.
├── index.html, admin.html, track-order.html   # Storefront and operations pages
├── privacy-policy.html, terms-of-service.html # Customer-facing policies
├── api/                                        # Vercel adapter
├── netlify/functions/                          # Netlify adapter
├── server/
│   ├── api/                                     # Shared API, database and session logic
│   └── dev-server.js                            # Local static and API server
├── database/
│   ├── schema.sql                               # Canonical schema and database functions
│   └── migrations/                              # Ordered upgrades for existing projects
├── src/
│   ├── assets/images/                           # Product and brand artwork
│   ├── css/                                     # Base, component, layout and utility styles
│   └── js/
│       ├── components/                          # Shared form and order UI
│       ├── config/                              # Runtime and storefront configuration
│       ├── managers/                            # Page and interaction controllers
│       ├── services/                            # API, payments labels and currency services
│       ├── state/                               # Browser application state
│       └── utils/                               # Formatting, logging and security helpers
├── docs/                                        # Design reference and reviewed screenshots
├── tests/                                       # Node.js tests
└── .github/                                     # CI quality workflow and Dependabot updates
```

Root-level HTML pages and host adapters are intentional: the current static hosting configuration routes those paths directly. Storefront code and styles live under `src/`; generated Tailwind output is checked in so deployments serve a same-origin stylesheet.

## Security and privacy

- Keep the Supabase secret key, admin password and session signing secret on the server. `.env` is ignored; only placeholder values belong in `.env.example`.
- The order API checks order details on the server. Browser-submitted totals are display-only. Admin access uses server-side authentication and an HttpOnly session cookie; database-backed operations require the configured Supabase project.
- Tracking tokens are private links. Do not publish or forward them beyond the intended customer.
- Optional analytics run only after opt-in and require a configured analytics ID. Core product browsing does not require analytics consent.
- The order form collects contact and delivery information only when submitted. Review [`privacy-policy.html`](privacy-policy.html) and [`SECURITY.md`](SECURITY.md) before production use.
- Report suspected vulnerabilities privately using the process in [`SECURITY.md`](SECURITY.md), not in a public issue.

## Readiness boundaries

This repository contains the storefront and backend integration code, but a fresh clone is **not production-ready by itself**. Production order handling requires a configured Supabase project, host environment secrets, a verified stock catalogue, HTTPS deployment and a controlled end-to-end order review. Merchant accounts and gateway credentials have not been supplied; therefore online payment collection is not enabled.

## Contributing

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for development conventions and pull request guidance. Licensed under the [MIT License](LICENSE).
