import { randomUUID } from "node:crypto";
import cors from "cors";
import express, { Router, type ErrorRequestHandler, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import type { AppConfig } from "./config.js";
import type { AuthClient } from "./auth.js";
import { ApiError } from "./errors.js";
import { createCatalogRouter } from "./routes/catalog.js";
import { createCustomersRouter } from "./routes/customers.js";
import { createDeliveryRouter } from "./routes/delivery.js";
import { createOrdersRouter } from "./routes/orders.js";
import { createAdminRouter } from "./routes/admin.js";
import { createAdminCatalogRouter } from "./routes/admin-catalog.js";
import { createPaymentsRouter, createRazorpayGateway } from "./routes/payments.js";
import { createAdminOperationsRouter } from "./routes/admin-operations.js";
import { requireAdmin, requireUser } from "./auth.js";
import type { TransactionalDatabase } from "./db/types.js";

declare module "node:http" {
  interface IncomingMessage {
    rawBody?: Buffer;
  }
}

export function createApp(
  config: Pick<
    AppConfig,
    "nodeEnv" | "corsOrigins" | "razorpayKeyId" | "razorpayKeySecret" | "razorpayWebhookSecret"
  >,
  database: TransactionalDatabase,
  authClient?: AuthClient,
) {
  const app = express();
  app.disable("x-powered-by");
  app.use((request, response, next) => {
    const requestId = randomUUID();
    response.locals.requestId = requestId;
    response.setHeader("X-Request-Id", requestId);
    next();
  });
  app.use(helmet());
  app.use(cors({
    origin(origin, callback) {
      if (!origin || config.corsOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new ApiError(403, "ORIGIN_NOT_ALLOWED", "This origin is not allowed."));
    },
    credentials: false,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key", "X-Order-Access-Token"],
    maxAge: 600,
  }));
  app.use(express.json({
    limit: "32kb",
    strict: true,
    verify(request, _response, buffer) {
      request.rawBody = Buffer.from(buffer);
    },
  }));
  app.use("/api", rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
  }));

  app.get("/api/v1/health/live", (_request, response) => {
    response.json({ status: "ok" });
  });

  app.get("/api/v1/health/ready", async (_request, response) => {
    try {
      await database.query("SELECT 1");
      response.json({ status: "ready", database: "ready" });
    } catch (error) {
      console.error(JSON.stringify({
        event: "database_readiness_failed",
        message: error instanceof Error ? error.message : "Unknown database error",
      }));
      response.status(503).json({
        error: {
          code: "SERVICE_NOT_READY",
          message: "The service is temporarily unavailable.",
          requestId: response.locals.requestId,
        },
      });
    }
  });

  app.use("/api/v1", createCatalogRouter(database));
  app.use("/api/v1", createDeliveryRouter(database));
  app.use("/api/v1/orders", createOrdersRouter(
    database,
    authClient,
    Boolean(config.razorpayKeyId && config.razorpayKeySecret),
  ));
  const razorpayGateway = config.razorpayKeyId && config.razorpayKeySecret
    ? createRazorpayGateway(config.razorpayKeyId, config.razorpayKeySecret)
    : undefined;
  app.use("/api/v1/payments", createPaymentsRouter(database, config, razorpayGateway));
  if (authClient) app.use("/api/v1", createCustomersRouter(database, authClient));
  if (authClient) {
    const adminRouter = Router();
    adminRouter.use(requireUser(authClient), requireAdmin(database));
    adminRouter.use(createAdminRouter(database));
    adminRouter.use(createAdminCatalogRouter(database));
    adminRouter.use(createAdminOperationsRouter(database, config));
    app.use("/api/v1/admin", adminRouter);
  }

  app.use((_request, _response, next) => {
    next(new ApiError(404, "NOT_FOUND", "The requested resource was not found."));
  });

  const errorHandler: ErrorRequestHandler = (error: unknown, request: Request, response: Response, _next) => {
    const knownError = error instanceof ApiError ? error : null;
    const parseError = isJsonParseError(error);
    const databaseError = postgresError(error);
    const statusCode = knownError?.statusCode ?? (parseError ? 400 : databaseError?.statusCode ?? 500);
    const code = knownError?.code ?? (parseError ? "INVALID_JSON" : databaseError?.code ?? "INTERNAL_ERROR");
    const message = knownError?.message ?? (parseError
      ? "The request body must be valid JSON."
      : databaseError?.message ?? "An unexpected error occurred.");
    const requestId = response.locals.requestId as string | undefined;

    if (statusCode >= 500) {
      console.error(JSON.stringify({
        event: "request_failed",
        requestId,
        method: request.method,
        path: request.path,
        message: error instanceof Error ? error.message : "Unknown error",
      }));
    }

    response.status(statusCode).json({
      error: { code, message, requestId },
    });
  };
  app.use(errorHandler);

  return app;
}

function postgresError(error: unknown): { statusCode: number; code: string; message: string } | null {
  if (typeof error !== "object" || error === null || !("code" in error)) return null;
  const code = error.code;
  if (code === "23505") {
    return {
      statusCode: 409,
      code: "DUPLICATE_RESOURCE",
      message: "A category, product, variant, or SKU with those details already exists.",
    };
  }
  if (code === "23503") {
    return {
      statusCode: 409,
      code: "RELATED_RECORD_CONFLICT",
      message: "This change conflicts with related records.",
    };
  }
  if (code === "23514" || code === "22P02") {
    return {
      statusCode: 400,
      code: "INVALID_DATABASE_VALUE",
      message: "One or more submitted values are invalid.",
    };
  }
  return null;
}

function isJsonParseError(error: unknown): boolean {
  return typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed";
}
