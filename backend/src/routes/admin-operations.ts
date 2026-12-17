import { Router, type RequestHandler } from "express";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { ApiError, asyncHandler } from "../errors.js";
import type { TransactionalDatabase } from "../db/types.js";

const uuidSchema = z.string().uuid();
const deliveryZoneSchema = z.object({
  pincode: z.string().regex(/^[1-9]\d{5}$/),
  areaName: z.string().trim().min(1).max(120),
  deliveryFeePaise: z.number().int().min(0).max(2_147_483_647),
  minimumOrderPaise: z.number().int().min(0).max(2_147_483_647).default(0),
  freeDeliveryThresholdPaise: z.number().int().min(0).max(2_147_483_647).nullable().default(null),
  estimatedDeliveryMinMinutes: z.number().int().min(1).max(1440),
  estimatedDeliveryMaxMinutes: z.number().int().min(1).max(1440),
  isActive: z.boolean().default(false),
}).strict().refine(
  (zone) => zone.estimatedDeliveryMaxMinutes >= zone.estimatedDeliveryMinMinutes,
);
const couponSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,40}$/),
  description: z.string().max(500).default(""),
  discountKind: z.enum(["fixed", "percentage"]),
  discountValue: z.number().int().min(1).max(2_147_483_647),
  maximumDiscountPaise: z.number().int().min(0).max(2_147_483_647).nullable().default(null),
  minimumOrderPaise: z.number().int().min(0).max(2_147_483_647).default(0),
  usageLimit: z.number().int().min(1).max(2_147_483_647).nullable().default(null),
  startsAt: z.iso.datetime().nullable().default(null),
  endsAt: z.iso.datetime().nullable().default(null),
  isActive: z.boolean().default(false),
}).strict().refine(
  (coupon) => coupon.discountKind !== "percentage" || coupon.discountValue <= 10_000,
).refine(
  (coupon) => !coupon.startsAt || !coupon.endsAt || coupon.endsAt > coupon.startsAt,
);
const settingsSchema = z.object({
  ordersEnabled: z.boolean(),
  codEnabled: z.boolean(),
  razorpayEnabled: z.boolean(),
  taxBasisPoints: z.number().int().min(0).max(10_000),
}).strict();

