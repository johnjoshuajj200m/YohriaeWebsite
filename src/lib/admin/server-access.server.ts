import { getPermissions, type AdminPermissions } from "@/lib/admin/permissions";
import {
  readSupabaseAnonKey,
  readSupabaseUrl,
  validateSupabasePublicEnv,
  validateSupabaseServiceEnv,
} from "@/lib/env.server";

export type AdminPermission = keyof Omit<AdminPermissions, "role">;

type AdminAccess =
  | {
      ok: true;
      userId: string;
      email: string | null;
      roles: string[];
      permissions: AdminPermissions;
    }
  | { ok: false; error: string; status: number };

function uniqueRoles(...roleLists: (string | null | undefined)[][]) {
  return Array.from(new Set(roleLists.flat().filter((role): role is string => Boolean(role))));
}

async function authenticateRequest(
  request: Request,
): Promise<
  { ok: true; userId: string; email: string | null } | { ok: false; error: string; status: number }
> {
  const publicEnv = validateSupabasePublicEnv();
  if (!publicEnv.ok) {
    return { ok: false, error: publicEnv.message, status: 500 };
  }

  const supabaseUrl = readSupabaseUrl();
  const supabaseAnonKey = readSupabaseAnonKey();
  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, error: publicEnv.message, status: 500 };
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return {
      ok: false,
      error: "Unauthorized: sign in as an admin to use this endpoint.",
      status: 401,
    };
  }

  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) {
    return { ok: false, error: "Unauthorized: missing access token.", status: 401 };
  }

  const { createClient } = await import("@supabase/supabase-js");
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return { ok: false, error: "Unauthorized: invalid session.", status: 401 };
  }

  return { ok: true, userId: data.user.id, email: data.user.email ?? null };
}

export async function getAuthenticatedAdminAccess(request: Request): Promise<AdminAccess> {
  try {
    const auth = await authenticateRequest(request);
    if (!auth.ok) return auth;

    const serviceEnv = validateSupabaseServiceEnv();
    if (!serviceEnv.ok) {
      return { ok: false, error: serviceEnv.message, status: 500 };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: adminRows, error: adminError }, { data: userRoleRows, error: roleError }] =
      await Promise.all([
        supabaseAdmin.from("admins").select("role").eq("user_id", auth.userId),
        supabaseAdmin.from("user_roles").select("role").eq("user_id", auth.userId),
      ]);

    if (adminError || roleError) {
      return {
        ok: false,
        error: adminError?.message ?? roleError?.message ?? "Could not verify admin access.",
        status: 500,
      };
    }

    const roles = uniqueRoles(
      (adminRows ?? []).map((row) => row.role),
      (userRoleRows ?? []).map((row) => row.role),
    );
    const permissions = getPermissions(roles);
    if (!permissions.canViewDashboard) {
      return { ok: false, error: "Forbidden: admin role required.", status: 403 };
    }

    return {
      ok: true,
      userId: auth.userId,
      email: auth.email,
      roles,
      permissions,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message || "Could not verify admin access.", status: 500 };
  }
}

export async function requireAdminPermission(
  request: Request,
  permission: AdminPermission,
  forbiddenMessage = "Forbidden: insufficient admin permissions.",
): Promise<AdminAccess> {
  const access = await getAuthenticatedAdminAccess(request);
  if (!access.ok) return access;
  if (!access.permissions[permission]) {
    return { ok: false, error: forbiddenMessage, status: 403 };
  }
  return access;
}
