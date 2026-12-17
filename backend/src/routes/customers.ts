import { Router } from "express";
import type { AuthClient } from "../auth.js";
import { ApiError, asyncHandler } from "../errors.js";
import { requireUser } from "../auth.js";
import type { Queryable } from "../db/types.js";

type CustomerOrderRow = {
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
  created_at: Date;
};

export function createCustomersRouter(database: Queryable, authClient: AuthClient): Router {
  const router = Router();

  router.get("/customers/orders", requireUser(authClient), asyncHandler(async (request, response) => {
    const userId = request.authUser?.id;
    if (!userId) {
      throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    }

    const result = await database.query<CustomerOrderRow>(`
      SELECT
        o.order_number,
        o.status,
        o.payment_status,
        o.payment_method,
        o.currency,
        o.subtotal_paise,
        o.discount_paise,
        o.tax_paise,
        o.delivery_fee_paise,
        o.total_paise,
        o.created_at
      FROM public.users u
      JOIN public.customers c ON c.user_id = u.id
      JOIN public.orders o ON o.customer_id = c.id
      WHERE u.auth_user_id = $1
      ORDER BY o.created_at DESC
      LIMIT 50
    `, [userId]);

    response.json({
      orders: result.rows.map((order) => ({
        orderNumber: order.order_number,
        status: order.status,
        paymentStatus: order.payment_status,
        paymentMethod: order.payment_method,
        currency: order.currency,
        amounts: {
          subtotalPaise: order.subtotal_paise,
          discountPaise: order.discount_paise,
          taxPaise: order.tax_paise,
          deliveryFeePaise: order.delivery_fee_paise,
          totalPaise: order.total_paise,
        },
        createdAt: order.created_at,
      })),
    });
  }));

  return router;
}
