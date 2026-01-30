-- =============================================
-- Vehicle Weights Migration
-- =============================================
-- 작성일: 2025-01-28
-- 설명: 입고/출고 거래 시 차량 무게 저장을 위한 컬럼 추가
-- =============================================

-- 1. vehicle_weight_in 컬럼 추가 (입고 차량 무게)
ALTER TABLE public.incoming_items
ADD COLUMN IF NOT EXISTS vehicle_weight_in NUMERIC(10,2) DEFAULT NULL;

-- 2. vehicle_weight_out 컬럼 추가 (출고 차량 무게)
ALTER TABLE public.incoming_items
ADD COLUMN IF NOT EXISTS vehicle_weight_out NUMERIC(10,2) DEFAULT NULL;

-- 3. 컬럼 코멘트 추가
COMMENT ON COLUMN public.incoming_items.vehicle_weight_in IS '입고 차량 무게 (kg)';
COMMENT ON COLUMN public.incoming_items.vehicle_weight_out IS '출고 차량 무게 (kg)';

-- 4. 데이터 무결성 체크 제약 (DO 블록으로 중복 방지)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_vehicle_weight_in_positive'
    ) THEN
        ALTER TABLE public.incoming_items
        ADD CONSTRAINT chk_vehicle_weight_in_positive
        CHECK (vehicle_weight_in IS NULL OR vehicle_weight_in > 0);
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_vehicle_weight_out_positive'
    ) THEN
        ALTER TABLE public.incoming_items
        ADD CONSTRAINT chk_vehicle_weight_out_positive
        CHECK (vehicle_weight_out IS NULL OR vehicle_weight_out > 0);
    END IF;
END $$;
