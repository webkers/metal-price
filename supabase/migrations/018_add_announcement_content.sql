-- 공고문 내용 저장 컬럼 추가
ALTER TABLE public.elevator_bids
ADD COLUMN IF NOT EXISTS announcement_content TEXT;

COMMENT ON COLUMN public.elevator_bids.announcement_content
IS '공고문 파일(PDF, HWP, DOCX)에서 추출한 텍스트 내용';
