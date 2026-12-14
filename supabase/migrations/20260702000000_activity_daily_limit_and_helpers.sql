-- FocusFlow AI — Phase 2: atomic 1,440-minute daily activity limit,
-- valid negative time corrections, and pagination index support.
-- Idempotent and safe for existing user data.

-- 1. Allow non-zero signed duration_minutes in [-1440, 1440] so valid
--    negative time adjustments can be stored alongside positive entries.
ALTER TABLE public.activities
  DROP CONSTRAINT IF EXISTS activities_duration_minutes_check;

ALTER TABLE public.activities
  ADD CONSTRAINT activities_duration_minutes_check
  CHECK (duration_minutes <> 0 AND duration_minutes >= -1440 AND duration_minutes <= 1440);

-- 2. Transaction-safe, concurrency-safe trigger enforcing [0, 1440] daily total
--    per (user_id, activity_date) using a transaction-scoped advisory lock.
CREATE OR REPLACE FUNCTION public.enforce_daily_activity_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  other_total integer;
  old_same_day_total integer;
  new_total integer;
  remaining integer;
BEGIN
  -- Serialize concurrent writes for the same (user_id, activity_date)
  PERFORM pg_advisory_xact_lock(
    hashtext(NEW.user_id::text || ':' || NEW.activity_date::text)
  );

  SELECT COALESCE(SUM(duration_minutes), 0)
    INTO other_total
    FROM public.activities
   WHERE user_id = NEW.user_id
     AND activity_date = NEW.activity_date
     AND (TG_OP = 'INSERT' OR id <> NEW.id);

  new_total := other_total + NEW.duration_minutes;
  remaining := GREATEST(0, 1440 - other_total);

  IF new_total < 0 THEN
    RAISE EXCEPTION
      'Daily tracked duration cannot be negative (% existing minutes on %)',
      other_total, NEW.activity_date
      USING ERRCODE = 'check_violation';
  END IF;

  IF new_total > 1440 THEN
    -- Allow valid reductions on legacy dates that already exceeded 1,440m
    IF TG_OP = 'INSERT' AND NEW.duration_minutes < 0 AND new_total < other_total THEN
      RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.activity_date = NEW.activity_date THEN
      old_same_day_total := other_total + OLD.duration_minutes;
      IF new_total < old_same_day_total THEN
        RETURN NEW;
      END IF;
    END IF;

    RAISE EXCEPTION
      'Daily activity limit of 1440 minutes exceeded (% minutes already logged, % remaining on %)',
      other_total, remaining, NEW.activity_date
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_activities_daily_limit ON public.activities;
CREATE TRIGGER trg_activities_daily_limit
  BEFORE INSERT OR UPDATE OF user_id, activity_date, duration_minutes
  ON public.activities
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_daily_activity_limit();

-- 3. Helpful index for newest-first paginated queries on recent activities.
CREATE INDEX IF NOT EXISTS idx_activities_user_date_created
  ON public.activities(user_id, activity_date DESC, created_at DESC);
