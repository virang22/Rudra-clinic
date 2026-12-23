ALTER TABLE public.appointments
ADD COLUMN IF NOT EXISTS preferred_time time without time zone;

CREATE TABLE IF NOT EXISTS public.appointment_slot_usage (
  appointment_date date NOT NULL,
  appointment_time time without time zone NOT NULL,
  booking_count integer NOT NULL DEFAULT 0 CHECK (booking_count >= 0 AND booking_count <= 2),
  PRIMARY KEY (appointment_date, appointment_time)
);

ALTER TABLE public.appointment_slot_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.appointment_slot_usage FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reserve_appointment_slot(
  slot_date date,
  slot_time time without time zone
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.appointment_slot_usage (
    appointment_date,
    appointment_time,
    booking_count
  )
  VALUES (slot_date, slot_time, 1)
  ON CONFLICT (appointment_date, appointment_time)
  DO UPDATE
  SET booking_count = public.appointment_slot_usage.booking_count + 1
  WHERE public.appointment_slot_usage.booking_count < 2;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This appointment slot is full.'
      USING ERRCODE = '23514';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_appointment_slot(
  slot_date date,
  slot_time time without time zone
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.appointment_slot_usage
  SET booking_count = booking_count - 1
  WHERE appointment_date = slot_date
    AND appointment_time = slot_time
    AND booking_count > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_appointment_slot(date, time) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_appointment_slot(date, time) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.validate_appointment_slot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  clinic_now timestamp without time zone;
  start_time time without time zone;
BEGIN
  IF NEW.preferred_date IS NULL OR NEW.preferred_time IS NULL THEN
    RAISE EXCEPTION 'Choose an appointment date and time.'
      USING ERRCODE = '23514';
  END IF;

  IF EXTRACT(ISODOW FROM NEW.preferred_date) > 5 THEN
    RAISE EXCEPTION 'Appointments are available Monday to Friday only.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.preferred_time >= TIME '09:00' AND NEW.preferred_time < TIME '13:00' THEN
    start_time := TIME '09:00';
  ELSIF NEW.preferred_time >= TIME '15:00' AND NEW.preferred_time < TIME '20:00' THEN
    start_time := TIME '15:00';
  ELSE
    RAISE EXCEPTION 'The selected time is outside clinic hours.'
      USING ERRCODE = '23514';
  END IF;

  IF MOD(EXTRACT(EPOCH FROM (NEW.preferred_time - start_time))::integer, 1800) <> 0 THEN
    RAISE EXCEPTION 'Appointments must start on a 30-minute slot.'
      USING ERRCODE = '23514';
  END IF;

  clinic_now := NOW() AT TIME ZONE 'Asia/Kolkata';
  IF NEW.preferred_date < clinic_now::date
    OR (NEW.preferred_date = clinic_now::date AND NEW.preferred_time <= clinic_now::time) THEN
    RAISE EXCEPTION 'Choose a future appointment slot.'
      USING ERRCODE = '23514';
  END IF;

  PERFORM public.reserve_appointment_slot(NEW.preferred_date, NEW.preferred_time);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.maintain_appointment_slot_usage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  was_active boolean;
  is_active boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.preferred_time IS NOT NULL AND LOWER(COALESCE(OLD.status, '')) <> 'cancelled' THEN
      PERFORM public.release_appointment_slot(OLD.preferred_date, OLD.preferred_time);
    END IF;
    RETURN OLD;
  END IF;

  was_active := LOWER(COALESCE(OLD.status, '')) <> 'cancelled';
  is_active := LOWER(COALESCE(NEW.status, '')) <> 'cancelled';

  IF OLD.preferred_time IS NOT NULL AND was_active AND NOT is_active THEN
    PERFORM public.release_appointment_slot(OLD.preferred_date, OLD.preferred_time);
  ELSIF OLD.preferred_time IS NOT NULL AND NOT was_active AND is_active THEN
    PERFORM public.reserve_appointment_slot(OLD.preferred_date, OLD.preferred_time);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS appointments_validate_slot ON public.appointments;
CREATE TRIGGER appointments_validate_slot
BEFORE INSERT ON public.appointments
FOR EACH ROW
EXECUTE FUNCTION public.validate_appointment_slot();

DROP TRIGGER IF EXISTS appointments_maintain_slot_usage ON public.appointments;
CREATE TRIGGER appointments_maintain_slot_usage
AFTER DELETE OR UPDATE OF status ON public.appointments
FOR EACH ROW
EXECUTE FUNCTION public.maintain_appointment_slot_usage();
