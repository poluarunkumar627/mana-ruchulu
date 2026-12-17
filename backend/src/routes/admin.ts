import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { ApiError, asyncHandler } from "../errors.js";
import type { TransactionalDatabase } from "../db/types.js";
import { restoreReservedInventory } from "../services/orders.js";

const orderStatuses = [
  "pending",
  "confirmed",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
  "delivered",
  "cancelled",
] as const;
const statusSchema = z.enum(orderStatuses);
const uuidSchema = z.string().uuid();
const dateSchema = z.iso.date();
const adminRoleSchema = z.enum(["owner", "manager", "kitchen", "support"]);
const reportRangeSchema = z.object({
  from: dateSchema,
  to: dateSchema,
}).strict().refine((range) => {
  const start = Date.parse(`${range.from}T00:00:00Z`);
  const end = Date.parse(`${range.to}T00:00:00Z`);
  return end >= start && end - start <= 365 * 24 * 60 * 60 * 1000;
});

type AdminOrderSummary = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string;
  customer_name: string;
  customer_mobile: string;
  total_paise: number;
  created_at: Date;
};

type StatusUpdateOrder = {
  id: string;
  order_number: string;
  status: typeof orderStatuses[number];
  payment_status: string;
  payment_method: string;
  online_payment_started: boolean;
  customer_name: string;
  customer_mobile: string;
  customer_email: string | null;
};

const statusTransitions: Record<string, readonly string[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready_for_pickup"],
  ready_for_pickup: ["out_for_delivery"],
  out_for_delivery: ["delivered"],
  delivered: [],
  cancelled: [],
};

