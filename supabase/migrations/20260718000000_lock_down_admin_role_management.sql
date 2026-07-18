-- Lock down role-management writes to super admins only.
-- The browser uses the public Supabase key, so RLS must be the privilege boundary
-- for direct API calls that bypass the admin UI.

-- admins: staff can still read via the existing select policy, but only super
-- admins can create, change, or remove admin accounts.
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

-- user_roles: previous policies allowed any admin to grant roles, including
-- super_admin, through the public Supabase API.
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

-- Preserve the stricter admin_invites policy as the final state in case older
-- migrations are replayed or this migration is applied to a partially patched DB.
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
