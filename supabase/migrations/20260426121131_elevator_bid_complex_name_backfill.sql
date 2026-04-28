ALTER TABLE public.elevator_bids
ADD COLUMN IF NOT EXISTS complex_name TEXT;

UPDATE public.elevator_bids
SET complex_name = NULLIF(BTRIM(announcement_title), '')
WHERE (complex_name IS NULL OR BTRIM(complex_name) = '')
  AND NULLIF(BTRIM(announcement_title), '') IS NOT NULL;
