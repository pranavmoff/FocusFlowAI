-- FocusFlow AI — Phases 3–7 enhancements
-- Idempotent and safe for existing user data.

-- 1. Extend profiles with timezone, notification preferences, and delete policy.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'UTC';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS notification_preferences jsonb NOT NULL
    DEFAULT '{"dailyReminder":true,"weeklyReport":true,"streakAlerts":true,"milestoneCelebrations":true}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
      AND policyname = 'own profile delete'
  ) THEN
    CREATE POLICY "own profile delete"
      ON public.profiles
      FOR DELETE
      USING (auth.uid() = id);
  END IF;
END $$;

-- 2. Preserve previous Life Story versions and support source-hash caching.
ALTER TABLE public.life_stories
  DROP CONSTRAINT IF EXISTS life_stories_user_id_period_type_period_key_key;

ALTER TABLE public.life_stories
  ADD COLUMN IF NOT EXISTS version int NOT NULL DEFAULT 1;

ALTER TABLE public.life_stories
  ADD COLUMN IF NOT EXISTS source_hash text;

ALTER TABLE public.life_stories
  ADD COLUMN IF NOT EXISTS structured_data jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_life_stories_lookup
  ON public.life_stories(user_id, period_type, period_key, created_at DESC);

-- 3. Align SQL compute_focusflow_score with TypeScript computeMetrics()
--    (no artificial +25 productivity/focus baselines; handles <= 0 minutes safely).
CREATE OR REPLACE FUNCTION public.compute_focusflow_score(target uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  total_min numeric;
  weighted_pos numeric;
  weighted_neg numeric;
  productive_min numeric;
  focus_min numeric;
  distract_min numeric;
  wellness_min numeric;
  days_with_productive int;
  productivity numeric;
  consistency numeric;
  focus numeric;
  wellness numeric;
  distraction numeric;
  base numeric;
  habit_bonus numeric;
  activity_count int;
  focus_denom numeric;
BEGIN
  SELECT COUNT(*) INTO activity_count
  FROM public.activities
  WHERE user_id = target
    AND activity_date >= CURRENT_DATE - INTERVAL '6 days';

  IF activity_count = 0 THEN
    RETURN 0;
  END IF;

  SELECT
    GREATEST(0, COALESCE(SUM(duration_minutes), 0)),
    GREATEST(0, COALESCE(SUM(CASE WHEN score > 0 THEN duration_minutes * (score::numeric / 10) END), 0)),
    GREATEST(0, COALESCE(SUM(CASE WHEN score < 0 THEN duration_minutes * (abs(score)::numeric / 10) END), 0)),
    GREATEST(0, COALESCE(SUM(CASE WHEN category IN ('learning', 'work') AND score > 0 THEN duration_minutes END), 0)),
    GREATEST(0, COALESCE(SUM(CASE WHEN category IN ('learning', 'work') AND score >= 7 THEN duration_minutes END), 0)),
    GREATEST(0, COALESCE(SUM(CASE WHEN score <= -2 THEN duration_minutes END), 0)),
    GREATEST(0, COALESCE(SUM(CASE WHEN category IN ('fitness', 'wellness') THEN duration_minutes END), 0))
  INTO total_min, weighted_pos, weighted_neg, productive_min, focus_min, distract_min, wellness_min
  FROM public.activities
  WHERE user_id = target
    AND activity_date >= CURRENT_DATE - INTERVAL '6 days';

  IF total_min <= 0 THEN
    RETURN 0;
  END IF;

  SELECT COUNT(*) INTO days_with_productive
  FROM (
    SELECT activity_date
    FROM public.activities
    WHERE user_id = target
      AND activity_date >= CURRENT_DATE - INTERVAL '6 days'
      AND score >= 5
    GROUP BY activity_date
    HAVING COALESCE(SUM(duration_minutes), 0) > 0
  ) productive_days;

  productivity := GREATEST(0, LEAST(100, ((weighted_pos - 0.5 * weighted_neg) / GREATEST(total_min, 60)) * 100));
  consistency := LEAST(100, (days_with_productive::numeric / 7) * 100);
  focus_denom := productive_min + distract_min;
  IF focus_denom > 0 THEN
    focus := GREATEST(0, LEAST(100, (focus_min / focus_denom) * 100));
  ELSE
    focus := 0;
  END IF;
  wellness := LEAST(100, (wellness_min / (7 * 60)) * 100);
  distraction := LEAST(100, (distract_min / (7 * 60)) * 100);
  base := 0.4 * productivity + 0.3 * consistency + 0.2 * focus + 0.1 * wellness;

  SELECT LEAST(10, COALESCE(COUNT(*), 0)::numeric) INTO habit_bonus
  FROM public.habit_completions
  WHERE user_id = target
    AND completion_date >= CURRENT_DATE - INTERVAL '6 days';

  RETURN ROUND(GREATEST(0, LEAST(100, base - distraction * 0.15 + habit_bonus)));
END $function$;
