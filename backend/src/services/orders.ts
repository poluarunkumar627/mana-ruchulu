import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { AuthenticatedUser } from "../auth.js";
import { ApiError } from "../errors.js";
import type { TransactionClient, TransactionalDatabase } from "../db/types.js";
import type { CreateOrderInput } from "../validators/orders.js";

type ExistingOrder = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  subtotal_paise: number;
  discount_paise: number;
  tax_paise: number;
  delivery_fee_paise: number;
  total_paise: number;
  estimated_delivery_min_minutes: number;
  estimated_delivery_max_minutes: number;
  idempotency_payload_hash: string;
  token_hash: string;
};

type ProductPrice = {
  variant_id: string;
  product_id: string;
  product_name: string;
  variant_name: string;
  price_paise: number;
  is_active: boolean;
  is_available: boolean;
  category_active: boolean;
  track_inventory: boolean;
  inventory_quantity: number | null;
};

type DeliveryZone = {
  id: string;
  area_name: string;
  delivery_fee_paise: number;
  minimum_order_paise: number;
  free_delivery_threshold_paise: number | null;
  estimated_delivery_min_minutes: number;
  estimated_delivery_max_minutes: number;
};

type Coupon = {
  id: string;
  discount_kind: "fixed" | "percentage";
  discount_value: number;
  maximum_discount_paise: number | null;
  minimum_order_paise: number;
  usage_limit: number | null;
  usage_count: number;
  starts_at: Date | null;
  ends_at: Date | null;
};

export type OrderResult = {
  orderNumber: string;
  trackingToken: string;
  status: string;
  paymentStatus: string;
  currency: "INR";
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  estimatedDeliveryMinMinutes: number;
  estimatedDeliveryMaxMinutes: number;
  idempotentReplay: boolean;
};

const booleanSchema = z.boolean();
const integerSettingSchema = z.number().int().min(0).max(10_000);
const MAX_ORDER_AMOUNT_PAISE = 2_147_483_647;

