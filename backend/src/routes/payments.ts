import { createHmac, createHash, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { ApiError, asyncHandler } from "../errors.js";
import type { TransactionalDatabase } from "../db/types.js";
import { orderNumberSchema } from "../validators/orders.js";

type PaymentOrderRow = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  total_paise: number;
};

type RazorpayOrder = {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
};

type RazorpayPayment = {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
};
const razorpayOrderSchema = z.object({
  id: z.string().regex(/^order_[A-Za-z0-9]{10,40}$/),
  amount: z.number().int().positive(),
  currency: z.literal("INR"),
  receipt: z.string().min(1).max(40),
  status: z.enum(["created", "attempted"]),
}).passthrough();

type RazorpayGateway = {
  createOrder(input: { amount: number; currency: string; receipt: string }): Promise<RazorpayOrder>;
  getPayment(paymentId: string): Promise<RazorpayPayment>;
};

const checkoutSchema = z.object({ orderNumber: orderNumberSchema }).strict();
const verifySchema = z.object({
  orderNumber: orderNumberSchema,
  providerOrderId: z.string().regex(/^order_[A-Za-z0-9]{10,40}$/),
  paymentId: z.string().regex(/^pay_[A-Za-z0-9]{10,40}$/),
  signature: z.string().regex(/^[a-f0-9]{64}$/i),
}).strict();
const paymentEntitySchema = z.object({
  id: z.string().regex(/^pay_[A-Za-z0-9]{10,40}$/),
  order_id: z.string().regex(/^order_[A-Za-z0-9]{10,40}$/),
  amount: z.number().int().nonnegative(),
  currency: z.literal("INR"),
  status: z.enum(["authorized", "captured", "failed"]),
});

export function verifyCheckoutSignature(
  secret: string,
  providerOrderId: string,
  paymentId: string,
  signature: string,
): boolean {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret)
    .update(`${providerOrderId}|${paymentId}`)
    .digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(expected, received);
}

export function verifyWebhookSignature(secret: string, rawBody: Buffer, signature: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(expected, received);
}

