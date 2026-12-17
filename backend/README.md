# Mana Ruchulu API

The API is a separate Node.js 22+ / Express / TypeScript service. It is not
deployed by the GitHub Pages workflow. Implemented routes include liveness and
database readiness, active catalog reads, pincode availability, guest order
creation, idempotency, scoped order tracking/cancellation, authenticated
customer history, and protected admin order/catalog/customer/report/account
APIs. A React admin interface is available at `/admin`. Payment provider
checkout creation, signature verification, and signed webhooks are implemented
but remain disabled until owner settings and provider credentials are
configured. Refund handling, notification delivery, image uploads, and
storefront API integration are still pending.

## Local setup

1. Use Node.js 22 or later.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, and explicit `CORS_ORIGINS`. Razorpay credentials are
   optional until online payments are enabled and must be kept server-side.
3. Use a Supabase project or Supabase local stack. The migration references
   Supabase's `auth.users` table and built-in `anon`/`authenticated` roles.
4. Install dependencies with `npm ci` from `backend/`.
5. From `backend/`, run `npm run migrate`, then `npm run dev`.
6. Run `npm test` and `npm run build`.

The sample environment file contains placeholders only. Do not copy real
credentials into source control. The API requires a database URL at startup and
never exposes it or Supabase credentials to the browser.

## Health endpoints

- `GET /api/v1/health/live` — process liveness; does not depend on PostgreSQL.
- `GET /api/v1/health/ready` — returns 503 until a database query succeeds.
- `GET /api/v1/categories`, `GET /api/v1/products`,
  `GET /api/v1/products/:slug` — active menu data only.
- `POST /api/v1/delivery/availability` — validates a pincode against active
  delivery zones and the order-enabled setting.
- `POST /api/v1/orders` — validates the request, checks configured order,
  payment, product, inventory, and delivery settings, then creates the order
  within a database transaction. Requires `Idempotency-Key` and a client
  tracking token; amounts are recalculated from database prices in paise.
- `GET /api/v1/orders/:orderNumber` — requires `X-Order-Access-Token`.
- `POST /api/v1/orders/:orderNumber/cancel` — requires the order access token
  and only cancels eligible pending, unpaid orders.
- `GET /api/v1/customers/orders` — Supabase-authenticated customer history.
- `/api/v1/admin/*` — requires a valid Supabase access token and an active
  `admin_users` role. Includes order dashboard/list/detail/status updates,
  catalog/category, delivery-zone, coupon, and owner-controlled business
  setting management; customer lookup/history; CSV and sales reports; owner-only
  staff role management; and explicit COD collection recording.
- `POST /api/v1/payments/create`, `POST /api/v1/payments/verify`, and
  `POST /api/v1/payments/webhook` — server-created Razorpay orders, signed
  checkout verification plus provider payment lookup, and signed/idempotent
  webhook processing. Customer endpoints require the order access token.

The first owner account must be bootstrapped manually after the owner has
registered through Supabase Auth. In the Supabase SQL editor, replace the
placeholder values and run:

```sql
BEGIN;
INSERT INTO public.users (auth_user_id, full_name, email)
SELECT id, 'Owner Name', email
FROM auth.users
WHERE id = '00000000-0000-0000-0000-000000000000'
ON CONFLICT (auth_user_id) DO NOTHING;

INSERT INTO public.admin_users (user_id, role, is_active)
SELECT id, 'owner', true
FROM public.users
WHERE auth_user_id = '00000000-0000-0000-0000-000000000000'
ON CONFLICT (user_id) DO UPDATE
SET role = 'owner', is_active = true, updated_at = now();
COMMIT;
```

Keep the initial owner's sign-in protected with MFA and grant additional admin
roles only to verified Supabase accounts. Never expose the database connection
string or service-role credentials to the browser.

All responses include an `X-Request-Id`. CORS requires explicit origin
allowlisting; wildcard origins are rejected. The API applies Helmet security
headers, a JSON request-size limit, and a basic API rate limit.

## Database migrations

`npm run migrate` applies sorted `database/migrations/*.sql` files once,
recording successful migrations in `public.schema_migrations`. Each migration
is transactional. The first migration creates the requested ordering tables,
foreign keys, indexes, constraints, RLS defaults, and an inactive product
catalog seeded from the existing preview menu.

The seeded menu prices are converted from the current storefront's rupee values
to paise and are **not verified business pricing**. Catalog items and variants,
categories, and delivery zones start inactive/unavailable; `orders_enabled`,
`cod_enabled`, and `razorpay_enabled` start false. Order creation also requires
an explicit `tax_basis_points` setting. No orders, customers, admins, or sales
are seeded. Verify business data and finish payment/provider work before
enabling any item or accepting orders.

Razorpay endpoints additionally require server-side
`RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`; webhook processing requires
`RAZORPAY_WEBHOOK_SECRET`. Refund automation, COD settlement outside the
delivery workflow, WhatsApp/email outbox delivery, and actual checkout-to-API
integration remain unimplemented. Do not treat this as a live payment service
until verified against the provider's staging/test environment.

The migration has been reviewed and statically checked for all requested table
names and RLS declarations, but has **not** been executed against Supabase:
there is no configured project or database credential in this workspace.

## Deploy separately from GitHub Pages

Create a separate Render/Railway Node service from this repository. Use Node 22
or later, install from `backend/package-lock.json`, build with `npm run build`,
start with `npm start`, and configure the service to run the database migration
as a controlled pre-deploy step. Set the health check to
`/api/v1/health/ready`.

Configure database and Supabase values as hosting-provider secrets. Add the
GitHub Pages origin to `CORS_ORIGINS`. Never set a database URL, Supabase
service-role key, Razorpay secret, or Meta token as a `VITE_*` variable. No
production service is configured or deployed by this repository yet.
