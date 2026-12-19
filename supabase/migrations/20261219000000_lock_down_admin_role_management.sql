-- ============================================================================
--  YOHRIAE — lock down dashboard role management
--
--  Browser admin pages use the public Supabase client, so RLS is the security
--  boundary for role grants. Keep role visibility for dashboard admins, but
--  make every write path that changes dashboard access super-admin-only.
-- ============================================================================

-- public.admins: retain the existing SELECT policy, but replace the permissive
-- admin/super_admin write policy with explicit super-admin-only writes.
DROP POLICY IF EXISTS "admins_manage" ON public.admins;
DROP POLICY IF EXISTS "admins_insert_super" ON public.admins;
DROP POLICY IF EXISTS "admins_update_super" ON public.admins;
DROP POLICY IF EXISTS "admins_delete_super" ON public.admins;

CREATE POLICY "admins_insert_super" ON public.admins
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "admins_update_super" ON public.admins
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "admins_delete_super" ON public.admins
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- public.user_roles: dashboard access is derived from these rows too, so
-- regular admins must not be able to grant, change, or remove roles directly.
DROP POLICY IF EXISTS "user_roles_insert_admin" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_update_admin" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_delete_admin" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_insert_super" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_update_super" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_delete_super" ON public.user_roles;

CREATE POLICY "user_roles_insert_super" ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "user_roles_update_super" ON public.user_roles
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "user_roles_delete_super" ON public.user_roles
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

-- public.admin_invites is already super-admin-only in the previous migration,
-- but drop any older all-in-one policy defensively in case environments applied
-- only part of the history before this migration.
DROP POLICY IF EXISTS "admin_invites_manage" ON public.admin_invites;

NOTIFY pgrst, 'reload schema';
