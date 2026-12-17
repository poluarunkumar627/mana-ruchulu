import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import type { AddressInfo } from "node:net";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { TransactionalDatabase } from "../src/db/types.js";

const validEnvironment = {
  NODE_ENV: "test",
  PORT: "4000",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/test",
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_ANON_KEY: "test-anon-key",
  CORS_ORIGINS: "http://localhost:5173, https://shop.example",
};

test("configuration parses explicit allowed origins and rejects wildcard CORS", () => {
  const config = loadConfig(validEnvironment);
  assert.deepEqual(config.corsOrigins, ["http://localhost:5173", "https://shop.example"]);
  assert.throws(
    () => loadConfig({ ...validEnvironment, CORS_ORIGINS: "*" }),
    /wildcards are not allowed/,
  );
  assert.throws(
    () => loadConfig({ ...validEnvironment, PORT: "70000" }),
    /Invalid backend configuration/,
  );
});

const testDatabase: TransactionalDatabase = {
  query: async <T extends Record<string, unknown>>() => ({
    rows: [] as T[],
    rowCount: 0,
  }),
  connect: async () => {
    throw new Error("The health API tests do not create database transactions.");
  },
};

const app = createApp(
  { nodeEnv: "test", corsOrigins: ["http://localhost:5173"] },
  testDatabase,
);

async function withServer(
  run: (baseUrl: string) => Promise<void>,
  targetApp = app,
): Promise<void> {
  const server = targetApp.listen(0);
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  }
}

test("admin endpoints reject anonymous and non-admin users", async () => {
  let queries = 0;
  const adminDatabase: TransactionalDatabase = {
    query: async <T extends Record<string, unknown>>() => {
      queries += 1;
      return { rows: [] as T[], rowCount: 0 };
    },
    connect: async () => {
      throw new Error("The access-control test must not open transactions.");
    },
  };
  const authClient = {
    auth: {
      getUser: async () => ({
        data: {
          user: {
            id: "00000000-0000-4000-8000-000000000001",
            email: "test@example.com",
          },
        },
        error: null,
      }),
    },
  };
  const protectedApp = createApp(
    { nodeEnv: "test", corsOrigins: ["http://localhost:5173"] },
    adminDatabase,
    authClient,
  );

  await withServer(async (baseUrl) => {
    const anonymous = await fetch(`${baseUrl}/api/v1/admin/categories`);
    assert.equal(anonymous.status, 401);
    assert.equal(queries, 0);

    const nonAdmin = await fetch(`${baseUrl}/api/v1/admin/categories`, {
      headers: { Authorization: "Bearer test.token.value" },
    });
    assert.equal(nonAdmin.status, 403);
    assert.equal((await nonAdmin.json()).error.code, "ADMIN_ACCESS_REQUIRED");
    assert.equal(queries, 1);
  }, protectedApp);
});

test("admin catalog and reports validate input before opening transactions", async () => {
  let connectCalls = 0;
  const ownerDatabase: TransactionalDatabase = {
    query: async <T extends Record<string, unknown>>(text: string) => ({
      rows: (text.includes("FROM public.admin_users a") ? [{ role: "owner" }] : []) as T[],
      rowCount: 0,
    }),
    connect: async () => {
      connectCalls += 1;
      throw new Error("Invalid input must not start a transaction.");
    },
  };
  const authClient = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "00000000-0000-4000-8000-000000000001" } },
        error: null,
      }),
    },
  };
  const ownerApp = createApp(
    { nodeEnv: "test", corsOrigins: ["http://localhost:5173"] },
    ownerDatabase,
    authClient,
  );

  await withServer(async (baseUrl) => {
    const invalidProduct = await fetch(`${baseUrl}/api/v1/admin/products`, {
      method: "POST",
      headers: {
        Authorization: "Bearer test.token.value",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Incomplete product" }),
    });
    assert.equal(invalidProduct.status, 400);
    assert.equal((await invalidProduct.json()).error.code, "INVALID_CATALOG_DATA");

    const invalidRange = await fetch(`${baseUrl}/api/v1/admin/reports/sales?from=bad&to=2026-03-10`, {
      headers: { Authorization: "Bearer test.token.value" },
    });
    assert.equal(invalidRange.status, 400);
    assert.equal((await invalidRange.json()).error.code, "INVALID_REPORT_RANGE");

    const invalidCashCollection = await fetch(
      `${baseUrl}/api/v1/admin/orders/00000000-0000-4000-8000-000000000001/collect-cash`,
      {
        method: "POST",
        headers: {
          Authorization: "Bearer test.token.value",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ collected: false }),
      },
    );
    assert.equal(invalidCashCollection.status, 400);
    assert.equal((await invalidCashCollection.json()).error.code, "CASH_COLLECTION_CONFIRMATION_REQUIRED");

    const invalidZone = await fetch(`${baseUrl}/api/v1/admin/delivery-zones`, {
      method: "POST",
      headers: {
        Authorization: "Bearer test.token.value",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        pincode: "500001",
        areaName: "Example",
        deliveryFeePaise: 5000,
        estimatedDeliveryMinMinutes: 45,
        estimatedDeliveryMaxMinutes: 30,
      }),
    });
    assert.equal(invalidZone.status, 400);
    assert.equal((await invalidZone.json()).error.code, "INVALID_DELIVERY_ZONE");

    const enableUnconfiguredPayments = await fetch(`${baseUrl}/api/v1/admin/settings`, {
      method: "PUT",
      headers: {
        Authorization: "Bearer test.token.value",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ordersEnabled: true,
        codEnabled: false,
        razorpayEnabled: true,
        taxBasisPoints: 500,
      }),
    });
    assert.equal(enableUnconfiguredPayments.status, 409);
    assert.equal((await enableUnconfiguredPayments.json()).error.code, "RAZORPAY_CREDENTIALS_REQUIRED");
    assert.equal(connectCalls, 0);
  }, ownerApp);
});

