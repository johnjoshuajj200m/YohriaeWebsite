import { createClient } from "@supabase/supabase-js";
import type { AdminPermissions } from "@/lib/admin/permissions";
import { getPermissions } from "@/lib/admin/permissions";
import {
  readSupabaseAnonKey,
  readSupabaseUrl,
  validateSupabasePublicEnv,
  validateSupabaseServiceEnv,
} from "@/lib/env.server";

type AdminAccessSuccess = {
  ok: true;
  userId: string;
  email: string | null;
  roles: string[];
  permissions: AdminPermissions;
};

type AdminAccessFailure = {
  ok: false;
  error: string;
  status: number;
};

export type AdminAccessResult = AdminAccessSuccess | AdminAccessFailure;

type RequireAdminAccessOptions = {
  isAllowed?: (permissions: AdminPermissions, roles: string[]) => boolean;
  unauthorizedMessage: string;
  forbiddenMessage: string;
};

function uniqueRoles(roles: Array<string | null | undefined>) {
  return [...new Set(roles.filter((role): role is string => Boolean(role)))];
}

async function getAuthenticatedUser(
  request: Request,
  unauthorizedMessage: string,
): Promise<{ ok: true; userId: string; email: string | null } | AdminAccessFailure> {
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

export async function requireAdminAccess(
  request: Request,
  options: RequireAdminAccessOptions,
): Promise<AdminAccessResult> {
  try {
    const auth = await getAuthenticatedUser(request, options.unauthorizedMessage);
    if (!auth.ok) return auth;

    const serviceEnv = validateSupabaseServiceEnv();
    if (!serviceEnv.ok) {
      return { ok: false, error: serviceEnv.message, status: 500 };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ data: adminRow }, { data: roleRows }] = await Promise.all([
      supabaseAdmin.from("admins").select("role").eq("user_id", auth.userId).maybeSingle(),
      supabaseAdmin.from("user_roles").select("role").eq("user_id", auth.userId),
    ]);

    const roles = uniqueRoles([
      adminRow?.role,
      ...((roleRows ?? []) as Array<{ role: string | null }>).map((row) => row.role),
    ]);
    const permissions = getPermissions(roles);

    if (!permissions.canViewDashboard) {
      return { ok: false, error: options.forbiddenMessage, status: 403 };
    }

    if (options.isAllowed && !options.isAllowed(permissions, roles)) {
      return { ok: false, error: options.forbiddenMessage, status: 403 };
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
    if (message.includes("Missing Supabase")) {
      return { ok: false, error: "Supabase server configuration is missing.", status: 500 };
    }
    return { ok: false, error: message || "Could not verify admin access.", status: 500 };
  }
}
