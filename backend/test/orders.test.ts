import assert from "node:assert/strict";
import { test } from "node:test";
import type { QueryResult, QueryResultRow } from "pg";
import { createHmac } from "node:crypto";
import { createOrder } from "../src/services/orders.js";
import { verifyCheckoutSignature, verifyWebhookSignature } from "../src/routes/payments.js";
import type { TransactionClient, TransactionalDatabase } from "../src/db/types.js";
import { createOrderSchema } from "../src/validators/orders.js";

const variantId = "00000000-0000-4000-8000-000000000001";
const input = createOrderSchema.parse({
  trackingToken: "a".repeat(43),
  customer: {
    name: "Test Customer",
    mobile: "9876543210",
    email: "",
  },
  address: {
    addressLine: "1 Test Street",
    city: "Hyderabad",
    state: "Telangana",
    pincode: "500001",
  },
  items: [{ variantId, quantity: 2 }],
  paymentMethod: "cod",
});
const verifiedUser = {
  id: "00000000-0000-4000-8000-000000000002",
  email: "customer@example.com",
  verifiedMobile: "+919876543210",
};

class OrderDatabase implements TransactionalDatabase {
  order: Record<string, unknown> | null = null;
  tokenHash = "";
  queries: string[] = [];

  async query<T extends QueryResultRow = QueryResultRow>(): Promise<QueryResult<T>> {
    return queryResult<T>([]);
  }

  async connect(): Promise<TransactionClient> {
    const database = this;
    const client: TransactionClient = {
      async query<T extends QueryResultRow = QueryResultRow>(
        queryText: string,
        values: unknown[] = [],
      ): Promise<QueryResult<T>> {
        const sql = queryText.replace(/\s+/g, " ").trim().toLowerCase();
        database.queries.push(sql);

        if (sql.startsWith("select pg_advisory_xact_lock")) return queryResult<T>([]);
        if (sql.includes("from public.orders o") && sql.includes("join public.order_access_tokens")) {
          return queryResult<T>(database.order ? [{
            ...database.order,
            token_hash: database.tokenHash,
          }] as T[] : []);
        }
        if (sql.includes("from public.business_settings") && sql.includes("orders_enabled")) {
          return queryResult<T>([{ value: true } as T]);
        }
        if (sql.includes("from public.business_settings") && sql.includes("where key = $1")) {
          return queryResult<T>([{ value: true } as T]);
        }
        if (sql.includes("from public.business_settings") && sql.includes("tax_basis_points")) {
          return queryResult<T>([{ value: 500 } as T]);
        }
        if (sql.includes("from public.delivery_zones")) {
          return queryResult<T>([{
            id: "zone-id",
            area_name: "Test Area",
            delivery_fee_paise: 2500,
            minimum_order_paise: 0,
            free_delivery_threshold_paise: null,
            estimated_delivery_min_minutes: 30,
            estimated_delivery_max_minutes: 50,
          } as T]);
        }
        if (sql.includes("from public.product_variants v")) {
          return queryResult<T>([{
            variant_id: variantId,
            product_id: "product-id",
            product_name: "Test Dish",
            variant_name: "Regular",
            price_paise: 10001,
            is_active: true,
            is_available: true,
            category_active: true,
            track_inventory: false,
            inventory_quantity: null,
          } as T]);
        }
        if (sql.startsWith("insert into public.customers")) {
          return queryResult<T>([{ id: "customer-id" } as T]);
        }
        if (sql.startsWith("insert into public.users")) {
          return queryResult<T>([{ id: "user-record-id" } as T]);
        }
        if (sql.startsWith("insert into public.addresses")) {
          return queryResult<T>([{ id: "address-id" } as T]);
        }
        if (sql.startsWith("insert into public.orders")) {
          database.order = {
            id: "order-id",
            order_number: values[0],
            status: "pending",
            payment_status: "pending",
            subtotal_paise: values[7],
            discount_paise: values[8],
            tax_paise: values[9],
            delivery_fee_paise: values[10],
            total_paise: values[11],
            estimated_delivery_min_minutes: values[13],
            estimated_delivery_max_minutes: values[14],
            idempotency_payload_hash: values[16],
          };
          return queryResult<T>([{ id: "order-id" } as T]);
        }
        if (sql.startsWith("insert into public.order_access_tokens")) {
          database.tokenHash = String(values[1]);
        }
        return queryResult<T>([]);
      },
      release: () => undefined,
    };
    return client;
  }
}

function queryResult<T extends QueryResultRow>(rows: T[]): QueryResult<T> {
  return {
    command: "SELECT",
    rowCount: rows.length,
    oid: 0,
    fields: [],
    rows,
  };
}

test("order totals come from locked database prices in paise, not client amounts", async () => {
  assert.equal(createOrderSchema.safeParse({
    ...input,
    items: [{ variantId, quantity: 2, pricePaise: 1 }],
  }).success, false);

  const database = new OrderDatabase();
  const order = await createOrder(database, input, "client-idempotency-key-001", verifiedUser);

  assert.equal(order.subtotalPaise, 20002);
  assert.equal(order.taxPaise, 1000);
  assert.equal(order.deliveryFeePaise, 2500);
  assert.equal(order.totalPaise, 23502);
  assert.equal(order.currency, "INR");
  assert.equal(order.status, "pending");
  assert.equal(order.idempotentReplay, false);
  assert.ok(database.queries.some((sql) => sql.includes("for update of v, p, c")));
});

test("an identical idempotent retry returns the original order and totals", async () => {
  const database = new OrderDatabase();
  const first = await createOrder(database, input, "client-idempotency-key-002", verifiedUser);
  const persistedQueryCount = database.queries.length;
  const retry = await createOrder(database, input, "client-idempotency-key-002", verifiedUser);

  assert.equal(retry.orderNumber, first.orderNumber);
  assert.equal(retry.totalPaise, first.totalPaise);
  assert.equal(retry.subtotalPaise, first.subtotalPaise);
  assert.equal(retry.idempotentReplay, true);
  assert.equal(database.queries.length, persistedQueryCount + 4);
});

test("Razorpay checkout and webhook signatures are verified against exact payloads", () => {
  const secret = "test-only-secret";
  const providerOrderId = "order_12345678901234";
  const paymentId = "pay_12345678901234";
  const checkoutSignature = createHmac("sha256", secret)
    .update(`${providerOrderId}|${paymentId}`)
    .digest("hex");
  assert.equal(verifyCheckoutSignature(secret, providerOrderId, paymentId, checkoutSignature), true);
  assert.equal(verifyCheckoutSignature(secret, providerOrderId, paymentId, `${checkoutSignature}0`), false);

  const body = Buffer.from('{"event":"payment.captured"}');
  const webhookSignature = createHmac("sha256", secret).update(body).digest("hex");
  assert.equal(verifyWebhookSignature(secret, body, webhookSignature), true);
  assert.equal(verifyWebhookSignature(secret, Buffer.from(`${body.toString()} `), webhookSignature), false);
});
