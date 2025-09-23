-- items 테이블에 마진율(margin_rate) 컬럼 추가
-- 마진율은 소수점으로 저장 (예: 10% = 0.10, 15.5% = 0.155)

ALTER TABLE public.items
ADD COLUMN margin_rate DECIMAL(5,4) DEFAULT 0.0000 NOT NULL;

-- 컬럼에 대한 설명 추가
COMMENT ON COLUMN public.items.margin_rate IS '마진율 (0.0000 ~ 1.0000, 예: 10% = 0.1000)';

-- 마진율 범위 제약 조건 추가 (0% ~ 100%)
ALTER TABLE public.items
ADD CONSTRAINT check_margin_rate_range
CHECK (margin_rate >= 0.0000 AND margin_rate <= 1.0000);

-- 기존 데이터에 기본 마진율 10% 적용 (선택사항)
-- UPDATE public.items SET margin_rate = 0.1000 WHERE margin_rate = 0.0000;

-- 마진율 컬럼에 인덱스 추가 (성능 최적화)
CREATE INDEX IF NOT EXISTS idx_items_margin_rate ON public.items(margin_rate);

-- 마진율을 포함한 총 견적 가격 계산을 위한 함수 생성
CREATE OR REPLACE FUNCTION calculate_final_price_with_margin(
    base_price DECIMAL,
    margin_rate DECIMAL
) RETURNS DECIMAL AS $$
BEGIN
    -- 기본 가격에 마진율을 적용하여 최종 가격 계산
    -- 공식: 최종가격 = 기본가격 × (1 + 마진율)
    RETURN base_price * (1 + margin_rate);
END;
$$ LANGUAGE plpgsql;

-- 함수에 대한 설명 추가
COMMENT ON FUNCTION calculate_final_price_with_margin(DECIMAL, DECIMAL) IS '기본 가격에 마진율을 적용하여 최종 가격을 계산하는 함수';

-- 마진율이 업데이트될 때 updated_at 컬럼도 함께 업데이트하는 트리거 함수 생성
CREATE OR REPLACE FUNCTION update_item_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 트리거 생성 (items 테이블 업데이트 시 자동으로 updated_at 갱신)
DROP TRIGGER IF EXISTS trigger_update_items_timestamp ON public.items;
CREATE TRIGGER trigger_update_items_timestamp
    BEFORE UPDATE ON public.items
    FOR EACH ROW
    EXECUTE FUNCTION update_item_timestamp();

-- 완료 확인용 쿼리 (실행 후 결과 확인)
SELECT
    column_name,
    data_type,
    is_nullable,
    column_default
FROM information_schema.columns
WHERE table_name = 'items' AND table_schema = 'public'
ORDER BY ordinal_position;