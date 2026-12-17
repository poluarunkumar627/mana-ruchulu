CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE public.order_status AS ENUM (
  'pending',
  'confirmed',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
  'delivered',
  'cancelled'
);

CREATE TYPE public.payment_method AS ENUM ('cod', 'razorpay');
CREATE TYPE public.payment_status AS ENUM (
  'pending',
  'authorized',
  'paid',
  'failed',
  'refunded',
  'partially_refunded'
);
CREATE TYPE public.admin_role AS ENUM ('owner', 'manager', 'kitchen', 'support');
CREATE TYPE public.discount_type AS ENUM ('fixed', 'percentage');

CREATE TABLE public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 1 AND 120),
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES public.users(id) ON DELETE SET NULL,
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 1 AND 120),
  mobile text NOT NULL CHECK (mobile ~ '^\+[1-9][0-9]{7,14}$'),
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX customers_mobile_unique ON public.customers (mobile);
CREATE INDEX customers_name_search ON public.customers USING gin (to_tsvector('simple', full_name));

CREATE TABLE public.admin_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  role public.admin_role NOT NULL DEFAULT 'manager',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  description text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '',
  dietary_type text NOT NULL DEFAULT 'unspecified'
    CHECK (dietary_type IN ('veg', 'non_veg', 'egg', 'unspecified')),
  ingredients text[] NOT NULL DEFAULT '{}',
  allergen_information text[] NOT NULL DEFAULT '{}',
  image_url text,
  is_active boolean NOT NULL DEFAULT false,
  is_available boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_category_active ON public.products (category_id, is_active, is_available, sort_order);
CREATE INDEX products_name_search ON public.products USING gin (to_tsvector('simple', name || ' ' || description));

CREATE TABLE public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku text UNIQUE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  portion_description text,
  price_paise integer NOT NULL CHECK (price_paise >= 0),
  is_available boolean NOT NULL DEFAULT false,
  track_inventory boolean NOT NULL DEFAULT false,
  inventory_quantity integer CHECK (inventory_quantity IS NULL OR inventory_quantity >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, name),
  CHECK (NOT track_inventory OR inventory_quantity IS NOT NULL)
);
CREATE INDEX product_variants_available ON public.product_variants (product_id, is_available);

CREATE TABLE public.addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  recipient_name text NOT NULL CHECK (length(trim(recipient_name)) BETWEEN 1 AND 120),
  mobile text NOT NULL CHECK (mobile ~ '^\+[1-9][0-9]{7,14}$'),
  address_line text NOT NULL CHECK (length(trim(address_line)) BETWEEN 5 AND 300),
  landmark text CHECK (landmark IS NULL OR length(landmark) <= 160),
  city text NOT NULL CHECK (length(trim(city)) BETWEEN 1 AND 100),
  state text NOT NULL CHECK (length(trim(state)) BETWEEN 1 AND 100),
  pincode char(6) NOT NULL CHECK (pincode ~ '^[1-9][0-9]{5}$'),
  delivery_instructions text CHECK (
    delivery_instructions IS NULL OR length(delivery_instructions) <= 500
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX addresses_customer_id ON public.addresses (customer_id);
CREATE INDEX addresses_pincode ON public.addresses (pincode);

CREATE TABLE public.delivery_zones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pincode char(6) NOT NULL UNIQUE CHECK (pincode ~ '^[1-9][0-9]{5}$'),
  area_name text NOT NULL CHECK (length(trim(area_name)) BETWEEN 1 AND 120),
  delivery_fee_paise integer NOT NULL CHECK (delivery_fee_paise >= 0),
  minimum_order_paise integer NOT NULL DEFAULT 0 CHECK (minimum_order_paise >= 0),
  free_delivery_threshold_paise integer CHECK (
    free_delivery_threshold_paise IS NULL OR free_delivery_threshold_paise >= 0
  ),
  estimated_delivery_min_minutes integer NOT NULL CHECK (estimated_delivery_min_minutes > 0),
  estimated_delivery_max_minutes integer NOT NULL CHECK (
    estimated_delivery_max_minutes >= estimated_delivery_min_minutes
  ),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX delivery_zones_active ON public.delivery_zones (is_active, pincode);

CREATE TABLE public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code = upper(code) AND code ~ '^[A-Z0-9_-]{3,40}$'),
  description text NOT NULL DEFAULT '',
  discount_kind public.discount_type NOT NULL,
  discount_value integer NOT NULL CHECK (discount_value > 0),
  maximum_discount_paise integer CHECK (
    maximum_discount_paise IS NULL OR maximum_discount_paise >= 0
  ),
  minimum_order_paise integer NOT NULL DEFAULT 0 CHECK (minimum_order_paise >= 0),
  usage_limit integer CHECK (usage_limit IS NULL OR usage_limit > 0),
  usage_count integer NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (discount_kind <> 'percentage' OR discount_value <= 10000),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at),
  CHECK (usage_limit IS NULL OR usage_count <= usage_limit)
);

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text NOT NULL UNIQUE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  address_id uuid NOT NULL REFERENCES public.addresses(id) ON DELETE RESTRICT,
  customer_name text NOT NULL CHECK (length(trim(customer_name)) BETWEEN 1 AND 120),
  customer_mobile text NOT NULL CHECK (customer_mobile ~ '^\+[1-9][0-9]{7,14}$'),
  customer_email text CHECK (customer_email IS NULL OR length(customer_email) <= 254),
  status public.order_status NOT NULL DEFAULT 'pending',
  payment_method public.payment_method NOT NULL,
  payment_status public.payment_status NOT NULL DEFAULT 'pending',
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  subtotal_paise integer NOT NULL CHECK (subtotal_paise >= 0),
  discount_paise integer NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  tax_paise integer NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  delivery_fee_paise integer NOT NULL DEFAULT 0 CHECK (delivery_fee_paise >= 0),
  total_paise integer NOT NULL CHECK (total_paise >= 0),
  estimated_delivery_min_minutes integer NOT NULL CHECK (estimated_delivery_min_minutes > 0),
  estimated_delivery_max_minutes integer NOT NULL CHECK (
    estimated_delivery_max_minutes >= estimated_delivery_min_minutes
  ),
  coupon_id uuid REFERENCES public.coupons(id) ON DELETE SET NULL,
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 16 AND 200),
  idempotency_payload_hash char(64) NOT NULL CHECK (idempotency_payload_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (discount_paise <= subtotal_paise),
  CHECK (total_paise = subtotal_paise - discount_paise + tax_paise + delivery_fee_paise)
);
CREATE UNIQUE INDEX orders_idempotency_key_unique ON public.orders (idempotency_key);
CREATE INDEX orders_status_created_at ON public.orders (status, created_at DESC);
CREATE INDEX orders_customer_created_at ON public.orders (customer_id, created_at DESC);
CREATE INDEX orders_mobile_created_at ON public.orders (customer_mobile, created_at DESC);

