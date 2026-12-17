import { z } from "zod";

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().url(),
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  RAZORPAY_KEY_ID: z.string().min(1).optional(),
  RAZORPAY_KEY_SECRET: z.string().min(1).optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(1).optional(),
  CORS_ORIGINS: z.string().min(1),
});

export type AppConfig = {
  nodeEnv: "development" | "test" | "production";
  port: number;
  databaseUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  razorpayKeyId?: string;
  razorpayKeySecret?: string;
  razorpayWebhookSecret?: string;
  corsOrigins: string[];
};

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = environmentSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid backend configuration: ${issues}`);
  }

  const corsOrigins = [...new Set(
    parsed.data.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
  )];
  if (corsOrigins.length === 0 || corsOrigins.some((origin) => origin === "*")) {
    throw new Error("CORS_ORIGINS must contain explicit browser origins; wildcards are not allowed.");
  }

  return {
    nodeEnv: parsed.data.NODE_ENV,
    port: parsed.data.PORT,
    databaseUrl: parsed.data.DATABASE_URL,
    supabaseUrl: parsed.data.SUPABASE_URL,
    supabaseAnonKey: parsed.data.SUPABASE_ANON_KEY,
    razorpayKeyId: parsed.data.RAZORPAY_KEY_ID,
    razorpayKeySecret: parsed.data.RAZORPAY_KEY_SECRET,
    razorpayWebhookSecret: parsed.data.RAZORPAY_WEBHOOK_SECRET,
    corsOrigins,
  };
}
