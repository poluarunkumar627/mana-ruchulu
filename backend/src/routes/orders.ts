import { createHash } from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { optionalUser } from "../auth.js";
import type { AuthClient } from "../auth.js";
import { ApiError, asyncHandler } from "../errors.js";
import type { Queryable, TransactionalDatabase } from "../db/types.js";
import { createOrder, restoreReservedInventory, type OrderResult } from "../services/orders.js";
import { createOrderSchema, orderNumberSchema } from "../validators/orders.js";

const idempotencyKeySchema = z.string().min(16).max(200).regex(/^[A-Za-z0-9._~-]+$/);

type OrderRow = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  currency: string;
  subtotal_paise: number;
  discount_paise: number;
  tax_paise: number;
  delivery_fee_paise: number;
  total_paise: number;
  estimated_delivery_min_minutes: number;
  estimated_delivery_max_minutes: number;
  created_at: Date;
  recipient_name: string;
  mobile: string;
  address_line: string;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  delivery_instructions: string | null;
};

type OrderItemRow = {
  product_name: string;
  variant_name: string;
  quantity: number;
  unit_price_paise: number;
  line_total_paise: number;
};

type StatusHistoryRow = {
  new_status: string;
  note: string | null;
  created_at: Date;
};

export function createOrdersRouter(
  database: TransactionalDatabase,
  authClient?: AuthClient,
  razorpayConfigured = false,
): Router {
  const router = Router();

  const optionalAuthentication = authClient
    ? optionalUser(authClient)
    : (_request: Request, _response: Response, next: NextFunction) => next();
  router.post("/", optionalAuthentication, asyncHandler(async (request, response) => {
    const parsedBody = createOrderSchema.safeParse(request.body);
    if (!parsedBody.success) {
      throw new ApiError(400, "INVALID_ORDER_DETAILS", "Review the customer, delivery, and item details.");
    }
    if (parsedBody.data.paymentMethod === "razorpay" && !razorpayConfigured) {
      throw new ApiError(503, "PAYMENT_PROVIDER_NOT_CONFIGURED", "Online payments are not configured.");
    }
    const parsedKey = idempotencyKeySchema.safeParse(request.get("Idempotency-Key"));
    if (!parsedKey.success) {
      throw new ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "A valid Idempotency-Key header is required.");
    }

    const result = await createOrder(
      database,
      parsedBody.data,
      parsedKey.data,
      request.authUser ?? null,
    );
    response
      .status(result.idempotentReplay ? 200 : 201)
      .json({ order: publicOrderResult(result) });
  }));

  router.get("/:orderNumber", asyncHandler(async (request, response) => {
    const orderNumber = parseOrderNumber(request.params.orderNumber);
    const tokenHash = hashOrderToken(request.get("X-Order-Access-Token"));
    const result = await database.query<OrderRow>(`
      SELECT
        o.id, o.order_number, o.status, o.payment_status, o.payment_method,
        o.currency, o.subtotal_paise, o.discount_paise, o.tax_paise,
        o.delivery_fee_paise, o.total_paise, o.estimated_delivery_min_minutes,
        o.estimated_delivery_max_minutes, o.created_at, a.recipient_name,
        a.mobile, a.address_line, a.landmark, a.city, a.state, a.pincode,
        a.delivery_instructions
      FROM public.orders o
      JOIN public.addresses a ON a.id = o.address_id
      JOIN public.order_access_tokens t ON t.order_id = o.id
      WHERE o.order_number = $1 AND t.token_hash = $2 AND t.expires_at > now()
      LIMIT 1
    `, [orderNumber, tokenHash]);
    const order = result.rows[0];
    if (!order) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");

    const [items, history] = await Promise.all([
      database.query<OrderItemRow>(`
        SELECT product_name, variant_name, quantity, unit_price_paise, line_total_paise
        FROM public.order_items
        WHERE order_id = $1
        ORDER BY created_at, id
      `, [order.id]),
      database.query<StatusHistoryRow>(`
        SELECT new_status, note, created_at
        FROM public.order_status_history
        WHERE order_id = $1
        ORDER BY created_at, id
      `, [order.id]),
    ]);

    response.json({
      order: {
        orderNumber: order.order_number,
        status: order.status,
        paymentMethod: order.payment_method,
        paymentStatus: order.payment_status,
        currency: order.currency,
        amounts: {
          subtotalPaise: order.subtotal_paise,
          discountPaise: order.discount_paise,
          taxPaise: order.tax_paise,
          deliveryFeePaise: order.delivery_fee_paise,
          totalPaise: order.total_paise,
        },
        estimatedDeliveryMinMinutes: order.estimated_delivery_min_minutes,
        estimatedDeliveryMaxMinutes: order.estimated_delivery_max_minutes,
        createdAt: order.created_at,
        deliveryAddress: {
          recipientName: order.recipient_name,
          mobile: order.mobile,
          addressLine: order.address_line,
          landmark: order.landmark,
          city: order.city,
          state: order.state,
          pincode: order.pincode.trim(),
          deliveryInstructions: order.delivery_instructions,
        },
        items: items.rows.map((item) => ({
          productName: item.product_name,
          variantName: item.variant_name,
          quantity: item.quantity,
          unitPricePaise: item.unit_price_paise,
          lineTotalPaise: item.line_total_paise,
        })),
        statusHistory: history.rows.map((item) => ({
          status: item.new_status,
          note: item.note,
          createdAt: item.created_at,
        })),
      },
    });
  }));

  router.post("/:orderNumber/cancel", asyncHandler(async (request, response) => {
    const orderNumber = parseOrderNumber(request.params.orderNumber);
    const tokenHash = hashOrderToken(request.get("X-Order-Access-Token"));
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        const orderResult = await client.query<{
          id: string;
          status: string;
          payment_status: string;
          payment_method: string;
          online_payment_started: boolean;
        }>(`
          SELECT o.id, o.status, o.payment_status, o.payment_method,
                 EXISTS (
                   SELECT 1 FROM public.payments p
                   WHERE p.order_id = o.id AND p.provider = 'razorpay'
                     AND p.provider_order_id IS NOT NULL
                 ) AS online_payment_started
          FROM public.orders o
          JOIN public.order_access_tokens t ON t.order_id = o.id
          WHERE o.order_number = $1 AND t.token_hash = $2 AND t.expires_at > now()
          FOR UPDATE OF o
        `, [orderNumber, tokenHash]);
        const order = orderResult.rows[0];
        if (!order) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
        if (
          order.payment_method === "razorpay" &&
          order.online_payment_started &&
          order.payment_status !== "failed"
        ) {
          throw new ApiError(409, "PAYMENT_RECONCILIATION_REQUIRED", "Online payment must be reconciled before cancellation.");
        }
        if (
          order.status !== "pending" ||
          !["pending", "failed"].includes(order.payment_status)
        ) {
          throw new ApiError(409, "ORDER_CANNOT_BE_CANCELLED", "This order can no longer be cancelled online.");
        }

        await restoreReservedInventory(client, order.id);
        await client.query(`
          UPDATE public.orders SET status = 'cancelled', updated_at = now()
          WHERE id = $1
        `, [order.id]);
        await client.query(`
          INSERT INTO public.order_status_history (order_id, previous_status, new_status, note)
          VALUES ($1, $2, 'cancelled', 'Cancelled by customer')
        `, [order.id, order.status]);
        await client.query("COMMIT");
        response.json({ orderNumber, status: "cancelled" });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  }));

  return router;
}

function parseOrderNumber(value: string): string {
  const parsed = orderNumberSchema.safeParse(value);
  if (!parsed.success) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
  return parsed.data;
}

function hashOrderToken(value: string | undefined): string {
  if (!value || !/^[A-Za-z0-9_-]{43,128}$/.test(value)) {
    throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
  }
  return createHash("sha256").update(value).digest("hex");
}

function publicOrderResult(result: OrderResult) {
  return {
    ...result,
    trackingToken: result.trackingToken,
  };
}
