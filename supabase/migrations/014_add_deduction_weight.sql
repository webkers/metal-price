-- =============================================
-- Deduction Weight Migration
-- =============================================
-- 작성일: 2025-01-28
-- 설명: 감량(deduction_kg) 컬럼 추가
--       입/출고 시 총 중량에서 감량을 제외한 실중량 기준으로 총 금액 계산
-- =============================================

-- 1. 의존 뷰 삭제 (total_price 컬럼에 의존하므로 먼저 삭제)
DROP VIEW IF EXISTS public.incoming_items_analytics;
DROP VIEW IF EXISTS public.incoming_items_monthly_stats;
DROP VIEW IF EXISTS public.incoming_items_by_name;
DROP VIEW IF EXISTS public.transaction_net_summary;

-- 2. deduction_kg 컬럼 추가 (기본값 0, 0 이상만 허용)
ALTER TABLE public.incoming_items
ADD COLUMN IF NOT EXISTS deduction_kg NUMERIC(10,2) DEFAULT 0 NOT NULL
CHECK (deduction_kg >= 0);

-- 3. 기존 total_price 컬럼 삭제
ALTER TABLE public.incoming_items DROP COLUMN IF EXISTS total_price;

-- 4. 감량 반영된 total_price 컬럼 추가 (generated stored column)
-- 계산식: (weight_kg - deduction_kg) * unit_price
ALTER TABLE public.incoming_items
ADD COLUMN total_price NUMERIC(15,2)
GENERATED ALWAYS AS ((weight_kg - deduction_kg) * unit_price) STORED;

-- 5. 코멘트 추가 (문서화)
COMMENT ON COLUMN public.incoming_items.deduction_kg IS '감량 (kg) - 불순물, 물기, 포장재 무게 등 제외할 중량';
COMMENT ON COLUMN public.incoming_items.total_price IS '총 금액 = (총중량 - 감량) × 단가';

-- 6. 통계 뷰 재생성 (감량 반영)
CREATE VIEW public.incoming_items_analytics AS
SELECT
    incoming_date,
    transaction_type,
    COUNT(*) as items_count,
    SUM(weight_kg) as total_weight_kg,
    SUM(deduction_kg) as total_deduction_kg,
    SUM(weight_kg - deduction_kg) as net_weight_kg,
    SUM(total_price) as total_value,
    AVG(unit_price) as avg_unit_price,
    MIN(unit_price) as min_unit_price,
    MAX(unit_price) as max_unit_price
FROM public.incoming_items
GROUP BY incoming_date, transaction_type
ORDER BY incoming_date DESC, transaction_type;

-- 7. 월별 통계 뷰 재생성 (감량 반영)
CREATE VIEW public.incoming_items_monthly_stats AS
SELECT
    DATE_TRUNC('month', incoming_date) as month,
    transaction_type,
    COUNT(*) as items_count,
    SUM(weight_kg) as total_weight_kg,
    SUM(deduction_kg) as total_deduction_kg,
    SUM(weight_kg - deduction_kg) as net_weight_kg,
    SUM(total_price) as total_value,
    AVG(unit_price) as avg_unit_price
FROM public.incoming_items
GROUP BY DATE_TRUNC('month', incoming_date), transaction_type
ORDER BY month DESC, transaction_type;

-- 8. 상품명별 통계 뷰 재생성 (감량 반영)
CREATE VIEW public.incoming_items_by_name AS
SELECT
    item_name,
    transaction_type,
    COUNT(*) as transaction_count,
    SUM(weight_kg) as total_weight_kg,
    SUM(deduction_kg) as total_deduction_kg,
    SUM(weight_kg - deduction_kg) as net_weight_kg,
    SUM(total_price) as total_value,
    AVG(unit_price) as avg_unit_price,
    MIN(incoming_date) as first_date,
    MAX(incoming_date) as last_date
FROM public.incoming_items
GROUP BY item_name, transaction_type
ORDER BY total_value DESC;

-- 9. 순수익 계산 뷰 재생성 (실중량 기준)
CREATE VIEW public.transaction_net_summary AS
SELECT
    COALESCE(incoming.total_weight, 0) as incoming_weight,
    COALESCE(incoming.total_deduction, 0) as incoming_deduction,
    COALESCE(incoming.net_weight, 0) as incoming_net_weight,
    COALESCE(incoming.total_value, 0) as incoming_value,
    COALESCE(incoming.count, 0) as incoming_count,
    COALESCE(outgoing.total_weight, 0) as outgoing_weight,
    COALESCE(outgoing.total_deduction, 0) as outgoing_deduction,
    COALESCE(outgoing.net_weight, 0) as outgoing_net_weight,
    COALESCE(outgoing.total_value, 0) as outgoing_value,
    COALESCE(outgoing.count, 0) as outgoing_count,
    COALESCE(incoming.net_weight, 0) - COALESCE(outgoing.net_weight, 0) as net_weight,
    COALESCE(outgoing.total_value, 0) - COALESCE(incoming.total_value, 0) as net_profit
FROM
    (SELECT
        SUM(weight_kg) as total_weight,
        SUM(deduction_kg) as total_deduction,
        SUM(weight_kg - deduction_kg) as net_weight,
        SUM(total_price) as total_value,
        COUNT(*) as count
     FROM public.incoming_items WHERE transaction_type = 'incoming') as incoming,
    (SELECT
        SUM(weight_kg) as total_weight,
        SUM(deduction_kg) as total_deduction,
        SUM(weight_kg - deduction_kg) as net_weight,
        SUM(total_price) as total_value,
        COUNT(*) as count
     FROM public.incoming_items WHERE transaction_type = 'outgoing') as outgoing;

-- 10. 완료 메시지
SELECT
    '감량(deduction_kg) 컬럼이 성공적으로 추가되었습니다!' as message,
    '총 금액은 이제 (총중량 - 감량) × 단가로 계산됩니다.' as status;
