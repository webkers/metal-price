-- =============================================
-- Add vehicle_number column to incoming_items
-- =============================================
-- 작성일: 2026-01-30
-- 설명: 입출고 항목에 차량번호(vehicle_number) 컬럼 추가
--       계량 확인서 출력 시 사용
-- =============================================

-- 1. vehicle_number 컬럼 추가
ALTER TABLE public.incoming_items
ADD COLUMN IF NOT EXISTS vehicle_number TEXT;

-- 2. 컬럼 코멘트 추가
COMMENT ON COLUMN public.incoming_items.vehicle_number IS '차량번호 (계량 확인서 출력용)';

-- 3. 확인
SELECT
    column_name,
    data_type,
    is_nullable
FROM information_schema.columns
WHERE table_name = 'incoming_items'
AND column_name = 'vehicle_number';
