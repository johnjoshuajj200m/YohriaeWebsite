import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  readSupabaseAnonKey,
  readSupabaseUrl,
  validateSupabasePublicEnv,
  validateSupabaseServiceEnv,
} from "@/lib/env.server";
import { getPermissions, type AdminPermissions, type AppRole } from "./permissions";

const DASHBOARD_ROLES: AppRole[] = ["super_admin", "admin", "editor", "viewer"];

type BooleanPermission = {
  [K in keyof AdminPermissions]: AdminPermissions[K] extends boolean ? K : never;
}[keyof AdminPermissions];

type ServerAccessResult =
  | {
      ok: true;
      userId: string;
      email: string | null;
      roles: AppRole[];
      permissions: AdminPermissions;
    }
  | { ok: false; error: string; status: number };

function isDashboardRole(role: string | null | undefined): role is AppRole {
  return DASHBOARD_ROLES.includes(role as AppRole);
}

function uniqueDashboardRoles(roles: Array<string | null | undefined>): AppRole[] {
  const seen = new Set<AppRole>();
  for (const role of roles) {
    if (isDashboardRole(role)) seen.add(role);
  }
  return [...seen];
}

async function getAuthenticatedUser(
  request: Request,
  unauthorizedMessage: string,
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
    return { ok: false, error: unauthorizedMessage, status: 401 };
  }

  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) {
    return { ok: false, error: "Unauthorized: missing access token.", status: 401 };
  }

  const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return { ok: false, error: "Unauthorized: invalid session.", status: 401 };
  }

  return { ok: true, userId: data.user.id, email: data.user.email ?? null };
}

export async function requireAdminPermission(
  request: Request,
  permission: BooleanPermission,
  forbiddenMessage: string,
  unauthorizedMessage = "Unauthorized: sign in as an admin to use this endpoint.",
): Promise<ServerAccessResult> {
  try {
    const auth = await getAuthenticatedUser(request, unauthorizedMessage);
    if (!auth.ok) return auth;

    const serviceEnv = validateSupabaseServiceEnv();
    if (!serviceEnv.ok) {
      return { ok: false, error: serviceEnv.message, status: 500 };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: adminRows, error: adminError }, { data: roleRows, error: rolesError }] =
      await Promise.all([
        supabaseAdmin.from("admins").select("role").eq("user_id", auth.userId),
        supabaseAdmin.from("user_roles").select("role").eq("user_id", auth.userId),
      ]);

    if (adminError || rolesError) {
      return {
        ok: false,
        error: adminError?.message ?? rolesError?.message ?? "Could not verify admin access.",
        status: 500,
      };
    }

    const roles = uniqueDashboardRoles([
      ...(adminRows ?? []).map((row) => row.role),
      ...(roleRows ?? []).map((row) => row.role),
    ]);
    const permissions = getPermissions(roles);

    if (!permissions.canViewDashboard || !permissions[permission]) {
      return { ok: false, error: forbiddenMessage, status: 403 };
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
