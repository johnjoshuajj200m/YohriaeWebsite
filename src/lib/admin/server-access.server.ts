import { createClient } from "@supabase/supabase-js";
import {
  readSupabaseAnonKey,
  readSupabaseUrl,
  validateSupabasePublicEnv,
  validateSupabaseServiceEnv,
} from "@/lib/env.server";

export type DashboardRole = "super_admin" | "admin" | "editor" | "viewer";

type AccessOptions = {
  allowedRoles?: readonly DashboardRole[];
  forbiddenMessage?: string;
};

type ServerAccessResult =
  | { ok: true; userId: string; email: string | null; roles: DashboardRole[] }
  | { ok: false; error: string; status: number };

const DASHBOARD_ROLES = new Set<DashboardRole>(["super_admin", "admin", "editor", "viewer"]);

function asDashboardRole(role: string | null | undefined): DashboardRole | null {
  if (!role || !DASHBOARD_ROLES.has(role as DashboardRole)) return null;
  return role as DashboardRole;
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
    return { ok: false, error: "Unauthorized: sign in as an admin.", status: 401 };
  }

  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) {
    return { ok: false, error: "Unauthorized: missing access token.", status: 401 };
  }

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

export async function assertServerAdminAccess(
  request: Request,
  options: AccessOptions = {},
): Promise<ServerAccessResult> {
  const auth = await authenticateRequest(request);
  if (!auth.ok) return auth;

  const serviceEnv = validateSupabaseServiceEnv();
  if (!serviceEnv.ok) {
    return { ok: false, error: serviceEnv.message, status: 500 };
  }

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: adminRow, error: adminError }, { data: roleRows, error: rolesError }] =
      await Promise.all([
        supabaseAdmin.from("admins").select("role").eq("user_id", auth.userId).maybeSingle(),
        supabaseAdmin.from("user_roles").select("role").eq("user_id", auth.userId),
      ]);

    if (adminError || rolesError) {
      return { ok: false, error: "Could not verify admin access.", status: 500 };
    }

    const roles = new Set<DashboardRole>();
    const adminRole = asDashboardRole(adminRow?.role);
    if (adminRole) roles.add(adminRole);
    for (const row of roleRows ?? []) {
      const role = asDashboardRole(row.role);
      if (role) roles.add(role);
    }

    const resolvedRoles = [...roles];
    if (resolvedRoles.length === 0) {
      return {
        ok: false,
        error: options.forbiddenMessage ?? "Forbidden: admin dashboard role required.",
        status: 403,
      };
    }

    if (
      options.allowedRoles &&
      !resolvedRoles.some((role) => options.allowedRoles?.includes(role))
    ) {
      return {
        ok: false,
        error: options.forbiddenMessage ?? "Forbidden: insufficient admin permissions.",
        status: 403,
      };
    }

    return { ok: true, userId: auth.userId, email: auth.email, roles: resolvedRoles };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not verify admin access.";
    return { ok: false, error: message, status: 500 };
  }
}
