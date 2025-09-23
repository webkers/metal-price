-- 기본중량 필드를 items 테이블에 추가하는 SQL
-- 이 SQL은 Supabase Dashboard의 SQL Editor에서 실행하세요

-- items 테이블에 default_weight 컬럼 추가
ALTER TABLE public.items
ADD COLUMN default_weight NUMERIC(10,3) DEFAULT 1.000 CHECK (default_weight > 0);

-- 컬럼에 코멘트 추가
COMMENT ON COLUMN public.items.default_weight IS '기본 중량 (kg) - 견적 계산시 기본으로 사용되는 무게';

-- 기존 데이터에 대해 기본값 1.0kg 설정 (필요시)
UPDATE public.items
SET default_weight = 1.000
WHERE default_weight IS NULL;

-- 변경사항 확인을 위한 쿼리
SELECT
    column_name,
    data_type,
    is_nullable,
    column_default,
    check_constraints.check_clause
FROM information_schema.columns
LEFT JOIN information_schema.check_constraints
    ON check_constraints.constraint_name LIKE '%' || column_name || '%'
WHERE table_name = 'items'
    AND table_schema = 'public'
    AND column_name = 'default_weight';