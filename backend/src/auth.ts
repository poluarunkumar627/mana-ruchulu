import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Request, RequestHandler } from "express";
import type { AppConfig } from "./config.js";
import { ApiError, asyncHandler } from "./errors.js";
import type { Queryable } from "./db/types.js";

export type AuthenticatedUser = {
  id: string;
  email: string | null;
  verifiedMobile: string | null;
};

export type AuthClient = {
  auth: {
    getUser(token?: string): Promise<{
      data: { user: AuthUser | null };
      error: unknown;
    }>;
  };
};

type AuthUser = {
  id: string;
  email?: string;
  phone?: string;
  phone_confirmed_at?: string;
};

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

export function createAuthClient(config: Pick<AppConfig, "supabaseUrl" | "supabaseAnonKey">): SupabaseClient {
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

export function requireUser(authClient: AuthClient): RequestHandler {
  return asyncHandler(async (request, _response, next) => {
    const token = bearerToken(request);
    if (!token) throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");

    request.authUser = await getAuthenticatedUser(authClient, token);
    next();
  });
}

export function optionalUser(authClient: AuthClient): RequestHandler {
  return asyncHandler(async (request, _response, next) => {
    const token = bearerToken(request);
    if (token) request.authUser = await getAuthenticatedUser(authClient, token);
    next();
  });
}

export function requireAdmin(
  database: Queryable,
  allowedRoles: readonly string[] = ["owner", "manager", "kitchen", "support"],
): RequestHandler {
  return asyncHandler(async (request, _response, next) => {
    const authUser = request.authUser;
    if (!authUser) throw new ApiError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");

    const result = await database.query<{ role: string }>(`
      SELECT a.role
      FROM public.admin_users a
      JOIN public.users u ON u.id = a.user_id
      WHERE u.auth_user_id = $1 AND a.is_active = true
      LIMIT 1
    `, [authUser.id]);
    const role = result.rows[0]?.role;
    if (!role || !allowedRoles.includes(role)) {
      throw new ApiError(403, "ADMIN_ACCESS_REQUIRED", "You do not have permission to access this resource.");
    }

    request.adminRole = role;
    next();
  });
}

function bearerToken(request: Request): string | null {
  const authorization = request.get("authorization");
  if (!authorization) return null;
  const match = /^Bearer ([A-Za-z0-9._~-]+)$/i.exec(authorization);
  return match?.[1] ?? null;
}

async function getAuthenticatedUser(
  authClient: AuthClient,
  token: string,
): Promise<AuthenticatedUser> {
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user) {
    throw new ApiError(401, "INVALID_AUTHENTICATION", "Your sign-in session is invalid or expired.");
  }
  return {
    id: data.user.id,
    email: data.user.email ?? null,
    verifiedMobile: data.user.phone_confirmed_at ? data.user.phone ?? null : null,
  };
}

declare global {
  namespace Express {
    interface Request {
      adminRole?: string;
    }
  }
}
