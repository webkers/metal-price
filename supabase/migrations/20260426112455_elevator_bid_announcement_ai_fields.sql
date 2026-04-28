-- AI 공고문 분석 결과 및 정형 HTML 저장 필드
ALTER TABLE public.elevator_bids
ADD COLUMN IF NOT EXISTS announcement_content_html TEXT,
ADD COLUMN IF NOT EXISTS announcement_extract_json JSONB DEFAULT '{}'::JSONB,
ADD COLUMN IF NOT EXISTS announcement_source_file_name TEXT,
ADD COLUMN IF NOT EXISTS announcement_source_file_type TEXT,
ADD COLUMN IF NOT EXISTS announcement_ai_model TEXT,
ADD COLUMN IF NOT EXISTS announcement_ai_extracted_at TIMESTAMPTZ;

COMMENT ON COLUMN public.elevator_bids.announcement_content_html
IS '공고문 AI 분석 결과를 표시하기 위한 서버 생성 HTML';

COMMENT ON COLUMN public.elevator_bids.announcement_extract_json
IS '공고문 AI 구조화 추출 결과 JSON';

COMMENT ON COLUMN public.elevator_bids.announcement_source_file_name
IS '공고문 원본 파일명';

COMMENT ON COLUMN public.elevator_bids.announcement_source_file_type
IS '공고문 원본 파일 확장자(pdf, hwp, doc, docx)';

COMMENT ON COLUMN public.elevator_bids.announcement_ai_model
IS '공고문 구조화 분석에 사용한 AI 모델';

COMMENT ON COLUMN public.elevator_bids.announcement_ai_extracted_at
IS '공고문 AI 분석 실행 시각';
