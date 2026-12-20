import { createClient } from "@supabase/supabase-js";
import type { AdminPermissions } from "./permissions";
import { getPermissions } from "./permissions";
import {
  readSupabaseAnonKey,
  readSupabaseUrl,
  validateSupabasePublicEnv,
  validateSupabaseServiceEnv,
} from "@/lib/env.server";

type AuthenticatedDashboardAccess =
  | {
      ok: true;
      userId: string;
      email: string | null;
      roles: string[];
      permissions: AdminPermissions;
    }
  | { ok: false; error: string; status: number };

function getBearerToken(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return undefined;
  return authHeader.replace("Bearer ", "").trim() || undefined;
}

async function getAuthenticatedUser(request: Request) {
  const publicEnv = validateSupabasePublicEnv();
  if (!publicEnv.ok) {
    return { ok: false as const, error: publicEnv.message, status: 500 };
  }

  const supabaseUrl = readSupabaseUrl();
  const supabaseAnonKey = readSupabaseAnonKey();
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false as const, error: publicEnv.message, status: 500 };
  }

  const token = getBearerToken(request);
  if (!token) {
    return { ok: false as const, error: "Unauthorized: sign in as an admin.", status: 401 };
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return { ok: false as const, error: "Unauthorized: invalid session.", status: 401 };
  }

  return {
    ok: true as const,
    userId: data.user.id,
    email: data.user.email ?? null,
  };
}

async function getDashboardRoles(userId: string) {
  const serviceEnv = validateSupabaseServiceEnv();
  if (!serviceEnv.ok) {
    return { ok: false as const, error: serviceEnv.message, status: 500 };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: adminRow, error: adminError }, { data: roleRows, error: rolesError }] =
    await Promise.all([
      supabaseAdmin.from("admins").select("role").eq("user_id", userId).maybeSingle(),
      supabaseAdmin.from("user_roles").select("role").eq("user_id", userId),
    ]);

  if (adminError) {
    return { ok: false as const, error: adminError.message, status: 500 };
  }
  if (rolesError) {
    return { ok: false as const, error: rolesError.message, status: 500 };
  }

  const roles = new Set<string>();
  if (typeof adminRow?.role === "string") roles.add(adminRow.role);
  for (const row of roleRows ?? []) {
    if (typeof row.role === "string") roles.add(row.role);
  }

  return { ok: true as const, roles: [...roles] };
}

export async function requireDashboardPermission(
  request: Request,
  canAccess: (permissions: AdminPermissions) => boolean,
  forbiddenMessage: string,
): Promise<AuthenticatedDashboardAccess> {
  try {
    const auth = await getAuthenticatedUser(request);
    if (!auth.ok) return auth;

    const dashboardRoles = await getDashboardRoles(auth.userId);
    if (!dashboardRoles.ok) return dashboardRoles;

    const permissions = getPermissions(dashboardRoles.roles);
    if (!permissions.canViewDashboard || !canAccess(permissions)) {
      return { ok: false, error: forbiddenMessage, status: 403 };
    }

    return {
      ok: true,
      userId: auth.userId,
      email: auth.email,
      roles: dashboardRoles.roles,
      permissions,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message || "Could not verify admin access.", status: 500 };
  }
}