export async function createOrder(
  database: TransactionalDatabase,
  input: CreateOrderInput,
  idempotencyKey: string,
  authenticatedUser: AuthenticatedUser | null = null,
): Promise<OrderResult> {
  const { trackingToken, ...idempotentPayload } = input;
  const payloadHash = digest(JSON.stringify(idempotentPayload));
  const tokenHash = digest(trackingToken);
  const client = await database.connect();

  try {
    await client.query("BEGIN");
    try {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [idempotencyKey]);

      const previous = await client.query<ExistingOrder>(`
        SELECT
          o.id,
          o.order_number,
          o.status,
          o.payment_status,
          o.subtotal_paise,
          o.discount_paise,
          o.tax_paise,
          o.delivery_fee_paise,
          o.total_paise,
          o.estimated_delivery_min_minutes,
          o.estimated_delivery_max_minutes,
          o.idempotency_payload_hash,
          t.token_hash
        FROM public.orders o
        JOIN public.order_access_tokens t ON t.order_id = o.id
        WHERE o.idempotency_key = $1
        LIMIT 1
      `, [idempotencyKey]);
      if (previous.rows[0]) {
        const order = previous.rows[0];
        if (order.idempotency_payload_hash !== payloadHash || order.token_hash !== tokenHash) {
          throw new ApiError(409, "IDEMPOTENCY_KEY_REUSED", "This idempotency key was already used for a different request.");
        }
        await client.query("COMMIT");
        return {
          orderNumber: order.order_number,
          trackingToken,
          status: order.status,
          paymentStatus: order.payment_status,
          currency: "INR",
          subtotalPaise: order.subtotal_paise,
          discountPaise: order.discount_paise,
          taxPaise: order.tax_paise,
          deliveryFeePaise: order.delivery_fee_paise,
          totalPaise: order.total_paise,
          estimatedDeliveryMinMinutes: order.estimated_delivery_min_minutes,
          estimatedDeliveryMaxMinutes: order.estimated_delivery_max_minutes,
          idempotentReplay: true,
        };
      }

      const settings = await client.query<{ value: unknown }>(`
        SELECT value FROM public.business_settings
        WHERE key = 'orders_enabled'
        FOR SHARE
      `);
      if (!booleanSchema.safeParse(settings.rows[0]?.value).success || settings.rows[0]?.value !== true) {
        throw new ApiError(503, "ORDERS_NOT_AVAILABLE", "Online order requests are not available right now.");
      }
      const taxSettings = await client.query<{ value: unknown }>(`
        SELECT value FROM public.business_settings
        WHERE key = 'tax_basis_points'
        FOR SHARE
      `);
      const taxBasisPoints = integerSettingSchema.safeParse(taxSettings.rows[0]?.value);
      if (!taxBasisPoints.success) {
        throw new ApiError(503, "CHECKOUT_NOT_CONFIGURED", "Checkout pricing is not configured.");
      }
      const paymentSettingKey = input.paymentMethod === "cod" ? "cod_enabled" : "razorpay_enabled";
      const paymentSetting = await client.query<{ value: unknown }>(`
        SELECT value FROM public.business_settings
        WHERE key = $1
        FOR SHARE
      `, [paymentSettingKey]);
      if (paymentSetting.rows[0]?.value !== true) {
        throw new ApiError(503, "PAYMENT_METHOD_UNAVAILABLE", "This payment method is not available right now.");
      }

      const zoneResult = await client.query<DeliveryZone>(`
        SELECT
          id,
          area_name,
          delivery_fee_paise,
          minimum_order_paise,
          free_delivery_threshold_paise,
          estimated_delivery_min_minutes,
          estimated_delivery_max_minutes
        FROM public.delivery_zones
        WHERE pincode = $1 AND is_active = true
        FOR SHARE
      `, [input.address.pincode]);
      const zone = zoneResult.rows[0];
      if (!zone) {
        throw new ApiError(422, "DELIVERY_NOT_AVAILABLE", "Delivery is not available for this pincode.");
      }

      const variantIds = input.items.map((item) => item.variantId);
      const priceResult = await client.query<ProductPrice>(`
        SELECT
          v.id AS variant_id,
          p.id AS product_id,
          p.name AS product_name,
          v.name AS variant_name,
          v.price_paise,
          p.is_active,
          p.is_available AND v.is_available AS is_available,
          c.is_active AS category_active,
          v.track_inventory,
          v.inventory_quantity
        FROM public.product_variants v
        JOIN public.products p ON p.id = v.product_id
        JOIN public.categories c ON c.id = p.category_id
        WHERE v.id = ANY($1::uuid[])
        ORDER BY v.id
        FOR UPDATE OF v, p, c
      `, [variantIds]);
      if (priceResult.rows.length !== input.items.length) {
        throw new ApiError(422, "PRODUCT_UNAVAILABLE", "One or more selected products are unavailable.");
      }

      const prices = new Map(priceResult.rows.map((row) => [row.variant_id, row]));
      let subtotalPaise = 0;
      const lineItems = input.items.map((item) => {
        const product = prices.get(item.variantId);
        if (!product || !product.is_active || !product.is_available || !product.category_active) {
          throw new ApiError(422, "PRODUCT_UNAVAILABLE", "One or more selected products are unavailable.");
        }
        if (
          product.track_inventory &&
          (product.inventory_quantity === null || product.inventory_quantity < item.quantity)
        ) {
          throw new ApiError(409, "INSUFFICIENT_STOCK", `${product.product_name} is not available in the requested quantity.`);
        }
        const lineTotalPaise = product.price_paise * item.quantity;
        if (!Number.isSafeInteger(lineTotalPaise)) {
          throw new ApiError(422, "INVALID_ORDER_AMOUNT", "The requested order amount is invalid.");
        }
        subtotalPaise += lineTotalPaise;
        return { ...item, product, lineTotalPaise };
      });

      if (subtotalPaise > MAX_ORDER_AMOUNT_PAISE) {
        throw new ApiError(422, "ORDER_AMOUNT_TOO_LARGE", "The requested order amount exceeds the supported limit.");
      }
      if (subtotalPaise < zone.minimum_order_paise) {
        throw new ApiError(422, "MINIMUM_ORDER_NOT_MET", "The basket does not meet the minimum order value.");
      }

      let coupon: Coupon | null = null;
      let discountPaise = 0;
      if (input.couponCode) {
        const couponResult = await client.query<Coupon>(`
          SELECT
            id, discount_kind, discount_value, maximum_discount_paise,
            minimum_order_paise, usage_limit, usage_count, starts_at, ends_at
          FROM public.coupons
          WHERE code = $1 AND is_active = true
          FOR UPDATE
        `, [input.couponCode]);
        coupon = couponResult.rows[0] ?? null;
        const now = Date.now();
        if (
          !coupon ||
          coupon.starts_at && coupon.starts_at.getTime() > now ||
          coupon.ends_at && coupon.ends_at.getTime() <= now ||
          coupon.usage_limit !== null && coupon.usage_count >= coupon.usage_limit
        ) {
          throw new ApiError(422, "COUPON_NOT_VALID", "This coupon is not valid.");
        }
        if (subtotalPaise < coupon.minimum_order_paise) {
          throw new ApiError(422, "COUPON_MINIMUM_NOT_MET", "The basket does not meet this coupon's minimum order value.");
        }
        discountPaise = coupon.discount_kind === "fixed"
          ? coupon.discount_value
          : Math.floor(subtotalPaise * coupon.discount_value / 10_000);
        if (coupon.maximum_discount_paise !== null) {
          discountPaise = Math.min(discountPaise, coupon.maximum_discount_paise);
        }
        discountPaise = Math.min(discountPaise, subtotalPaise);
      }

      const taxableSubtotalPaise = subtotalPaise - discountPaise;
      const taxPaise = Math.round(taxableSubtotalPaise * taxBasisPoints.data / 10_000);
      const deliveryFeePaise =
        zone.free_delivery_threshold_paise !== null &&
        taxableSubtotalPaise >= zone.free_delivery_threshold_paise
          ? 0
          : zone.delivery_fee_paise;
      const totalPaise = taxableSubtotalPaise + taxPaise + deliveryFeePaise;
      if (!Number.isSafeInteger(totalPaise) || totalPaise > MAX_ORDER_AMOUNT_PAISE) {
        throw new ApiError(422, "ORDER_AMOUNT_TOO_LARGE", "The requested order amount exceeds the supported limit.");
      }

      let customerId: string | null = null;
      if (authenticatedUser?.verifiedMobile === input.customer.mobile) {
        const userResult = await client.query<{ id: string }>(`
          INSERT INTO public.users (auth_user_id, full_name, email)
          VALUES ($1, $2, $3)
          ON CONFLICT (auth_user_id) DO UPDATE
            SET full_name = EXCLUDED.full_name,
                email = COALESCE(EXCLUDED.email, public.users.email),
                updated_at = now()
          RETURNING id
        `, [authenticatedUser.id, input.customer.name, authenticatedUser.email]);
        const linkedUserId = userResult.rows[0]?.id;
        if (linkedUserId) {
          const customerResult = await client.query<{ id: string }>(`
            INSERT INTO public.customers (user_id, full_name, mobile, email)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (mobile) DO UPDATE
              SET full_name = EXCLUDED.full_name,
                  email = COALESCE(EXCLUDED.email, public.customers.email),
                  updated_at = now()
              WHERE public.customers.user_id = EXCLUDED.user_id
            RETURNING id
          `, [linkedUserId, input.customer.name, input.customer.mobile, input.customer.email]);
          customerId = customerResult.rows[0]?.id ?? null;
        }
      }

      const addressResult = await client.query<{ id: string }>(`
        INSERT INTO public.addresses (
          customer_id, recipient_name, mobile, address_line, landmark,
          city, state, pincode, delivery_instructions
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id
      `, [
        customerId,
        input.customer.name,
        input.customer.mobile,
        input.address.addressLine,
        input.address.landmark ?? null,
        input.address.city,
        input.address.state,
        input.address.pincode,
        input.address.deliveryInstructions ?? null,
      ]);
      const addressId = addressResult.rows[0]?.id;
      if (!addressId) throw new Error("Delivery address was not created.");

      const orderNumber = `MR${new Date().toISOString().slice(0, 10).replace(/-/g, "")}${randomBytes(4).toString("hex").toUpperCase()}`;
      const orderResult = await client.query<{ id: string }>(`
        INSERT INTO public.orders (
          order_number, customer_id, address_id, customer_name, customer_mobile,
          customer_email, payment_method, payment_status, subtotal_paise,
          discount_paise, tax_paise, delivery_fee_paise, total_paise, coupon_id,
          estimated_delivery_min_minutes, estimated_delivery_max_minutes,
          idempotency_key, idempotency_payload_hash
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, 'pending', $8, $9, $10, $11, $12,
          $13, $14, $15, $16, $17
        )
        RETURNING id
      `, [
        orderNumber,
        customerId,
        addressId,
        input.customer.name,
        input.customer.mobile,
        input.customer.email,
        input.paymentMethod,
        subtotalPaise,
        discountPaise,
        taxPaise,
        deliveryFeePaise,
        totalPaise,
        coupon?.id ?? null,
        zone.estimated_delivery_min_minutes,
        zone.estimated_delivery_max_minutes,
        idempotencyKey,
        payloadHash,
      ]);
      const orderId = orderResult.rows[0]?.id;
      if (!orderId) throw new Error("Order record was not created.");

      for (const item of lineItems) {
        await client.query(`
          INSERT INTO public.order_items (
            order_id, product_id, product_variant_id, product_name, variant_name,
            quantity, unit_price_paise, line_total_paise
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `, [
          orderId,
          item.product.product_id,
          item.product.variant_id,
          item.product.product_name,
          item.product.variant_name,
          item.quantity,
          item.product.price_paise,
          item.lineTotalPaise,
        ]);
        if (item.product.track_inventory) {
          await client.query(`
            UPDATE public.product_variants
            SET inventory_quantity = inventory_quantity - $2,
                is_available = inventory_quantity - $2 > 0
            WHERE id = $1
          `, [item.variantId, item.quantity]);
        }
      }

      await client.query(`
        INSERT INTO public.payments (order_id, provider, amount_paise)
        VALUES ($1, $2, $3)
      `, [orderId, input.paymentMethod === "cod" ? "cash" : "razorpay", totalPaise]);
      await client.query(`
        INSERT INTO public.order_status_history (order_id, previous_status, new_status, note)
        VALUES ($1, NULL, 'pending', 'Order request received')
      `, [orderId]);
      await client.query(`
        INSERT INTO public.order_access_tokens (order_id, token_hash, expires_at)
        VALUES ($1, $2, now() + interval '30 days')
      `, [orderId, tokenHash]);
      const notificationPayload = JSON.stringify({
        orderNumber,
        customerName: input.customer.name,
        totalPaise,
      });
      await client.query(`
        INSERT INTO public.notification_outbox (order_id, channel, template_key, recipient, payload)
        VALUES ($1, 'whatsapp', 'order_received', $2, $3::jsonb)
      `, [
        orderId,
        input.customer.mobile,
        notificationPayload,
      ]);
      if (input.customer.email) {
        await client.query(`
          INSERT INTO public.notification_outbox (order_id, channel, template_key, recipient, payload)
          VALUES ($1, 'email', 'order_received', $2, $3::jsonb)
        `, [orderId, input.customer.email, notificationPayload]);
      }

      if (coupon) {
        await client.query(`
          UPDATE public.coupons SET usage_count = usage_count + 1
          WHERE id = $1
        `, [coupon.id]);
      }
      await client.query("COMMIT");
      return {
        orderNumber,
        trackingToken,
        status: "pending",
        paymentStatus: "pending",
        currency: "INR",
        subtotalPaise,
        discountPaise,
        taxPaise,
        deliveryFeePaise,
        totalPaise,
        estimatedDeliveryMinMinutes: zone.estimated_delivery_min_minutes,
        estimatedDeliveryMaxMinutes: zone.estimated_delivery_max_minutes,
        idempotentReplay: false,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    client.release();
  }
}

export async function restoreReservedInventory(
  client: TransactionClient,
  orderId: string,
): Promise<void> {
  await client.query(`
    UPDATE public.product_variants v
    SET inventory_quantity = v.inventory_quantity + oi.quantity,
        is_available = p.is_active AND p.is_available AND c.is_active
    FROM public.order_items oi
    JOIN public.products p ON p.id = oi.product_id
    JOIN public.categories c ON c.id = p.category_id
    WHERE oi.order_id = $1
      AND v.id = oi.product_variant_id
      AND v.track_inventory = true
      AND v.inventory_quantity IS NOT NULL
  `, [orderId]);
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
