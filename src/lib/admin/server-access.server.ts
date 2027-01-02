import { createClient } from "@supabase/supabase-js";
import {
  readSupabaseAnonKey,
  readSupabaseUrl,
  validateSupabasePublicEnv,
  validateSupabaseServiceEnv,
} from "@/lib/env.server";

export type ServerAdminRole = "super_admin" | "admin" | "editor" | "viewer";

export const DASHBOARD_ACCESS_ROLES: readonly ServerAdminRole[] = [
  "super_admin",
  "admin",
  "editor",
  "viewer",
];

export const NEWSLETTER_MANAGER_ROLES: readonly ServerAdminRole[] = ["super_admin", "admin"];

type AdminAccessResult =
  | { ok: true; userId: string; email: string | null; roles: ServerAdminRole[]; token: string }
  | { ok: false; error: string; status: number };

function isServerAdminRole(role: string | null | undefined): role is ServerAdminRole {
  return role === "super_admin" || role === "admin" || role === "editor" || role === "viewer";
}

function getBearerToken(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;
  return authHeader.replace("Bearer ", "").trim() || null;
}

async function authenticateRequestUser(
  request: Request,
): Promise<
  | { ok: true; userId: string; email: string | null; token: string }
  | { ok: false; error: string; status: number }
> {
  const token = getBearerToken(request);
  if (!token) {
    return {
      ok: false,
      error: "Unauthorized: sign in as an admin to use this endpoint.",
      status: 401,
    };
  }

  const publicEnv = validateSupabasePublicEnv();
  if (!publicEnv.ok) {
    return { ok: false, error: publicEnv.message, status: 500 };
  }

  const supabaseUrl = readSupabaseUrl();
  const supabaseAnonKey = readSupabaseAnonKey();
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, error: publicEnv.message, status: 500 };
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return { ok: false, error: "Unauthorized: invalid session.", status: 401 };
  }

  return { ok: true, userId: data.user.id, email: data.user.email ?? null, token };
}

async function getServerAdminRoles(userId: string, email: string | null) {
  const serviceEnv = validateSupabaseServiceEnv();
  if (!serviceEnv.ok) {
    return { ok: false as const, error: serviceEnv.message, status: 500 };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const adminQueries = [
    supabaseAdmin.from("admins").select("role").eq("user_id", userId),
    supabaseAdmin.from("admins").select("role").eq("id", userId),
    ...(email ? [supabaseAdmin.from("admins").select("role").ilike("email", email)] : []),
  ];

  const [roleRowsResult, ...adminResults] = await Promise.all([
    supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
    ...adminQueries,
  ]);

  if (roleRowsResult.error) throw roleRowsResult.error;
  for (const result of adminResults) {
    if (result.error) throw result.error;
  }

  const roleSet = new Set<ServerAdminRole>();
  for (const row of roleRowsResult.data ?? []) {
    if (isServerAdminRole(row.role)) roleSet.add(row.role);
  }
  for (const result of adminResults) {
    for (const row of result.data ?? []) {
      if (isServerAdminRole(row.role)) roleSet.add(row.role);
    }
  }

  return {
    ok: true as const,
    roles: DASHBOARD_ACCESS_ROLES.filter((role) => roleSet.has(role)),
  };
}

export async function requireServerAdminAccess(
  request: Request,
  allowedRoles: readonly ServerAdminRole[] = DASHBOARD_ACCESS_ROLES,
  forbiddenError = "Forbidden: admin dashboard role required.",
): Promise<AdminAccessResult> {
  try {
    const auth = await authenticateRequestUser(request);
    if (!auth.ok) return auth;

    const rolesResult = await getServerAdminRoles(auth.userId, auth.email);
    if (!rolesResult.ok) return rolesResult;

    if (!rolesResult.roles.some((role) => allowedRoles.includes(role))) {
      return { ok: false, error: forbiddenError, status: 403 };
    }

    return {
      ok: true,
      userId: auth.userId,
      email: auth.email,
      token: auth.token,
      roles: rolesResult.roles,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not verify admin access.";
    return { ok: false, error: message, status: 500 };
  }
}
