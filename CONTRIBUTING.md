# Contributing

Thanks for helping improve DeltaDev Link. This repository serves a bilingual storefront and an optional server-backed order workflow for a single shop.

## Development setup

Requirements: Node.js 20 or newer and npm.

```sh
git clone https://github.com/TheHien04/Deltadev-link-.git
cd Deltadev-link-
npm ci
npm run build:css
npm start
```

Open <http://localhost:8000>. Public product browsing works without database credentials. Database-backed order and admin workflows require local server environment values from `.env.example`; never use production secrets for local previews.

## Before opening a pull request

Run the checks that apply to your changes:

```sh
npm run lint
npm test
npm run build:css
npm run format:check
git diff --check
```

The CI workflow runs lint, tests and generated-CSS consistency checks on pull requests. If a change affects the storefront, also inspect it in a browser at desktop and mobile widths. If it changes an API route, update its route tests and the applicable deployment adapter.

## Project map

```text
index.html, admin.html, track-order.html  # Storefront and operational pages
api/                                      # Vercel route adapter
netlify/functions/                        # Netlify route adapter
server/api/                               # Shared API and persistence logic
database/                                 # Schema and ordered migrations
src/assets/images/                        # Brand and product artwork
src/css/                                  # Base, components, layouts and utilities
src/js/components/                        # Reusable form and order UI
src/js/managers/                          # Page and interaction controllers
src/js/services/                          # API, currency and payment display data
src/js/state/                             # Browser application state
src/js/utils/                             # Formatting, logging and security helpers
docs/                                     # Design system and reviewed screenshots
tests/                                    # Node.js test suite
```

The root HTML pages are intentional because the static hosts route them directly. Keep shared application code under `src/`, server-only logic under `server/`, and host-specific request adapters thin.

## Change guidelines

- Keep changes focused and follow the existing JavaScript module and CSS import structure.
- Preserve the distinction between payment preference and payment processing. Do not describe a gateway as integrated without a real merchant integration and verified callbacks.
- Treat browser-submitted totals, stock and order state as untrusted. Enforce business rules on the server and database.
- Update `README.md`, `SECURITY.md` or customer-facing policies when behavior or operational requirements change.
- Rebuild and commit `src/css/tailwind.generated.css` after changing Tailwind classes or theme configuration.
- Use accessible labels, semantic markup, keyboard focus styles and descriptive image alternatives.
- Use Conventional Commit messages, for example `fix: correct closed cart drawer transform` or `docs: update deployment setup`.

## Security reports

Do not publish exploitable vulnerabilities in public issues. Follow the private reporting instructions in [`SECURITY.md`](SECURITY.md).

## Pull requests

Include a concise summary, the reason for the change, relevant verification results and screenshots for visible UI changes. Never include customer records, private tracking links, credentials or environment files.
