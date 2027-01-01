-- ============================================================================
--  Lock down admin role-management writes.
--
--  The browser admin app talks directly to Supabase, so RLS must prevent a
--  regular admin from promoting themselves or other users to super_admin.
-- ============================================================================

-- public.admins: staff can keep reading through existing select policies, but
-- only super_admin users may create, change, or delete admin rows.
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

-- public.user_roles: these rows drive public.has_role(), so regular admins must
-- not be able to grant or revoke dashboard roles directly via the Supabase API.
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

-- public.admin_invites was already intended to be super_admin-only; recreate
-- the final policies defensively so older databases drop the permissive policy.
DROP POLICY IF EXISTS "admin_invites_manage" ON public.admin_invites;
DROP POLICY IF EXISTS "admin_invites_select_super" ON public.admin_invites;
DROP POLICY IF EXISTS "admin_invites_insert_super" ON public.admin_invites;
DROP POLICY IF EXISTS "admin_invites_update_super" ON public.admin_invites;
DROP POLICY IF EXISTS "admin_invites_delete_super" ON public.admin_invites;

CREATE POLICY "admin_invites_select_super" ON public.admin_invites
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "admin_invites_insert_super" ON public.admin_invites
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "admin_invites_update_super" ON public.admin_invites
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "admin_invites_delete_super" ON public.admin_invites
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'));

NOTIFY pgrst, 'reload schema';
