# Mana Ruchulu storefront

A React, TypeScript, Vite, and Tailwind storefront built around the existing Mana Ruchulu menu and food photography.

## Run locally

```sh
npm install
npm run dev
```

The first development start optimizes the source photographs into compressed, resized JPEGs under `public/images/`. The source files in `images/` are kept unchanged. Image preparation currently uses Windows PowerShell and System.Drawing. Build the production site with `npm run build`; preview it with `npm run preview`.

## GitHub Pages

The `main` branch deploys automatically to `https://poluarunkumar627.github.io/mana-ruchulu/` through `.github/workflows/deploy-pages.yml`. In the repository settings, set **Pages → Build and deployment → Source** to **GitHub Actions**. The workflow builds on Windows because image optimization uses PowerShell. Optional repository variables `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY` configure the admin portal; the anon key is public, and no secret service/payment credentials belong in these variables. The build creates static entry files for every app route (including product pages) so direct links return successfully, and publishes a `404.html` fallback for unknown routes. Run `npm run build:github-pages` to create the project-path production build locally.

## Routes

- `/` — home
- `/menu` and `/menu/:productId` — searchable, filterable menu and product details
- `/admin` — Supabase-authenticated staff dashboard (requires API/Auth deployment configuration)
- `/about` — about the brand
- `/kitchens` — Hyderabad service information and city selector
- `/contact` — validated contact form preview
- `/cart`, `/checkout`, `/confirmation` — persistent basket and WhatsApp order-request flow
- `/privacy`, `/terms` — demo data and service disclosures

## Before launch

Checkout opens WhatsApp with a prefilled order request to the displayed business number. The customer must send the message and the kitchen must confirm it. This is not a backend order, does not verify delivery coverage or calculate final charges, and does not accept payment. Confirm every business detail, menu price, product image, opening hour, privacy/terms copy, WhatsApp number, and social profile with the business. Update the assumed GitHub Pages URL in `public/robots.txt` and `public/sitemap.xml` if you connect a custom domain.

## Backend implementation

The target architecture and staged rollout are documented in
[`docs/architecture.md`](docs/architecture.md). The storefront is intentionally
separate from the backend API: never add database, Supabase service-role,
Razorpay-secret, or WhatsApp credentials to frontend environment variables or
GitHub Pages assets.

The backend foundation, Supabase schema, public ordering API, and initial
authenticated admin APIs are in `backend/` and
`database/migrations/`. See [`backend/README.md`](backend/README.md) for local
setup, migration, test, and deployment configuration. Public ordering is
disabled by default; completing the schema does not mean orders, payments, or
the React admin dashboard are live. The first admin dashboard and APIs are
implemented but require configured Supabase and backend deployments. Razorpay
create/verify/webhook handlers exist but are not configured or tested against a
provider environment. Refunds, notification delivery, storage uploads, and
customer checkout integration remain incomplete.
