-- =============================================
-- Fix unit_price CHECK constraint for pending status
-- =============================================
-- 작성일: 2026-01-30
-- 설명: unit_price가 NULL을 허용하도록 CHECK 제약 조건 수정
-- =============================================

-- 1. 기존 unit_price CHECK 제약조건 삭제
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
        RAISE NOTICE 'Dropped constraint: %', constraint_name;
    ELSE
        RAISE NOTICE 'No unit_price constraint found';
    END IF;
END $$;

-- 2. NOT NULL 제거 (이미 제거되었을 수 있음)
ALTER TABLE public.incoming_items
ALTER COLUMN unit_price DROP NOT NULL;

-- 3. 새로운 CHECK 제약조건 추가 (NULL 허용)
ALTER TABLE public.incoming_items
ADD CONSTRAINT incoming_items_unit_price_check
CHECK (unit_price IS NULL OR unit_price >= 0);

-- 4. weight_kg CHECK 제약조건도 확인 및 수정 (이미 적용되었을 수 있음)
DO $$
DECLARE
    constraint_name TEXT;
    constraint_def TEXT;
BEGIN
    -- weight_kg 관련 CHECK 제약조건 찾기
    SELECT conname, pg_get_constraintdef(oid) INTO constraint_name, constraint_def
    FROM pg_constraint
    WHERE conrelid = 'public.incoming_items'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%weight_kg%'
    LIMIT 1;

    -- NULL을 허용하지 않는 기존 제약조건이면 교체
    IF constraint_name IS NOT NULL AND constraint_def NOT LIKE '%IS NULL%' THEN
        EXECUTE format('ALTER TABLE public.incoming_items DROP CONSTRAINT %I', constraint_name);
        RAISE NOTICE 'Dropped old weight_kg constraint: %', constraint_name;

        -- 새 제약조건 추가
        ALTER TABLE public.incoming_items
        ADD CONSTRAINT incoming_items_weight_kg_check
        CHECK (weight_kg IS NULL OR weight_kg > 0);
        RAISE NOTICE 'Added new weight_kg constraint allowing NULL';
    ELSE
        RAISE NOTICE 'weight_kg constraint already correct or not found: %', constraint_def;
    END IF;
END $$;

-- 5. NOT NULL 제거 for weight_kg (이미 제거되었을 수 있음)
ALTER TABLE public.incoming_items
ALTER COLUMN weight_kg DROP NOT NULL;

-- 6. item_name NOT NULL 제거 (이미 제거되었을 수 있음)
ALTER TABLE public.incoming_items
ALTER COLUMN item_name DROP NOT NULL;

-- 7. 확인
SELECT
    column_name,
    is_nullable,
    data_type
FROM information_schema.columns
WHERE table_name = 'incoming_items'
AND column_name IN ('weight_kg', 'unit_price', 'item_name', 'status');