CREATE TABLE public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES public.products(id) ON DELETE SET NULL,
  product_variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  product_name text NOT NULL CHECK (length(trim(product_name)) BETWEEN 1 AND 120),
  variant_name text NOT NULL CHECK (length(trim(variant_name)) BETWEEN 1 AND 80),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  unit_price_paise integer NOT NULL CHECK (unit_price_paise >= 0),
  line_total_paise integer NOT NULL CHECK (line_total_paise = unit_price_paise * quantity),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_items_order_id ON public.order_items (order_id);
CREATE INDEX order_items_product_id ON public.order_items (product_id);

CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  provider text NOT NULL CHECK (provider IN ('razorpay', 'cash')),
  provider_order_id text UNIQUE,
  provider_payment_id text UNIQUE,
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status public.payment_status NOT NULL DEFAULT 'pending',
  signature_verified boolean NOT NULL DEFAULT false,
  refunded_paise integer NOT NULL DEFAULT 0 CHECK (
    refunded_paise >= 0 AND refunded_paise <= amount_paise
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_order_id ON public.payments (order_id, created_at DESC);

CREATE TABLE public.order_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  previous_status public.order_status,
  new_status public.order_status NOT NULL,
  changed_by_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  note text CHECK (note IS NULL OR length(note) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_status_history_order_created ON public.order_status_history (order_id, created_at);

CREATE TABLE public.business_settings (
  key text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,63}$'),
  value jsonb NOT NULL,
  updated_by_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.order_access_tokens (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider = 'razorpay'),
  provider_event_id text NOT NULL UNIQUE,
  event_type text NOT NULL,
  processed_at timestamptz,
  processing_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.notification_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'email')),
  template_key text NOT NULL,
  recipient text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notification_outbox_pending ON public.notification_outbox (next_attempt_at)
  WHERE status IN ('pending', 'failed');

CREATE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'users', 'customers', 'admin_users', 'categories', 'products',
    'product_variants', 'addresses', 'delivery_zones', 'coupons', 'orders',
    'payments', 'business_settings', 'notification_outbox'
  ]
  LOOP
    EXECUTE format(
      'CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      table_name
    );
  END LOOP;
END;
$$;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'users', 'customers', 'admin_users', 'categories', 'products',
    'product_variants', 'addresses', 'delivery_zones', 'coupons', 'orders',
    'order_items', 'payments', 'order_status_history', 'business_settings',
    'order_access_tokens', 'payment_webhook_events', 'notification_outbox'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', table_name);
  END LOOP;
END;
$$;

