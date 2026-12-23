-- Run after appointment-slots.sql and secure-appointment-read.sql.
ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

REVOKE INSERT ON TABLE public.appointments FROM anon;
GRANT INSERT ON TABLE public.appointments TO authenticated;

DO $$
DECLARE
  existing_policy RECORD;
BEGIN
  FOR existing_policy IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'appointments'
      AND cmd = 'INSERT'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.appointments', existing_policy.policyname);
  END LOOP;
END
$$;

CREATE POLICY "authenticated_clients_can_create_appointments"
ON public.appointments
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() IS NOT NULL);

CREATE OR REPLACE FUNCTION public.get_appointment_slot_availability(slot_date date)
RETURNS TABLE (
  preferred_time time without time zone,
  remaining_slots integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH slots(preferred_time) AS (
    SELECT (TIME '09:00' + series.slot_index * INTERVAL '30 minutes')::time
    FROM generate_series(0, 7) AS series(slot_index)
    UNION ALL
    SELECT (TIME '15:00' + series.slot_index * INTERVAL '30 minutes')::time
    FROM generate_series(0, 9) AS series(slot_index)
  )
  SELECT
    slots.preferred_time,
    GREATEST(0, 2 - COALESCE(slot_counts.booking_count, 0))::integer
  FROM slots
  LEFT JOIN public.appointment_slot_usage AS slot_counts
    ON slot_counts.appointment_date = slot_date
    AND slot_counts.appointment_time = slots.preferred_time
  WHERE slot_date IS NOT NULL
    AND EXTRACT(ISODOW FROM slot_date) BETWEEN 1 AND 5
    AND slot_date >= (NOW() AT TIME ZONE 'Asia/Kolkata')::date
  ORDER BY slots.preferred_time;
$$;

REVOKE ALL
ON FUNCTION public.get_appointment_slot_availability(date)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
ON FUNCTION public.get_appointment_slot_availability(date)
TO authenticated;