export function createAdminRouter(
  database: TransactionalDatabase,
): Router {
  const router = Router();

  router.get("/me", asyncHandler(async (request, response) => {
    response.json({ role: request.adminRole });
  }));

  router.get("/dashboard", asyncHandler(async (_request, response) => {
    const [counts, revenue, popularProducts] = await Promise.all([
      database.query<{
        total_orders: string;
        pending_orders: string;
        delivered_orders: string;
        cancelled_orders: string;
      }>(`
        SELECT
          count(*)::text AS total_orders,
          count(*) FILTER (WHERE status = 'pending')::text AS pending_orders,
          count(*) FILTER (WHERE status = 'delivered')::text AS delivered_orders,
          count(*) FILTER (WHERE status = 'cancelled')::text AS cancelled_orders
        FROM public.orders
      `),
      database.query<{ revenue_paise: string }>(`
        SELECT COALESCE(sum(total_paise), 0)::text AS revenue_paise
        FROM public.orders
        WHERE payment_status = 'paid'
          AND created_at >= (
            date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata')
            AT TIME ZONE 'Asia/Kolkata'
          )
      `),
      database.query<{ product_name: string; quantity_sold: string }>(`
        SELECT oi.product_name, sum(oi.quantity)::text AS quantity_sold
        FROM public.order_items oi
        JOIN public.orders o ON o.id = oi.order_id
        WHERE o.status <> 'cancelled'
        GROUP BY oi.product_name
        ORDER BY sum(oi.quantity) DESC, oi.product_name
        LIMIT 5
      `),
    ]);

    response.json({
      dashboard: {
        totalOrders: safeInteger(counts.rows[0]?.total_orders ?? "0"),
        todayRevenuePaise: safeInteger(revenue.rows[0]?.revenue_paise ?? "0"),
        pendingOrders: safeInteger(counts.rows[0]?.pending_orders ?? "0"),
        deliveredOrders: safeInteger(counts.rows[0]?.delivered_orders ?? "0"),
        cancelledOrders: safeInteger(counts.rows[0]?.cancelled_orders ?? "0"),
        currency: "INR",
        popularProducts: popularProducts.rows.map((row) => ({
          name: row.product_name,
          quantitySold: safeInteger(row.quantity_sold),
        })),
      },
    });
  }));

  router.get("/orders", asyncHandler(async (request, response) => {
    const parsed = z.object({
      status: statusSchema.optional(),
      from: dateSchema.optional(),
      to: dateSchema.optional(),
      search: z.string().trim().max(100).optional(),
      page: z.coerce.number().int().min(1).max(10_000).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }).safeParse(request.query);
    if (!parsed.success) throw new ApiError(400, "INVALID_ORDER_FILTER", "The order filters are invalid.");
    const filters = parsed.data;
    if (filters.from && filters.to && filters.from > filters.to) {
      throw new ApiError(400, "INVALID_DATE_RANGE", "The start date must not be after the end date.");
    }

    const values = [
      filters.status ?? null,
      filters.from ?? null,
      filters.to ?? null,
      filters.search || null,
    ];
    const where = `
      WHERE ($1::text IS NULL OR o.status::text = $1)
        AND ($2::date IS NULL OR o.created_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata'))
        AND ($3::date IS NULL OR o.created_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'))
        AND (
          $4::text IS NULL OR
          position(lower($4) in lower(o.order_number || ' ' || o.customer_name || ' ' || o.customer_mobile)) > 0
        )
    `;
    const [rows, count] = await Promise.all([
      database.query<AdminOrderSummary>(`
        SELECT
          o.id, o.order_number, o.status, o.payment_status, o.payment_method,
          o.customer_name, o.customer_mobile, o.total_paise, o.created_at
        FROM public.orders o
        ${where}
        ORDER BY o.created_at DESC
        LIMIT $5 OFFSET $6
      `, [...values, filters.limit, (filters.page - 1) * filters.limit]),
      database.query<{ count: string }>(`
        SELECT count(*)::text AS count FROM public.orders o ${where}
      `, values),
    ]);

    response.json({
      orders: rows.rows.map((order) => ({
        id: order.id,
        orderNumber: order.order_number,
        status: order.status,
        paymentStatus: order.payment_status,
        paymentMethod: order.payment_method,
        customer: { name: order.customer_name, mobile: order.customer_mobile },
        totalPaise: order.total_paise,
        currency: "INR",
        createdAt: order.created_at,
      })),
      page: filters.page,
      limit: filters.limit,
      total: safeInteger(count.rows[0]?.count ?? "0"),
    });
  }));

  router.get("/orders/:id", asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const orderResult = await database.query<AdminOrderSummary & {
      customer_email: string | null;
      subtotal_paise: number;
      discount_paise: number;
      tax_paise: number;
      delivery_fee_paise: number;
      address_line: string;
      landmark: string | null;
      city: string;
      state: string;
      pincode: string;
      delivery_instructions: string | null;
    }>(`
      SELECT
        o.id, o.order_number, o.status, o.payment_status, o.payment_method,
        o.customer_name, o.customer_mobile, o.customer_email, o.total_paise,
        o.subtotal_paise, o.discount_paise, o.tax_paise, o.delivery_fee_paise,
        o.created_at, a.address_line, a.landmark, a.city, a.state, a.pincode,
        a.delivery_instructions
      FROM public.orders o
      JOIN public.addresses a ON a.id = o.address_id
      WHERE o.id = $1
      LIMIT 1
    `, [id]);
    const order = orderResult.rows[0];
    if (!order) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");

    const [items, payments, history] = await Promise.all([
      database.query<{
        product_name: string;
        variant_name: string;
        quantity: number;
        unit_price_paise: number;
        line_total_paise: number;
      }>(`
        SELECT product_name, variant_name, quantity, unit_price_paise, line_total_paise
        FROM public.order_items WHERE order_id = $1 ORDER BY created_at, id
      `, [id]),
      database.query<{
        provider: string;
        amount_paise: number;
        status: string;
        refunded_paise: number;
      }>(`
        SELECT provider, amount_paise, status, refunded_paise
        FROM public.payments WHERE order_id = $1 ORDER BY created_at DESC
      `, [id]),
      database.query<{
        previous_status: string | null;
        new_status: string;
        note: string | null;
        created_at: Date;
      }>(`
        SELECT previous_status, new_status, note, created_at
        FROM public.order_status_history WHERE order_id = $1 ORDER BY created_at, id
      `, [id]),
    ]);

    response.json({
      order: {
        id: order.id,
        orderNumber: order.order_number,
        status: order.status,
        paymentStatus: order.payment_status,
        paymentMethod: order.payment_method,
        customer: {
          name: order.customer_name,
          mobile: order.customer_mobile,
          email: order.customer_email,
        },
        address: {
          addressLine: order.address_line,
          landmark: order.landmark,
          city: order.city,
          state: order.state,
          pincode: order.pincode.trim(),
          instructions: order.delivery_instructions,
        },
        amounts: {
          subtotalPaise: order.subtotal_paise,
          discountPaise: order.discount_paise,
          taxPaise: order.tax_paise,
          deliveryFeePaise: order.delivery_fee_paise,
          totalPaise: order.total_paise,
          currency: "INR",
        },
        items: items.rows,
        payments: payments.rows,
        statusHistory: history.rows,
        createdAt: order.created_at,
      },
    });
  }));

  router.patch("/orders/:id/status", asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const parsed = z.object({
      status: statusSchema,
      note: z.string().trim().max(500).optional(),
    }).strict().safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "INVALID_ORDER_STATUS", "The requested status update is invalid.");
    const nextStatus = parsed.data.status;
    const client = await database.connect();

    try {
      await client.query("BEGIN");
      try {
        const orderResult = await client.query<StatusUpdateOrder>(`
          SELECT
            id, order_number, status, payment_status, payment_method, customer_name,
            customer_mobile, customer_email,
            EXISTS (
              SELECT 1 FROM public.payments p
              WHERE p.order_id = public.orders.id AND p.provider = 'razorpay'
                AND p.provider_order_id IS NOT NULL
            ) AS online_payment_started
          FROM public.orders
          WHERE id = $1
          FOR UPDATE
        `, [id]);
        const order = orderResult.rows[0];
        if (!order) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
        if (order.status === nextStatus) {
          await client.query("COMMIT");
          response.json({ orderId: id, status: nextStatus, unchanged: true });
          return;
        }
        if (!statusTransitions[order.status]?.includes(nextStatus)) {
          throw new ApiError(409, "INVALID_STATUS_TRANSITION", "This order cannot move to the requested status.");
        }
        if (!roleCanSetStatus(request.adminRole, nextStatus)) {
          throw new ApiError(403, "STATUS_PERMISSION_DENIED", "Your admin role cannot set this status.");
        }
        if (
          nextStatus === "confirmed" &&
          order.payment_method === "razorpay" &&
          order.payment_status !== "paid"
        ) {
          throw new ApiError(409, "PAYMENT_REQUIRED", "Online payment must be verified before confirming this order.");
        }
        if (
          nextStatus === "cancelled" &&
          order.payment_method === "razorpay" &&
          order.online_payment_started &&
          order.payment_status !== "failed"
        ) {
          throw new ApiError(409, "PAYMENT_RECONCILIATION_REQUIRED", "Online payment must be reconciled before cancellation.");
        }
        if (
          nextStatus === "cancelled" &&
          !["pending", "failed"].includes(order.payment_status)
        ) {
          throw new ApiError(409, "REFUND_REQUIRED", "This order needs payment reconciliation before cancellation.");
        }

        const userResult = await client.query<{ id: string }>(`
          SELECT id FROM public.users WHERE auth_user_id = $1 LIMIT 1
        `, [request.authUser?.id ?? ""]);
        const changedBy = userResult.rows[0]?.id;
        if (!changedBy) {
          throw new ApiError(403, "ADMIN_PROFILE_REQUIRED", "Your admin profile is not configured.");
        }
        await client.query(`
          UPDATE public.orders SET status = $2, updated_at = now()
          WHERE id = $1
        `, [id, nextStatus]);
        await client.query(`
          INSERT INTO public.order_status_history (
            order_id, previous_status, new_status, changed_by_user_id, note
          )
          VALUES ($1, $2, $3, $4, $5)
        `, [id, order.status, nextStatus, changedBy, parsed.data.note ?? null]);

        if (nextStatus === "cancelled") {
          await restoreReservedInventory(client, id);
        }
        await queueStatusNotification(client, order, nextStatus);
        await client.query("COMMIT");
        response.json({ orderId: id, status: nextStatus, unchanged: false });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  }));

  router.post("/orders/:id/collect-cash", requireCashCollectionRole, asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const parsed = z.object({ collected: z.literal(true) }).strict().safeParse(request.body);
    if (!parsed.success) {
      throw new ApiError(400, "CASH_COLLECTION_CONFIRMATION_REQUIRED", "Confirm that cash was physically collected.");
    }
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        const orderResult = await client.query<{
          id: string;
          order_number: string;
          status: string;
          payment_method: string;
          payment_status: string;
        }>(`
          SELECT id, order_number, status, payment_method, payment_status
          FROM public.orders WHERE id = $1 FOR UPDATE
        `, [id]);
        const order = orderResult.rows[0];
        if (!order) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
        if (order.payment_method !== "cod") {
          throw new ApiError(409, "NOT_A_COD_ORDER", "Cash collection is only available for COD orders.");
        }
        if (!["out_for_delivery", "delivered"].includes(order.status)) {
          throw new ApiError(409, "ORDER_NOT_DELIVERED", "COD can only be collected during delivery.");
        }
        if (order.payment_status === "paid") {
          await client.query("COMMIT");
          response.json({ orderNumber: order.order_number, paymentStatus: "paid", unchanged: true });
          return;
        }
        const payment = await client.query<{ id: string }>(`
          SELECT id FROM public.payments
          WHERE order_id = $1 AND provider = 'cash'
          ORDER BY created_at DESC LIMIT 1 FOR UPDATE
        `, [id]);
        const paymentId = payment.rows[0]?.id;
        if (!paymentId) throw new ApiError(409, "CASH_PAYMENT_RECORD_MISSING", "The COD payment record is missing.");
        await client.query(`
          UPDATE public.payments SET status = 'paid', updated_at = now()
          WHERE id = $1
        `, [paymentId]);
        await client.query(`
          UPDATE public.orders SET payment_status = 'paid', updated_at = now()
          WHERE id = $1
        `, [id]);
        await client.query("COMMIT");
        response.json({ orderNumber: order.order_number, paymentStatus: "paid", unchanged: false });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  }));

  router.get("/users", requireOwner, asyncHandler(async (_request, response) => {
    const result = await database.query(`
      SELECT a.id, u.auth_user_id, u.full_name, u.email, a.role, a.is_active,
             a.created_at, a.updated_at
      FROM public.admin_users a
      JOIN public.users u ON u.id = a.user_id
      ORDER BY a.created_at, u.full_name
    `);
    response.json({ admins: result.rows });
  }));

  router.post("/users", requireOwner, asyncHandler(async (request, response) => {
    const parsed = z.object({
      authUserId: uuidSchema,
      fullName: z.string().trim().min(1).max(120),
      role: adminRoleSchema,
    }).strict().safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "INVALID_ADMIN_USER", "Review the admin account details.");
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        await client.query("SELECT pg_advisory_xact_lock(486217, 1)");
        const authUser = await client.query<{ id: string; email: string | null }>(
          "SELECT id, email FROM auth.users WHERE id = $1 FOR SHARE",
          [parsed.data.authUserId],
        );
        if (!authUser.rows[0]) {
          throw new ApiError(404, "AUTH_USER_NOT_FOUND", "That user must register before admin access is granted.");
        }
        const user = await client.query<{ id: string }>(`
          INSERT INTO public.users (auth_user_id, full_name, email)
          VALUES ($1, $2, $3)
          ON CONFLICT (auth_user_id) DO UPDATE
          SET full_name = EXCLUDED.full_name, email = EXCLUDED.email, updated_at = now()
          RETURNING id
        `, [authUser.rows[0].id, parsed.data.fullName, authUser.rows[0].email]);
        const userId = user.rows[0]?.id;
        if (!userId) throw new Error("Admin user profile was not created.");
        const existing = await client.query<{ id: string; role: string; is_active: boolean }>(
          "SELECT id, role, is_active FROM public.admin_users WHERE user_id = $1 FOR UPDATE",
          [userId],
        );
        if (
          existing.rows[0]?.role === "owner" &&
          existing.rows[0].is_active &&
          parsed.data.role !== "owner"
        ) {
          await ensureAnotherActiveOwner(client, existing.rows[0].id);
        }
        const admin = await client.query(`
          INSERT INTO public.admin_users (user_id, role, is_active)
          VALUES ($1, $2, true)
          ON CONFLICT (user_id) DO UPDATE
          SET role = EXCLUDED.role, is_active = true, updated_at = now()
          RETURNING id, user_id, role, is_active
        `, [userId, parsed.data.role]);
        await client.query("COMMIT");
        response.status(201).json({ admin: admin.rows[0] });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  }));

  router.patch("/users/:id/role", requireOwner, asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const parsed = z.object({ role: adminRoleSchema }).strict().safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "INVALID_ADMIN_ROLE", "Choose a valid admin role.");
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        await client.query("SELECT pg_advisory_xact_lock(486217, 1)");
        const current = await client.query<{ role: string; is_active: boolean }>(
          "SELECT role, is_active FROM public.admin_users WHERE id = $1 FOR UPDATE",
          [id],
        );
        if (!current.rows[0]) throw new ApiError(404, "ADMIN_NOT_FOUND", "Admin account not found.");
        if (current.rows[0].role === "owner" && current.rows[0].is_active && parsed.data.role !== "owner") {
          await ensureAnotherActiveOwner(client, id);
        }
        const updated = await client.query(`
          UPDATE public.admin_users SET role = $2, updated_at = now()
          WHERE id = $1 RETURNING id, role, is_active
        `, [id, parsed.data.role]);
        await client.query("COMMIT");
        response.json({ admin: updated.rows[0] });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  }));

  router.patch("/users/:id/active", requireOwner, asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const parsed = z.object({ isActive: z.boolean() }).strict().safeParse(request.body);
    if (!parsed.success) throw new ApiError(400, "INVALID_ADMIN_STATUS", "Choose whether the admin account is active.");
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        await client.query("SELECT pg_advisory_xact_lock(486217, 1)");
        const current = await client.query<{
          user_id: string;
          auth_user_id: string;
          role: string;
          is_active: boolean;
        }>(`
          SELECT a.user_id, u.auth_user_id, a.role, a.is_active
          FROM public.admin_users a
          JOIN public.users u ON u.id = a.user_id
          WHERE a.id = $1
          FOR UPDATE OF a
        `, [id]);
        const admin = current.rows[0];
        if (!admin) throw new ApiError(404, "ADMIN_NOT_FOUND", "Admin account not found.");
        if (admin.auth_user_id === (request.authUser?.id ?? "") && !parsed.data.isActive) {
          throw new ApiError(409, "CANNOT_DEACTIVATE_SELF", "Another owner must deactivate your own account.");
        }
        if (admin.role === "owner" && admin.is_active && !parsed.data.isActive) {
          await ensureAnotherActiveOwner(client, id);
        }
        const updated = await client.query(`
          UPDATE public.admin_users SET is_active = $2, updated_at = now()
          WHERE id = $1 RETURNING id, role, is_active
        `, [id, parsed.data.isActive]);
        await client.query("COMMIT");
        response.json({ admin: updated.rows[0] });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  }));

  router.get("/customers", asyncHandler(async (request, response) => {
    const search = z.string().trim().min(1).max(64).safeParse(request.query.search);
    if (!search.success) {
      throw new ApiError(400, "INVALID_SEARCH", "Enter a customer mobile number or name.");
    }
    const result = await database.query(`
      SELECT
        c.id, c.full_name, c.mobile AS mobile_e164, c.email, c.created_at,
        count(o.id)::text AS order_count,
        max(o.created_at) AS last_order_at
      FROM public.customers c
      LEFT JOIN public.orders o ON o.customer_id = c.id
      WHERE c.mobile ILIKE $1 OR c.full_name ILIKE $1
      GROUP BY c.id
      ORDER BY last_order_at DESC NULLS LAST, c.full_name
      LIMIT 50
    `, [`%${escapeLike(search.data)}%`]);
    response.json({ customers: result.rows });
  }));

  router.get("/customers/:id/orders", asyncHandler(async (request, response) => {
    const customerId = parseUuid(request.params.id);
    const result = await database.query(`
      SELECT id, order_number, status, payment_status, payment_method,
             total_paise, currency, created_at
      FROM public.orders
      WHERE customer_id = $1
      ORDER BY created_at DESC
      LIMIT 100
    `, [customerId]);
    response.json({ orders: result.rows });
  }));

  router.get("/reports/sales", asyncHandler(async (request, response) => {
    const range = parseReportRange(request.query);
    const result = await database.query(`
      SELECT
        (created_at AT TIME ZONE 'Asia/Kolkata')::date::text AS business_date,
        count(*)::text AS order_count,
        count(*) FILTER (WHERE status = 'cancelled')::text AS cancelled_count,
        COALESCE(sum(total_paise) FILTER (WHERE payment_status = 'paid'), 0)::text AS revenue_paise
      FROM public.orders
      WHERE created_at >= (($1::date)::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND created_at < ((($2::date + 1)::timestamp) AT TIME ZONE 'Asia/Kolkata')
      GROUP BY business_date
      ORDER BY business_date
    `, [range.from, range.to]);
    response.json({ sales: result.rows });
  }));

  router.get("/reports/monthly", asyncHandler(async (request, response) => {
    const range = parseReportRange(request.query);
    const result = await database.query(`
      SELECT
        to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS business_month,
        count(*)::text AS order_count,
        count(*) FILTER (WHERE status = 'cancelled')::text AS cancelled_count,
        COALESCE(sum(total_paise) FILTER (WHERE payment_status = 'paid'), 0)::text AS revenue_paise
      FROM public.orders
      WHERE created_at >= (($1::date)::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND created_at < ((($2::date + 1)::timestamp) AT TIME ZONE 'Asia/Kolkata')
      GROUP BY business_month
      ORDER BY business_month
    `, [range.from, range.to]);
    response.json({ months: result.rows });
  }));

  router.get("/reports/products", asyncHandler(async (request, response) => {
    const range = parseReportRange(request.query);
    const result = await database.query(`
      SELECT
        oi.product_id,
        oi.product_name,
        sum(oi.quantity)::text AS units_sold,
        sum(oi.line_total_paise)::text AS gross_sales_paise
      FROM public.order_items oi
      JOIN public.orders o ON o.id = oi.order_id
      WHERE o.status <> 'cancelled'
        AND o.created_at >= (($1::date)::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND o.created_at < ((($2::date + 1)::timestamp) AT TIME ZONE 'Asia/Kolkata')
      GROUP BY oi.product_id, oi.product_name
      ORDER BY sum(oi.quantity) DESC, oi.product_name
    `, [range.from, range.to]);
    response.json({ products: result.rows });
  }));

  router.get("/reports/statuses", asyncHandler(async (request, response) => {
    const range = parseReportRange(request.query);
    const result = await database.query(`
      SELECT status, count(*)::text AS order_count
      FROM public.orders
      WHERE created_at >= (($1::date)::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND created_at < ((($2::date + 1)::timestamp) AT TIME ZONE 'Asia/Kolkata')
      GROUP BY status ORDER BY status
    `, [range.from, range.to]);
    response.json({ statuses: result.rows });
  }));

  router.get("/reports/orders.csv", asyncHandler(async (request, response) => {
    const range = parseReportRange(request.query);
    const result = await database.query(`
      SELECT order_number, created_at, status, customer_name, customer_mobile,
             payment_method, payment_status, total_paise
      FROM public.orders
      WHERE created_at >= (($1::date)::timestamp AT TIME ZONE 'Asia/Kolkata')
        AND created_at < ((($2::date + 1)::timestamp) AT TIME ZONE 'Asia/Kolkata')
      ORDER BY created_at DESC
      LIMIT 10000
    `, [range.from, range.to]);
    const columns = [
      "order_number", "created_at", "status", "customer_name",
      "customer_mobile", "payment_method", "payment_status", "total_paise",
    ];
    const rows = result.rows.map((row) => columns.map((column) => csvCell(row[column])).join(","));
    response
      .type("text/csv")
      .attachment(`mana-ruchulu-orders-${range.from}-to-${range.to}.csv`)
      .send([columns.join(","), ...rows].join("\r\n"));
  }));

  return router;
}