test("payment endpoints reject invalid checkout and webhook signatures before database work", async () => {
  let connectCalls = 0;
  const paymentDatabase: TransactionalDatabase = {
    query: async <T extends Record<string, unknown>>() => ({
      rows: [] as T[],
      rowCount: 0,
    }),
    connect: async () => {
      connectCalls += 1;
      throw new Error("An invalid payment signature must not start a transaction.");
    },
  };
  const paymentApp = createApp({
    nodeEnv: "test",
    corsOrigins: ["http://localhost:5173"],
    razorpayKeyId: "test-key-id",
    razorpayKeySecret: "test-key-secret",
    razorpayWebhookSecret: "test-webhook-secret",
  }, paymentDatabase);

  await withServer(async (baseUrl) => {
    const invalidCheckout = await fetch(`${baseUrl}/api/v1/payments/verify`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Order-Access-Token": "A".repeat(43),
      },
      body: JSON.stringify({
        orderNumber: "MR20260310ABCD1234",
        providerOrderId: "order_12345678901234",
        paymentId: "pay_12345678901234",
        signature: "0".repeat(64),
      }),
    });
    assert.equal(invalidCheckout.status, 400);
    assert.equal((await invalidCheckout.json()).error.code, "INVALID_PAYMENT_SIGNATURE");

    const webhookBody = JSON.stringify({ event: "payment.captured" });
    const invalidWebhook = await fetch(`${baseUrl}/api/v1/payments/webhook`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Razorpay-Signature": "0".repeat(64),
        "X-Razorpay-Event-Id": "test-event-1",
      },
      body: webhookBody,
    });
    assert.equal(invalidWebhook.status, 400);
    assert.equal((await invalidWebhook.json()).error.code, "INVALID_WEBHOOK_SIGNATURE");
    assert.equal(connectCalls, 0);
  }, paymentApp);
});

test("health endpoints report liveness and readiness without exposing server headers", async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/v1/health/live`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
    assert.ok(response.headers.get("x-request-id"));
    assert.equal(response.headers.get("x-powered-by"), null);

    const readiness = await fetch(`${baseUrl}/api/v1/health/ready`);
    assert.equal(readiness.status, 200);
    assert.deepEqual(await readiness.json(), { status: "ready", database: "ready" });
  });
});

test("API rejects unknown origins and invalid JSON with explicit errors", async () => {
  await withServer(async (baseUrl) => {
    const originResponse = await fetch(`${baseUrl}/api/v1/health/live`, {
      headers: { Origin: "https://untrusted.example" },
    });
    assert.equal(originResponse.status, 403);
    assert.equal((await originResponse.json()).error.code, "ORIGIN_NOT_ALLOWED");

    const bodyResponse = await fetch(`${baseUrl}/api/v1/not-a-route`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{invalid",
    });
    assert.equal(bodyResponse.status, 400);
    assert.equal((await bodyResponse.json()).error.code, "INVALID_JSON");
  });
});

test("catalog endpoints validate filters and hide inactive products", async () => {
  await withServer(async (baseUrl) => {
    const categories = await fetch(`${baseUrl}/api/v1/categories`);
    assert.equal(categories.status, 200);
    assert.deepEqual(await categories.json(), { categories: [] });

    const products = await fetch(`${baseUrl}/api/v1/products?search=biryani`);
    assert.equal(products.status, 200);
    assert.deepEqual(await products.json(), { products: [] });

    const invalidFilter = await fetch(`${baseUrl}/api/v1/products?category=not%20a%20slug`);
    assert.equal(invalidFilter.status, 400);
    assert.equal((await invalidFilter.json()).error.code, "INVALID_QUERY");

    const missingProduct = await fetch(`${baseUrl}/api/v1/products/not-listed`);
    assert.equal(missingProduct.status, 404);
    assert.equal((await missingProduct.json()).error.code, "PRODUCT_NOT_FOUND");
  });
});

test("order and delivery endpoints reject invalid input before opening a transaction", async () => {
  await withServer(async (baseUrl) => {
    const invalidOrder = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customer: { name: "" } }),
    });
    assert.equal(invalidOrder.status, 400);
    assert.equal((await invalidOrder.json()).error.code, "INVALID_ORDER_DETAILS");

    const unavailableOnlinePayment = await fetch(`${baseUrl}/api/v1/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        trackingToken: "A".repeat(43),
        customer: { name: "Test customer", mobile: "9876543210" },
        address: {
          addressLine: "12 Example Road",
          city: "Hyderabad",
          state: "Telangana",
          pincode: "500001",
        },
        items: [{ variantId: "00000000-0000-4000-8000-000000000001", quantity: 1 }],
        paymentMethod: "razorpay",
      }),
    });
    assert.equal(unavailableOnlinePayment.status, 503);
    assert.equal((await unavailableOnlinePayment.json()).error.code, "PAYMENT_PROVIDER_NOT_CONFIGURED");

    const invalidPin = await fetch(`${baseUrl}/api/v1/delivery/availability`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pincode: "12A" }),
    });
    assert.equal(invalidPin.status, 400);
    assert.equal((await invalidPin.json()).error.code, "INVALID_PINCODE");
  });
});
