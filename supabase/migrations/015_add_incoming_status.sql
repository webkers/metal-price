-- =============================================
-- Incoming Items Status Management
-- =============================================
-- 작성일: 2026-01-30
-- 설명: 입출고 항목에 상태(status) 컬럼 추가
--       pending: 대기중 (필수 정보 미완료)
--       completed: 완료 (필수 정보 완료)
-- =============================================

-- 1. status 컬럼 추가
ALTER TABLE public.incoming_items 
ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending' 
CHECK (status IN ('pending', 'completed'));

-- 2. 기존 데이터는 필수 정보가 모두 있으므로 completed로 업데이트
UPDATE public.incoming_items 
SET status = 'completed' 
WHERE item_name IS NOT NULL 
  AND item_name != ''
  AND weight_kg IS NOT NULL 
  AND weight_kg > 0
  AND unit_price IS NOT NULL;

-- 3. item_name NOT NULL 제약조건 제거
ALTER TABLE public.incoming_items 
ALTER COLUMN item_name DROP NOT NULL;

-- 4. weight_kg NOT NULL 제거 및 CHECK 조건 수정
-- 기존 CHECK 제약조건 삭제 (이름을 알 수 없으므로 테이블 전체에서 찾기)
DO $$ 
DECLARE
    constraint_name TEXT;
BEGIN
    -- weight_kg 관련 CHECK 제약조건 찾기
    SELECT conname INTO constraint_name
    FROM pg_constraint 
    WHERE conrelid = 'public.incoming_items'::regclass 
    AND contype = 'c' 
    AND pg_get_constraintdef(oid) LIKE '%weight_kg%'
    LIMIT 1;
    
    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.incoming_items DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

ALTER TABLE public.incoming_items 
ALTER COLUMN weight_kg DROP NOT NULL;

-- weight_kg가 NULL이거나 0보다 큰 값만 허용
ALTER TABLE public.incoming_items 
ADD CONSTRAINT incoming_items_weight_kg_check 
CHECK (weight_kg IS NULL OR weight_kg > 0);

-- 5. unit_price NOT NULL 제거 및 CHECK 조건 수정
-- 기존 CHECK 제약조건 삭제
DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    -- unit_price 관련 CHECK 제약조건 찾기
    SELECT conname INTO constraint_name
    FROM pg_constraint
    WHERE conrelid = 'public.incoming_items'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%unit_price%'
    LIMIT 1;

    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.incoming_items DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

ALTER TABLE public.incoming_items
ALTER COLUMN unit_price DROP NOT NULL;

-- unit_price가 NULL이거나 0 이상인 값만 허용
ALTER TABLE public.incoming_items
ADD CONSTRAINT incoming_items_unit_price_check
CHECK (unit_price IS NULL OR unit_price >= 0);

-- 6. 상태 필터링을 위한 인덱스 추가
CREATE INDEX IF NOT EXISTS idx_incoming_items_status ON public.incoming_items(status);

-- 7. 완료 메시지
SELECT 
    '입출고 상태 관리 기능이 추가되었습니다!' as message,
    'status 컬럼이 추가되고, 필수 컬럼 제약조건이 수정되었습니다.' as status;
