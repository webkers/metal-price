-- 공고문에 포함된 입찰서 양식 HTML 및 구조화 결과 저장 필드
ALTER TABLE public.elevator_bids
ADD COLUMN IF NOT EXISTS bid_form_html TEXT,
ADD COLUMN IF NOT EXISTS bid_form_extract_json JSONB DEFAULT '{}'::JSONB,
ADD COLUMN IF NOT EXISTS bid_form_ai_model TEXT,
ADD COLUMN IF NOT EXISTS bid_form_extracted_at TIMESTAMPTZ;

COMMENT ON COLUMN public.elevator_bids.bid_form_html
IS '공고문 마지막 별지 등에서 추출한 입찰서 양식 HTML';

COMMENT ON COLUMN public.elevator_bids.bid_form_extract_json
IS '입찰서 양식 생성/치환을 위한 구조화 JSON';

COMMENT ON COLUMN public.elevator_bids.bid_form_ai_model
IS '입찰서 양식 추출에 사용한 AI 모델 또는 로컬 추출기';

COMMENT ON COLUMN public.elevator_bids.bid_form_extracted_at
IS '입찰서 양식 추출 시각';