function parseUuid(value: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) throw new ApiError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.");
  return parsed.data;
}

function parseReportRange(query: unknown): z.infer<typeof reportRangeSchema> {
  const parsed = reportRangeSchema.safeParse(query);
  if (!parsed.success) {
    throw new ApiError(400, "INVALID_REPORT_RANGE", "Use valid from/to dates within a 366-day range.");
  }
  return parsed.data;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

const requireOwner: RequestHandler = (request, _response, next) => {
  if (request.adminRole !== "owner") {
    next(new ApiError(403, "OWNER_PERMISSION_REQUIRED", "Only an owner can manage admin accounts."));
    return;
  }
  next();
};

const requireCashCollectionRole: RequestHandler = (request, _response, next) => {
  if (!["owner", "manager", "support"].includes(request.adminRole ?? "")) {
    next(new ApiError(403, "CASH_COLLECTION_PERMISSION_DENIED", "Your admin role cannot record cash collection."));
    return;
  }
  next();
};

async function ensureAnotherActiveOwner(
  client: Awaited<ReturnType<TransactionalDatabase["connect"]>>,
  excludingAdminId: string,
): Promise<void> {
  const result = await client.query<{ active_owners: string }>(`
    SELECT count(*)::text AS active_owners
    FROM public.admin_users
    WHERE role = 'owner' AND is_active = true AND id <> $1
  `, [excludingAdminId]);
  if (result.rows[0]?.active_owners === "0") {
    throw new ApiError(409, "LAST_ACTIVE_OWNER", "At least one active owner account must remain.");
  }
}

function safeInteger(value: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new ApiError(500, "INVALID_AGGREGATE", "A database aggregate is outside the supported range.");
  }
  return parsed;
}

