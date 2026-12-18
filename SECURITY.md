# Security Policy

Supported versions: 3.x.

## Reporting

Do not open a public GitHub issue for exploitable defects.

Email `thesundaybite@gmail.com` with:

- type of issue
- steps to reproduce
- impact
- a suggested fix if you have one

Expect an initial reply within 48 hours.

## What this repository provides

| Control | Reality |
| --- | --- |
| Host headers (`netlify.toml`, `vercel.json`) | `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, CSP |
| Script CSP | No inline scripts or inline event handlers; external scripts are explicitly allow-listed. Inline CSS remains enabled for existing style attributes and style blocks. |
| Order API | Server-side request validation, server-authoritative prices, Postgres RPC transactions, idempotency keys, private tracking tokens, and request limits keyed by a validated platform-provided IP address |
| Measurement | Consent Mode default denied; tags load only after opt-in and only with real IDs |
| Stylesheets | Tailwind utilities are compiled at build time into a same-origin stylesheet; the browser does not execute Tailwind from a CDN. AOS and GSAP remain pinned with Subresource Integrity. |
| Admin `/admin.html` | Server-side password check, signed HttpOnly/SameSite cookie backed by revocable database sessions, and atomic failed-login throttling; configure a strong unique password and session secret |
| Database | Supabase secret key is used only by the server and bypasses RLS; API routes perform their own admin checks and public order validation. Delivery-fee corrections are reasoned, audited, and blocked after settlement. |
| Payment | No gateway checkout or automatic payment callback is enabled. Payment methods are recorded as customer preferences |

## Before production use

- Create the database, apply `database/schema.sql`, and set the server environment variables in the deployment provider
- Enter actual product stock before confirming any order
- Keep the Supabase secret key, admin password and session secret out of browser code and source control
- Leave analytics IDs empty until the privacy policy and consent UI are reviewed together
- Run `npm run build:css` after changing utility classes or the Tailwind theme, then review the generated stylesheet with the storefront before deployment
- Review the deployed CSP and response headers from the actual hosting provider; the meta policy is defense in depth and cannot enforce every HTTP CSP directive
- Keep the Vercel and Netlify adapters wired to their trusted client-IP sources. Missing or invalid addresses share a conservative fallback rate-limit bucket rather than trusting visitor-supplied forwarding headers.
- Do not commit live measurement IDs, payment secrets, or a production passphrase
