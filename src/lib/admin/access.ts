import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/admin/permissions";

const DASHBOARD_ROLES: AppRole[] = ["super_admin", "admin", "editor", "viewer"];

function isDashboardRole(role: string | null | undefined): role is AppRole {
  return DASHBOARD_ROLES.includes(role as AppRole);
}

async function findAdminRole(column: "user_id" | "id" | "email", value: string) {
  const { data, error } = await supabase
    .from("admins")
    .select("role")
    .eq(column, value)
    .in("role", DASHBOARD_ROLES)
    .maybeSingle();

  if (error || !data || !isDashboardRole(data.role)) return null;
  return data.role;
}

async function findUserRoles(userId: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", DASHBOARD_ROLES);

  if (error || !data) return [];
  return [...new Set(data.map((row) => row.role).filter(isDashboardRole))];
}

export async function getDashboardRoles(userId: string, email?: string | null) {
  try {
    const roles = await findUserRoles(userId);
    if (roles.length > 0) return roles;

    const fallbackRole =
      (await findAdminRole("user_id", userId)) ??
      (await findAdminRole("id", userId)) ??
      (email ? await findAdminRole("email", email) : null);

    return fallbackRole ? [fallbackRole] : [];
  } catch {
    return [];
  }
}

export async function userHasDashboardAccess(userId: string, email?: string | null) {
  const roles = await getDashboardRoles(userId, email);
  return roles.length > 0;
}