export function createPaymentsRouter(
  database: TransactionalDatabase,
  config: Pick<AppConfig, "razorpayKeyId" | "razorpayKeySecret" | "razorpayWebhookSecret">,
  gateway?: RazorpayGateway,
): Router {
  const router = Router();

  router.post("/create", asyncHandler(async (request, response) => {
    const parsed = checkoutSchema.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "INVALID_PAYMENT_REQUEST", "The order number is invalid.");
    const tokenHash = hashOrderToken(request.get("X-Order-Access-Token"));
    const provider = requireGateway(gateway, config);
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        const orderResult = await client.query<PaymentOrderRow>(`
          SELECT o.id, o.order_number, o.status, o.payment_status,
                 o.payment_method, o.total_paise
          FROM public.orders o
          JOIN public.order_access_tokens t ON t.order_id = o.id
          WHERE o.order_number = $1 AND t.token_hash = $2 AND t.expires_at > now()
          FOR UPDATE OF o
        `, [parsed.data.orderNumber, tokenHash]);
        const order = orderResult.rows[0];
        if (!order) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
        if (order.payment_method !== "razorpay" || order.status !== "pending") {
          throw new ApiError(409, "PAYMENT_NOT_AVAILABLE", "This order is not eligible for online payment.");
        }
        if (order.payment_status === "paid") {
          throw new ApiError(409, "PAYMENT_ALREADY_COMPLETE", "This order has already been paid.");
        }
        const setting = await client.query<{ enabled: boolean }>(`
          SELECT COALESCE((SELECT value = 'true'::jsonb
            FROM public.business_settings WHERE key = 'razorpay_enabled'), false) AS enabled
        `);
        if (!setting.rows[0]?.enabled) {
          throw new ApiError(503, "ONLINE_PAYMENT_DISABLED", "Online payments are not currently available.");
        }

        const previous = await client.query<{
          id: string;
          provider_order_id: string | null;
          status: string;
        }>(`
          SELECT id, provider_order_id, status FROM public.payments
          WHERE order_id = $1 AND provider = 'razorpay'
          ORDER BY created_at DESC LIMIT 1
          FOR UPDATE
        `, [order.id]);
        const priorPayment = previous.rows[0];
        if (priorPayment?.provider_order_id && ["pending", "authorized"].includes(priorPayment.status)) {
          await client.query("COMMIT");
          response.json({
            keyId: config.razorpayKeyId,
            providerOrderId: priorPayment.provider_order_id,
            amountPaise: order.total_paise,
            currency: "INR",
            orderNumber: order.order_number,
          });
          return;
        }

        const razorpayOrder = await provider.createOrder({
          amount: order.total_paise,
          currency: "INR",
          receipt: order.order_number,
        });
        if (
          razorpayOrder.amount !== order.total_paise ||
          razorpayOrder.currency !== "INR" ||
          razorpayOrder.receipt !== order.order_number ||
          !["created", "attempted"].includes(razorpayOrder.status)
        ) {
          throw new ApiError(502, "PAYMENT_PROVIDER_MISMATCH", "Payment provider returned inconsistent order details.");
        }

        if (priorPayment && !priorPayment.provider_order_id) {
          await client.query(`
            UPDATE public.payments
            SET provider_order_id = $2, amount_paise = $3, status = 'pending', updated_at = now()
            WHERE id = $1
          `, [priorPayment.id, razorpayOrder.id, order.total_paise]);
        } else {
          await client.query(`
            INSERT INTO public.payments (
              order_id, provider, provider_order_id, amount_paise, currency, status
            )
            VALUES ($1, 'razorpay', $2, $3, 'INR', 'pending')
          `, [order.id, razorpayOrder.id, order.total_paise]);
        }
        await client.query("COMMIT");
        response.status(201).json({
          keyId: config.razorpayKeyId,
          providerOrderId: razorpayOrder.id,
          amountPaise: order.total_paise,
          currency: "INR",
          orderNumber: order.order_number,
        });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  }));

  router.post("/verify", asyncHandler(async (request, response) => {
    const parsed = verifySchema.safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "INVALID_PAYMENT_VERIFICATION", "The payment details are invalid.");
    const tokenHash = hashOrderToken(request.get("X-Order-Access-Token"));
    const provider = requireGateway(gateway, config);
    const keySecret = requirePaymentSecret(config);
    if (!verifyCheckoutSignature(
      keySecret,
      parsed.data.providerOrderId,
      parsed.data.paymentId,
      parsed.data.signature,
    )) {
      throw new ApiError(400, "INVALID_PAYMENT_SIGNATURE", "The payment signature could not be verified.");
    }

    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        const result = await client.query<PaymentOrderRow & {
          payment_id: string;
          payment_record_status: string;
        }>(`
          SELECT o.id, o.order_number, o.status, o.payment_status,
                 o.payment_method, o.total_paise, p.id AS payment_id,
                 p.status AS payment_record_status
          FROM public.orders o
          JOIN public.order_access_tokens t ON t.order_id = o.id
          JOIN public.payments p ON p.order_id = o.id
          WHERE o.order_number = $1 AND t.token_hash = $2 AND t.expires_at > now()
            AND p.provider = 'razorpay' AND p.provider_order_id = $3
          FOR UPDATE OF o, p
        `, [parsed.data.orderNumber, tokenHash, parsed.data.providerOrderId]);
        const order = result.rows[0];
        if (!order || order.payment_method !== "razorpay") {
          throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
        }

        const providerPayment = await provider.getPayment(parsed.data.paymentId);
        if (
          providerPayment.id !== parsed.data.paymentId ||
          providerPayment.order_id !== parsed.data.providerOrderId ||
          providerPayment.amount !== order.total_paise ||
          providerPayment.currency !== "INR"
        ) {
          throw new ApiError(409, "PAYMENT_DETAILS_MISMATCH", "Payment details do not match this order.");
        }
        const status = providerPayment.status === "captured"
          ? "paid"
          : providerPayment.status === "authorized"
            ? "authorized"
            : "failed";
        await client.query(`
          UPDATE public.payments
          SET provider_payment_id = $2,
            status = CASE WHEN status = 'paid' THEN 'paid' ELSE $3::public.payment_status END,
            signature_verified = true, updated_at = now()
          WHERE id = $1
        `, [order.payment_id, providerPayment.id, status]);
        await client.query(`
          UPDATE public.orders
          SET payment_status = CASE
              WHEN payment_status = 'paid' THEN 'paid'
              ELSE $2::public.payment_status
            END,
            updated_at = now()
          WHERE id = $1
        `, [order.id, status]);
        await client.query("COMMIT");
        response.json({
          orderNumber: order.order_number,
          paymentStatus: order.payment_status === "paid" || order.payment_record_status === "paid"
            ? "paid"
            : status,
        });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  }));

  router.post("/webhook", asyncHandler(async (request, response) => {
    const secret = config.razorpayWebhookSecret;
    if (!secret) throw new ApiError(503, "WEBHOOK_NOT_CONFIGURED", "Payment webhooks are not configured.");
    const rawBody = request.rawBody;
    const signature = request.get("X-Razorpay-Signature") ?? "";
    const eventId = request.get("X-Razorpay-Event-Id") ?? "";
    if (!rawBody || !verifyWebhookSignature(secret, rawBody, signature)) {
      throw new ApiError(400, "INVALID_WEBHOOK_SIGNATURE", "The payment webhook signature is invalid.");
    }
    if (!/^[A-Za-z0-9._-]{1,200}$/.test(eventId)) {
      throw new ApiError(400, "INVALID_WEBHOOK_EVENT_ID", "The payment webhook event ID is invalid.");
    }
    const parsedBody = z.object({ event: z.string().min(1).max(100) }).passthrough().safeParse(request.body);
    if (!parsedBody.success) throw new ApiError(400, "INVALID_WEBHOOK_BODY", "The payment webhook body is invalid.");
    const event = parsedBody.data.event;
    let payment: RazorpayPayment | null = null;
    if (["payment.authorized", "payment.captured", "payment.failed"].includes(event)) {
      const parsedPayment = z.object({
        payload: z.object({ payment: z.object({ entity: paymentEntitySchema }) }),
      }).safeParse(request.body);
      if (!parsedPayment.success) throw new ApiError(400, "INVALID_WEBHOOK_BODY", "The payment event details are invalid.");
      payment = parsedPayment.data.payload.payment.entity;
    }

    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        const inserted = await client.query<{ id: string }>(`
          INSERT INTO public.payment_webhook_events (
            provider, provider_event_id, event_type
          )
          VALUES ('razorpay', $1, $2)
          ON CONFLICT (provider_event_id) DO NOTHING
          RETURNING id
        `, [eventId, event]);
        if (!inserted.rows[0]) {
          await client.query("COMMIT");
          response.json({ received: true, duplicate: true });
          return;
        }

        if (payment) {
          const result = await client.query<{
            id: string;
            order_id: string;
            amount_paise: number;
            currency: string;
            status: string;
          }>(`
            SELECT p.id, p.order_id, p.amount_paise, p.currency, p.status
            FROM public.payments p
            JOIN public.orders o ON o.id = p.order_id
            WHERE p.provider = 'razorpay' AND p.provider_order_id = $1
            FOR UPDATE OF p, o
          `, [payment.order_id]);
          const localPayment = result.rows[0];
          if (
            !localPayment ||
            localPayment.amount_paise !== payment.amount ||
            localPayment.currency.trim() !== payment.currency
          ) {
            throw new ApiError(404, "PAYMENT_NOT_FOUND", "No matching payment was found.");
          }
          const status = payment.status === "captured"
            ? "paid"
            : payment.status === "authorized"
              ? "authorized"
              : "failed";
          if (localPayment.status !== "paid" || status === "paid") {
            await client.query(`
              UPDATE public.payments
              SET provider_payment_id = $2, status = $3, signature_verified = true, updated_at = now()
              WHERE id = $1
            `, [localPayment.id, payment.id, status]);
          }
          await client.query(`
            UPDATE public.orders
            SET payment_status = CASE
                  WHEN payment_status = 'paid' THEN 'paid'
                  ELSE $2::public.payment_status
                END,
                updated_at = now()
            WHERE id = $1
          `, [localPayment.order_id, status]);
        }
        await client.query(`
          UPDATE public.payment_webhook_events SET processed_at = now()
          WHERE id = $1
        `, [inserted.rows[0].id]);
        await client.query("COMMIT");
        response.json({ received: true, duplicate: false });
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

export function createRazorpayGateway(keyId: string, keySecret: string): RazorpayGateway {
  const authorization = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
  return {
    async createOrder(input) {
      const payload = await requestRazorpay("/orders", authorization, {
        method: "POST",
        body: JSON.stringify(input),
      });
      const result = razorpayOrderSchema.safeParse(payload);
      if (!result.success) {
        throw new ApiError(502, "PAYMENT_PROVIDER_RESPONSE_INVALID", "The payment provider returned invalid order details.");
      }
      return result.data;
    },
    async getPayment(paymentId) {
      const payload = await requestRazorpay(
        `/payments/${encodeURIComponent(paymentId)}`,
        authorization,
      );
      const result = paymentEntitySchema.safeParse(payload);
      if (!result.success) {
        throw new ApiError(502, "PAYMENT_PROVIDER_RESPONSE_INVALID", "The payment provider returned invalid payment details.");
      }
      return result.data;
    },
  };
}

async function requestRazorpay(
  path: string,
  authorization: string,
  init?: RequestInit,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`https://api.razorpay.com/v1${path}`, {
      ...init,
      headers: {
        Authorization: authorization,
        "Content-Type": "application/json",
        ...init?.headers,
      },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new ApiError(502, "PAYMENT_PROVIDER_UNAVAILABLE", "The payment provider could not be reached.");
  }
  if (!response.ok) {
    throw new ApiError(502, "PAYMENT_PROVIDER_ERROR", "The payment provider rejected the request.");
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(502, "PAYMENT_PROVIDER_RESPONSE_INVALID", "The payment provider returned an invalid response.");
  }
  return payload;
}

function requireGateway(
  gateway: RazorpayGateway | undefined,
  config: Pick<AppConfig, "razorpayKeyId" | "razorpayKeySecret">,
): RazorpayGateway {
  if (!gateway || !config.razorpayKeyId || !config.razorpayKeySecret) {
    throw new ApiError(503, "PAYMENT_PROVIDER_NOT_CONFIGURED", "Online payments are not configured.");
  }
  return gateway;
}

function requirePaymentSecret(config: Pick<AppConfig, "razorpayKeySecret">): string {
  if (!config.razorpayKeySecret) {
    throw new ApiError(503, "PAYMENT_PROVIDER_NOT_CONFIGURED", "Online payments are not configured.");
  }
  return config.razorpayKeySecret;
}

function hashOrderToken(value: string | undefined): string {
  if (!value || !/^[A-Za-z0-9_-]{43,128}$/.test(value)) {
    throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
  }
  return createHash("sha256").update(value).digest("hex");
}
