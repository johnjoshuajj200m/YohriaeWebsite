import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/admin/permissions";

const DASHBOARD_ROLES: AppRole[] = ["super_admin", "admin", "editor", "viewer"];

function isDashboardRole(role: string | null): role is AppRole {
  return role === "super_admin" || role === "admin" || role === "editor" || role === "viewer";
}

function uniqueDashboardRoles(...roleLists: (string | null | undefined)[][]) {
  return Array.from(
    new Set(roleLists.flat().filter((role): role is AppRole => isDashboardRole(role ?? null))),
  );
}

async function findAdminRoles(column: "user_id" | "id" | "email", value: string) {
  const { data, error } = await supabase
    .from("admins")
    .select("role")
    .eq(column, value)
    .in("role", DASHBOARD_ROLES);

  if (error || !data) return [];
  return data.map((row) => row.role);
}

async function findUserRoles(userId: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", DASHBOARD_ROLES);

  if (error || !data) return [];
  return data.map((row) => row.role);
}

export async function getDashboardRoles(userId: string, email?: string | null) {
  try {
    const [userRoles, adminRolesByUserId, adminRolesById, adminRolesByEmail] = await Promise.all([
      findUserRoles(userId),
      findAdminRoles("user_id", userId),
      findAdminRoles("id", userId),
      email ? findAdminRoles("email", email) : Promise.resolve([]),
    ]);

    return uniqueDashboardRoles(userRoles, adminRolesByUserId, adminRolesById, adminRolesByEmail);
  } catch {
    return [];
  }
}

export async function userHasDashboardAccess(userId: string, email?: string | null) {
  const roles = await getDashboardRoles(userId, email);
  return roles.length > 0;
}