function roleCanSetStatus(role: string | undefined, status: string): boolean {
  if (role === "owner" || role === "manager") return true;
  if (role === "kitchen") return ["preparing", "ready_for_pickup"].includes(status);
  if (role === "support") return ["confirmed", "cancelled"].includes(status);
  return false;
}

async function queueStatusNotification(
  client: Awaited<ReturnType<TransactionalDatabase["connect"]>>,
  order: StatusUpdateOrder,
  status: string,
): Promise<void> {
  const templateKey = ({
    confirmed: "order_confirmed",
    out_for_delivery: "order_dispatched",
    delivered: "order_delivered",
    cancelled: "order_cancelled",
  } as Record<string, string>)[status];
  if (!templateKey) return;
  const payload = JSON.stringify({
    orderNumber: order.order_number,
    customerName: order.customer_name,
    status,
  });
  await client.query(`
    INSERT INTO public.notification_outbox (order_id, channel, template_key, recipient, payload)
    VALUES ($1, 'whatsapp', $2, $3, $4::jsonb)
  `, [order.id, templateKey, order.customer_mobile, payload]);
  if (order.customer_email) {
    await client.query(`
      INSERT INTO public.notification_outbox (order_id, channel, template_key, recipient, payload)
      VALUES ($1, 'email', $2, $3, $4::jsonb)
    `, [order.id, templateKey, order.customer_email, payload]);
  }
}
