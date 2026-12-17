# Mana Ruchulu ordering platform architecture

## Current repository

The existing application is a React, TypeScript, and Vite storefront deployed to
GitHub Pages. The repository now includes a separate API foundation, Supabase
migration, initial public/admin endpoints, a protected staff portal, and
Razorpay order/verification/webhook handlers. None of these services has been
provisioned or deployed; the customer storefront still uses its WhatsApp
order-request flow. GitHub Pages must remain a static client: secrets and
trusted price/order decisions belong only in the separately deployed API.

## Target boundaries

- **Frontend:** Keep the existing React application and brand. Configure its
  public API origin at build time with `VITE_API_BASE_URL`; never place service
  role, database, Razorpay, or WhatsApp credentials in this bundle.
- **API:** A separate Node.js/Express TypeScript service on Render or Railway.
  Validate input at the boundary, enforce rate limits and CORS, and return
  structured errors. Run it on Node.js 22 or later. Its health endpoints
  distinguish liveness from database readiness.
- **Database:** Supabase PostgreSQL accessed by the trusted API through a
  server-only connection string. Use SQL migrations and database transactions
  for price calculation, delivery eligibility, idempotent order creation, and
  status history. Enable RLS as defense in depth; the API still authorizes each
  operation explicitly.
- **Identity:** Supabase Auth issues customer/admin JWTs. The API verifies
  tokens with Supabase Auth and checks admin roles in `admin_users`. There is no
  public role-elevation endpoint.
- **Orders:** Calculate all amounts in integer paise using current database
  prices and settings. Guest tracking uses a high-entropy secret whose hash is
  stored server-side. Customer history requires an authenticated customer.
- **Payments:** Razorpay order creation, provider-verified checkout signatures,
  and signed/idempotent webhooks run only on the API. Refunds are not
  implemented, and a browser success callback never marks an order paid.
- **Notifications:** WhatsApp Business Cloud API and email are provider
  adapters, configured only with server-side environment variables and approved
  templates. Notification failure must not silently change order/payment state.
- **Admin:** A protected React route calls role-checked admin APIs. No dashboard
  data is fabricated; aggregates derive from persisted orders.
- **Deployment:** GitHub Pages deploys the frontend; the API is deployed
  separately; Supabase hosts PostgreSQL/Auth/Storage. Database migrations must
  run before API rollout. Secrets and provider webhooks are configured in the
  hosting dashboards, not committed to this repository.

## Delivery phases

1. **Foundation and schema:** API service, environment validation, CORS/security
   defaults, health/readiness endpoints, migrations, and configuration docs.
2. **Catalog and order lifecycle:** Public catalog, configured pincode service
   areas, server-side INR pricing, idempotent order creation, scoped tracking,
   cancellation rules, and status history.
3. **Administration:** Supabase-authenticated RBAC, order/catalog/customer
   management, dashboard reports, and CSV export.
4. **Payments and notifications:** Razorpay order/verification/webhook handlers
   are implemented but need staging verification; COD collection has an admin
   confirmation API. Refund flows and WhatsApp/email notification adapters
   remain to be implemented.
5. **Storefront integration and release:** API-backed menu and checkout,
   tracking, admin UX, end-to-end tests, staging deployment, and owner-approved
   production configuration.

## Safe launch defaults

- No demo orders or fake reporting data are seeded.
- Existing storefront catalog entries are migration seeds only; their current
  prices/descriptions require owner verification.
- Products, delivery zones, and order acceptance are disabled until configured.
- The database is not reachable from the browser; backend credentials are
  required to start the API.
- No migration or deployment is run against a hosted Supabase/production service
  without its explicit connection configuration.

## External setup required

The repository does not contain Supabase, Razorpay, Meta WhatsApp, email, Render,
or Railway credentials. Real identity, database, payment, notification, and
hosting tests require owner-provisioned staging accounts and secrets. Never put
those secrets in `VITE_*` variables, frontend code, or Git.
