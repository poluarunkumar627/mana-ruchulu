import { Router } from "express";
import { z } from "zod";
import { ApiError, asyncHandler } from "../errors.js";
import type { Queryable } from "../db/types.js";

const requestSchema = z.object({
  pincode: z.string().regex(/^[1-9]\d{5}$/),
}).strict();

type ZoneRow = {
  area_name: string;
  delivery_fee_paise: number;
  minimum_order_paise: number;
  free_delivery_threshold_paise: number | null;
  estimated_delivery_min_minutes: number;
  estimated_delivery_max_minutes: number;
};

export function createDeliveryRouter(database: Queryable): Router {
  const router = Router();

  router.post("/delivery/availability", asyncHandler(async (request, response) => {
    const parsedBody = requestSchema.safeParse(request.body);
    if (!parsedBody.success) {
      throw new ApiError(400, "INVALID_PINCODE", "Enter a valid six-digit pincode.");
    }

    const [ordersSetting, zoneResult] = await Promise.all([
      database.query<{ value: unknown }>(`
        SELECT value FROM public.business_settings WHERE key = 'orders_enabled'
      `),
      database.query<ZoneRow>(`
        SELECT
          area_name,
          delivery_fee_paise,
          minimum_order_paise,
          free_delivery_threshold_paise,
          estimated_delivery_min_minutes,
          estimated_delivery_max_minutes
        FROM public.delivery_zones
        WHERE pincode = $1 AND is_active = true
        LIMIT 1
      `, [parsedBody.data.pincode]),
    ]);

    const ordersEnabled = ordersSetting.rows[0]?.value === true;
    const zone = zoneResult.rows[0];
    if (!ordersEnabled || !zone) {
      response.json({ serviceable: false, ordersEnabled });
      return;
    }

    response.json({
      serviceable: true,
      ordersEnabled: true,
      areaName: zone.area_name,
      deliveryFeePaise: zone.delivery_fee_paise,
      minimumOrderPaise: zone.minimum_order_paise,
      freeDeliveryThresholdPaise: zone.free_delivery_threshold_paise,
      estimatedDeliveryMinMinutes: zone.estimated_delivery_min_minutes,
      estimatedDeliveryMaxMinutes: zone.estimated_delivery_max_minutes,
      currency: "INR",
    });
  }));

  return router;
}
