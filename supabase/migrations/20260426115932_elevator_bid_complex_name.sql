ALTER TABLE public.elevator_bids
ADD COLUMN IF NOT EXISTS complex_name TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'elevator_bids_complex_name_length'
      AND conrelid = 'public.elevator_bids'::regclass
  ) THEN
    ALTER TABLE public.elevator_bids
    ADD CONSTRAINT elevator_bids_complex_name_length
    CHECK (complex_name IS NULL OR char_length(complex_name) <= 200);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_elevator_bids_complex_name
ON public.elevator_bids(complex_name);

COMMENT ON COLUMN public.elevator_bids.complex_name
IS '엘리베이터 매각 대상 단지명 또는 건물/아파트 단지명';

UPDATE public.elevator_bids
SET complex_name = NULLIF(BTRIM(announcement_title), '')
WHERE (complex_name IS NULL OR BTRIM(complex_name) = '')
  AND NULLIF(BTRIM(announcement_title), '') IS NOT NULL;
