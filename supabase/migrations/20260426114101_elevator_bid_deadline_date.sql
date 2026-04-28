ALTER TABLE public.elevator_bids
ADD COLUMN IF NOT EXISTS bid_deadline_date DATE;

UPDATE public.elevator_bids
SET bid_deadline_date = announcement_date
WHERE bid_deadline_date IS NULL;

ALTER TABLE public.elevator_bids
ALTER COLUMN bid_deadline_date SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_elevator_bids_bid_deadline_date
ON public.elevator_bids(bid_deadline_date DESC);

COMMENT ON COLUMN public.elevator_bids.bid_deadline_date
IS '입찰 마감일. 기존 데이터는 공고일로 초기 보정';
