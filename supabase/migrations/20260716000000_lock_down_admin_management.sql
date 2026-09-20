-- ============================================================================
--  YOHRIAE — lock down admin role management
--  Safe to run multiple times (idempotent).
--
--  public.admins controls dashboard privileges. Regular admins may read staff
--  rows, but only super_admin users should be able to create, update, or delete
--  admin rows; otherwise an admin can promote themselves to super_admin.
-- ============================================================================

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

NOTIFY pgrst, 'reload schema';
