-- contracts 테이블에 추가 필드 생성
-- 사업장 주소, 대표자명, 전화번호

-- 사업장 주소
ALTER TABLE public.contracts
ADD COLUMN IF NOT EXISTS address TEXT;
COMMENT ON COLUMN public.contracts.address IS '사업장 주소';

-- 대표자명
ALTER TABLE public.contracts
ADD COLUMN IF NOT EXISTS representative_name TEXT;
COMMENT ON COLUMN public.contracts.representative_name IS '대표자명';

-- 전화번호
ALTER TABLE public.contracts
ADD COLUMN IF NOT EXISTS phone TEXT;
COMMENT ON COLUMN public.contracts.phone IS '전화번호';
