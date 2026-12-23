DO $$
DECLARE
  existing_policy RECORD;
BEGIN
  FOR existing_policy IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'appointments'
      AND cmd IN ('SELECT', 'ALL')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.appointments', existing_policy.policyname);
  END LOOP;
END
$$;

CREATE POLICY "clinic_google_account_can_read_appointments"
ON public.appointments
FOR SELECT
TO authenticated
USING ((auth.jwt() ->> 'email') = 'virangbaldaniya256@gmail.com');
