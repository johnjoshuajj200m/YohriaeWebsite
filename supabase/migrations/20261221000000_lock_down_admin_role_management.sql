-- Prevent regular admins from granting, changing, or removing dashboard roles
-- through the browser Supabase client. Super admins keep role-management access.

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

-- Defensive cleanup for older databases that still have the broad invite policy.
DROP POLICY IF EXISTS "admin_invites_manage" ON public.admin_invites;