INSERT INTO public.categories (slug, name, sort_order, is_active)
VALUES
  ('starters', 'Starters', 1, false),
  ('mains', 'Mains', 2, false),
  ('desserts', 'Desserts', 3, false),
  ('drinks', 'Drinks', 4, false)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.products (category_id, slug, name, description, image_url, is_active, is_available, sort_order)
VALUES
  ((SELECT id FROM public.categories WHERE slug = 'starters'), 'crispy-samosa', 'Crispy Samosa', 'Golden pastry with a warmly spiced potato filling.', 'https://poluarunkumar627.github.io/mana-ruchulu/images/dishes/samosa.jpg', false, false, 1),
  ((SELECT id FROM public.categories WHERE slug = 'starters'), 'vegetable-pakora', 'Vegetable Pakora', 'Crisp mixed vegetable fritters, made to enjoy with chutney.', 'https://poluarunkumar627.github.io/mana-ruchulu/images/dishes/pakora.jpg', false, false, 2),
  ((SELECT id FROM public.categories WHERE slug = 'mains'), 'chicken-biryani', 'Chicken Biryani', 'Fragrant basmati rice layered with tender chicken.', 'https://poluarunkumar627.github.io/mana-ruchulu/images/dishes/biryani.jpg', false, false, 1),
  ((SELECT id FROM public.categories WHERE slug = 'mains'), 'butter-chicken', 'Butter Chicken', 'Tender chicken in a rich, creamy tomato curry.', 'https://poluarunkumar627.github.io/mana-ruchulu/images/dishes/curry.jpg', false, false, 2),
  ((SELECT id FROM public.categories WHERE slug = 'mains'), 'paneer-butter-masala', 'Paneer Butter Masala', 'Soft paneer in a gently spiced tomato gravy.', 'https://poluarunkumar627.github.io/mana-ruchulu/images/dishes/paneer.jpg', false, false, 3),
  ((SELECT id FROM public.categories WHERE slug = 'desserts'), 'gulab-jamun', 'Gulab Jamun', 'Soft milk dumplings finished in fragrant sugar syrup.', 'https://poluarunkumar627.github.io/mana-ruchulu/images/dishes/gulab-jamun.jpg', false, false, 1),
  ((SELECT id FROM public.categories WHERE slug = 'desserts'), 'rice-kheer', 'Rice Kheer', 'Creamy rice pudding with delicate cardamom notes.', 'https://poluarunkumar627.github.io/mana-ruchulu/images/dishes/kheer.jpg', false, false, 2),
  ((SELECT id FROM public.categories WHERE slug = 'drinks'), 'mango-lassi', 'Mango Lassi', 'A refreshing yoghurt drink blended with mango.', 'https://poluarunkumar627.github.io/mana-ruchulu/images/dishes/mango-lassi.jpg', false, false, 1),
  ((SELECT id FROM public.categories WHERE slug = 'drinks'), 'masala-chai', 'Masala Chai', 'Indian tea simmered with milk and warming spices.', 'https://poluarunkumar627.github.io/mana-ruchulu/images/dishes/masala-chai.jpg', false, false, 2)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.product_variants (product_id, sku, name, portion_description, price_paise, is_available)
VALUES
  ((SELECT id FROM public.products WHERE slug = 'crispy-samosa'), 'crispy-samosa-regular', 'Regular', NULL, 9900, false),
  ((SELECT id FROM public.products WHERE slug = 'vegetable-pakora'), 'vegetable-pakora-regular', 'Regular', NULL, 14900, false),
  ((SELECT id FROM public.products WHERE slug = 'chicken-biryani'), 'chicken-biryani-regular', 'Regular', NULL, 34900, false),
  ((SELECT id FROM public.products WHERE slug = 'butter-chicken'), 'butter-chicken-regular', 'Regular', NULL, 29900, false),
  ((SELECT id FROM public.products WHERE slug = 'paneer-butter-masala'), 'paneer-butter-masala-regular', 'Regular', NULL, 24900, false),
  ((SELECT id FROM public.products WHERE slug = 'gulab-jamun'), 'gulab-jamun-regular', 'Regular', NULL, 12900, false),
  ((SELECT id FROM public.products WHERE slug = 'rice-kheer'), 'rice-kheer-regular', 'Regular', NULL, 14900, false),
  ((SELECT id FROM public.products WHERE slug = 'mango-lassi'), 'mango-lassi-regular', 'Regular', NULL, 9900, false),
  ((SELECT id FROM public.products WHERE slug = 'masala-chai'), 'masala-chai-regular', 'Regular', NULL, 7900, false)
ON CONFLICT (sku) DO NOTHING;

INSERT INTO public.business_settings (key, value)
VALUES
  ('orders_enabled', 'false'::jsonb),
  ('cod_enabled', 'false'::jsonb),
  ('razorpay_enabled', 'false'::jsonb),
  ('currency', '"INR"'::jsonb)
ON CONFLICT (key) DO NOTHING;
