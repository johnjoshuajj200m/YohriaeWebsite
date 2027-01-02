-- Lock role-management writes to super admins and keep all invited staff roles dashboard-loginable.
-- Safe to run multiple times.

-- Invites can provision editor/viewer staff too; those roles still need admins rows for dashboard login.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  invite_role public.app_role;
BEGIN
  INSERT INTO public.profiles (id, display_name, avatar_url, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    NEW.raw_user_meta_data->>'avatar_url',
    NEW.email
  )
  ON CONFLICT (id) DO UPDATE SET
    display_name = COALESCE(EXCLUDED.display_name, public.profiles.display_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
    email = COALESCE(EXCLUDED.email, public.profiles.email);

  SELECT role INTO invite_role
  FROM public.admin_invites
  WHERE lower(email) = lower(NEW.email) AND accepted_at IS NULL
  LIMIT 1;

  IF invite_role IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, invite_role)
    ON CONFLICT (user_id, role) DO NOTHING;

    INSERT INTO public.admins (user_id, email, role)
    VALUES (NEW.id, NEW.email, invite_role)
    ON CONFLICT (user_id) DO UPDATE
      SET email = EXCLUDED.email, role = EXCLUDED.role;

    UPDATE public.admin_invites
    SET accepted_at = now()
    WHERE lower(email) = lower(NEW.email) AND accepted_at IS NULL;
  END IF;

  RETURN NEW;
END $$;

-- Backfill admins rows for existing invited editor/viewer accounts that only received user_roles.
WITH ranked_roles AS (
  SELECT DISTINCT ON (ur.user_id)
    ur.user_id,
    au.email,
    ur.role
  FROM public.user_roles ur
  LEFT JOIN auth.users au ON au.id = ur.user_id
  WHERE ur.role IN ('super_admin', 'admin', 'editor', 'viewer')
  ORDER BY
    ur.user_id,
    CASE ur.role
      WHEN 'super_admin' THEN 1
      WHEN 'admin' THEN 2
      WHEN 'editor' THEN 3
      WHEN 'viewer' THEN 4
      ELSE 5
    END
)
INSERT INTO public.admins (user_id, email, role)
SELECT user_id, email, role
FROM ranked_roles
ON CONFLICT (user_id) DO UPDATE
  SET email = COALESCE(EXCLUDED.email, public.admins.email),
      role = public.admins.role;

-- public.admins writes change dashboard privileges, so only super admins may perform them.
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

-- public.user_roles writes can grant the same privileges as admins rows.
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

-- Invites may contain temporary passwords; keep invite management super-admin-only.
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
