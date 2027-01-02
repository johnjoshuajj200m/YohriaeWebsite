import { supabase } from "@/integrations/supabase/client";

const DASHBOARD_ROLES = ["super_admin", "admin", "editor", "viewer"] as const;

type AdminRole = (typeof DASHBOARD_ROLES)[number];

function isDashboardRole(role: string | null): role is AdminRole {
  return DASHBOARD_ROLES.includes(role as AdminRole);
}

function sortRoles(roles: Iterable<AdminRole>) {
  const roleSet = new Set(roles);
  return DASHBOARD_ROLES.filter((role) => roleSet.has(role));
}

async function findAdminRoles(column: "user_id" | "id" | "email", value: string) {
  const { data, error } = await supabase
    .from("admins")
    .select("role")
    .eq(column, value)
    .in("role", [...DASHBOARD_ROLES]);

  if (error || !data) return [];
  return data.map((row) => row.role).filter(isDashboardRole);
}

async function findUserRoles(userId: string) {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", [...DASHBOARD_ROLES]);

  if (error || !data) return [];
  return data.map((row) => row.role).filter(isDashboardRole);
}

export async function getDashboardRoles(userId: string, email?: string | null) {
  try {
    const roles = [
      ...(await findAdminRoles("user_id", userId)),
      ...(await findAdminRoles("id", userId)),
      ...(email ? await findAdminRoles("email", email) : []),
      ...(await findUserRoles(userId)),
    ];

    return sortRoles(roles);
  } catch {
    return [];
  }
}

export async function userHasDashboardAccess(userId: string, email?: string | null) {
  const roles = await getDashboardRoles(userId, email);
  return roles.length > 0;
}