export function createAdminOperationsRouter(
  database: TransactionalDatabase,
  config: Pick<AppConfig, "razorpayKeyId" | "razorpayKeySecret">,
): Router {
  const router = Router();

  router.get("/delivery-zones", asyncHandler(async (_request, response) => {
    const result = await database.query(`
      SELECT id, pincode, area_name, delivery_fee_paise, minimum_order_paise,
             free_delivery_threshold_paise, estimated_delivery_min_minutes,
             estimated_delivery_max_minutes, is_active, created_at, updated_at
      FROM public.delivery_zones
      ORDER BY area_name, pincode
    `);
    response.json({ deliveryZones: result.rows });
  }));

  router.post("/delivery-zones", requireCatalogManager, asyncHandler(async (request, response) => {
    const zone = parseBody(deliveryZoneSchema, request.body, "INVALID_DELIVERY_ZONE");
    const result = await database.query(`
      INSERT INTO public.delivery_zones (
        pincode, area_name, delivery_fee_paise, minimum_order_paise,
        free_delivery_threshold_paise, estimated_delivery_min_minutes,
        estimated_delivery_max_minutes, is_active
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id, pincode, area_name, delivery_fee_paise, minimum_order_paise,
                free_delivery_threshold_paise, estimated_delivery_min_minutes,
                estimated_delivery_max_minutes, is_active
    `, [
      zone.pincode,
      zone.areaName,
      zone.deliveryFeePaise,
      zone.minimumOrderPaise,
      zone.freeDeliveryThresholdPaise,
      zone.estimatedDeliveryMinMinutes,
      zone.estimatedDeliveryMaxMinutes,
      zone.isActive,
    ]);
    response.status(201).json({ deliveryZone: result.rows[0] });
  }));

  router.put("/delivery-zones/:id", requireCatalogManager, asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const zone = parseBody(deliveryZoneSchema, request.body, "INVALID_DELIVERY_ZONE");
    const result = await database.query(`
      UPDATE public.delivery_zones
      SET pincode = $2, area_name = $3, delivery_fee_paise = $4,
          minimum_order_paise = $5, free_delivery_threshold_paise = $6,
          estimated_delivery_min_minutes = $7, estimated_delivery_max_minutes = $8,
          is_active = $9, updated_at = now()
      WHERE id = $1
      RETURNING id, pincode, area_name, delivery_fee_paise, minimum_order_paise,
                free_delivery_threshold_paise, estimated_delivery_min_minutes,
                estimated_delivery_max_minutes, is_active
    `, [
      id,
      zone.pincode,
      zone.areaName,
      zone.deliveryFeePaise,
      zone.minimumOrderPaise,
      zone.freeDeliveryThresholdPaise,
      zone.estimatedDeliveryMinMinutes,
      zone.estimatedDeliveryMaxMinutes,
      zone.isActive,
    ]);
    if (!result.rows[0]) throw new ApiError(404, "DELIVERY_ZONE_NOT_FOUND", "Delivery zone not found.");
    response.json({ deliveryZone: result.rows[0] });
  }));

  router.delete("/delivery-zones/:id", requireCatalogManager, asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const result = await database.query(`
      UPDATE public.delivery_zones SET is_active = false, updated_at = now()
      WHERE id = $1 RETURNING id
    `, [id]);
    if (!result.rows[0]) throw new ApiError(404, "DELIVERY_ZONE_NOT_FOUND", "Delivery zone not found.");
    response.status(204).end();
  }));

  router.get("/coupons", requireCatalogManager, asyncHandler(async (_request, response) => {
    const result = await database.query(`
      SELECT id, code, description, discount_kind, discount_value,
             maximum_discount_paise, minimum_order_paise, usage_limit,
             usage_count, starts_at, ends_at, is_active, created_at, updated_at
      FROM public.coupons ORDER BY created_at DESC
    `);
    response.json({ coupons: result.rows });
  }));

  router.post("/coupons", requireCatalogManager, asyncHandler(async (request, response) => {
    const coupon = parseBody(couponSchema, request.body, "INVALID_COUPON");
    const result = await database.query(`
      INSERT INTO public.coupons (
        code, description, discount_kind, discount_value, maximum_discount_paise,
        minimum_order_paise, usage_limit, starts_at, ends_at, is_active
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING id, code, discount_kind, discount_value, is_active
    `, [
      coupon.code,
      coupon.description,
      coupon.discountKind,
      coupon.discountValue,
      coupon.maximumDiscountPaise,
      coupon.minimumOrderPaise,
      coupon.usageLimit,
      coupon.startsAt,
      coupon.endsAt,
      coupon.isActive,
    ]);
    response.status(201).json({ coupon: result.rows[0] });
  }));

  router.put("/coupons/:id", requireCatalogManager, asyncHandler(async (request, response) => {
    const id = parseUuid(request.params.id);
    const coupon = parseBody(couponSchema, request.body, "INVALID_COUPON");
    const result = await database.query(`
      UPDATE public.coupons
      SET code = $2, description = $3, discount_kind = $4, discount_value = $5,
          maximum_discount_paise = $6, minimum_order_paise = $7,
          usage_limit = $8, starts_at = $9, ends_at = $10,
          is_active = $11, updated_at = now()
      WHERE id = $1
      RETURNING id, code, discount_kind, discount_value, is_active
    `, [
      id,
      coupon.code,
      coupon.description,
      coupon.discountKind,
      coupon.discountValue,
      coupon.maximumDiscountPaise,
      coupon.minimumOrderPaise,
      coupon.usageLimit,
      coupon.startsAt,
      coupon.endsAt,
      coupon.isActive,
    ]);
    if (!result.rows[0]) throw new ApiError(404, "COUPON_NOT_FOUND", "Coupon not found.");
    response.json({ coupon: result.rows[0] });
  }));

  router.get("/settings", requireOwner, asyncHandler(async (_request, response) => {
    const result = await database.query<{ key: string; value: boolean | number }>(`
      SELECT key, value
      FROM public.business_settings
      WHERE key IN ('orders_enabled', 'cod_enabled', 'razorpay_enabled', 'tax_basis_points')
    `);
    const values = new Map(result.rows.map((row) => [row.key, row.value]));
    response.json({
      settings: {
        ordersEnabled: values.get("orders_enabled") ?? false,
        codEnabled: values.get("cod_enabled") ?? false,
        razorpayEnabled: values.get("razorpay_enabled") ?? false,
        taxBasisPoints: values.get("tax_basis_points") ?? null,
      },
    });
  }));

  router.put("/settings", requireOwner, asyncHandler(async (request, response) => {
    const settings = parseBody(settingsSchema, request.body, "INVALID_BUSINESS_SETTINGS");
    if (settings.razorpayEnabled && !(config.razorpayKeyId && config.razorpayKeySecret)) {
      throw new ApiError(409, "RAZORPAY_CREDENTIALS_REQUIRED", "Configure Razorpay credentials before enabling online payments.");
    }
    if (settings.ordersEnabled && !settings.codEnabled && !settings.razorpayEnabled) {
      throw new ApiError(422, "PAYMENT_METHOD_REQUIRED", "Enable at least one payment method before accepting orders.");
    }
    if (settings.ordersEnabled) {
      const zone = await database.query<{ has_active_zone: boolean }>(
        "SELECT EXISTS (SELECT 1 FROM public.delivery_zones WHERE is_active = true) AS has_active_zone",
      );
      if (!zone.rows[0]?.has_active_zone) {
        throw new ApiError(422, "ACTIVE_DELIVERY_ZONE_REQUIRED", "Activate at least one delivery zone before accepting orders.");
      }
    }
    const userId = request.authUser?.id;
    if (!userId) throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    const values: Array<[string, boolean | number]> = [
      ["orders_enabled", settings.ordersEnabled],
      ["cod_enabled", settings.codEnabled],
      ["razorpay_enabled", settings.razorpayEnabled],
      ["tax_basis_points", settings.taxBasisPoints],
    ];
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      try {
        const profile = await client.query<{ id: string }>(
          "SELECT id FROM public.users WHERE auth_user_id = $1",
          [userId],
        );
        const actorId = profile.rows[0]?.id;
        if (!actorId) throw new ApiError(403, "ADMIN_PROFILE_REQUIRED", "Your admin profile is not configured.");
        for (const [key, value] of values) {
          await client.query(`
            INSERT INTO public.business_settings (key, value, updated_by_user_id)
            VALUES ($1, $2::jsonb, $3)
            ON CONFLICT (key) DO UPDATE
            SET value = EXCLUDED.value, updated_by_user_id = EXCLUDED.updated_by_user_id, updated_at = now()
          `, [key, JSON.stringify(value), actorId]);
        }
        await client.query("COMMIT");
        response.json({ settings });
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

const requireCatalogManager: RequestHandler = (request, _response, next) => {
  if (!["owner", "manager"].includes(request.adminRole ?? "")) {
    next(new ApiError(403, "OPERATIONS_PERMISSION_DENIED", "Only an owner or manager can change these settings."));
    return;
  }
  next();
};

const requireOwner: RequestHandler = (request, _response, next) => {
  if (request.adminRole !== "owner") {
    next(new ApiError(403, "OWNER_PERMISSION_REQUIRED", "Only an owner can change business settings."));
    return;
  }
  next();
};

function parseBody<T>(schema: z.ZodType<T>, body: unknown, code: string): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ApiError(400, code, "Review the submitted operations details.");
  return parsed.data;
}

function parseUuid(value: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) throw new ApiError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.");
  return parsed.data;
}
