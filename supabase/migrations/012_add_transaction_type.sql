-- =============================================
-- Transaction Type Migration
-- =============================================
-- 작성일: 2025-01-28
-- 설명: 입고/출고 통합 관리를 위한 transaction_type 필드 추가
-- =============================================

-- 1. transaction_type 필드 추가 (기존 데이터는 'incoming'으로 설정)
ALTER TABLE public.incoming_items
ADD COLUMN IF NOT EXISTS transaction_type TEXT DEFAULT 'incoming'
CHECK (transaction_type IN ('incoming', 'outgoing'));

-- 2. NOT NULL 제약 추가 (기존 데이터가 DEFAULT로 채워진 후)
ALTER TABLE public.incoming_items
ALTER COLUMN transaction_type SET NOT NULL;

-- 3. 성능 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_incoming_items_transaction_type
ON public.incoming_items(transaction_type);

-- 4. 복합 인덱스 (날짜 + 거래유형)
CREATE INDEX IF NOT EXISTS idx_incoming_items_date_type
ON public.incoming_items(incoming_date DESC, transaction_type);

-- 5. 기존 뷰 삭제 (컬럼 구조 변경으로 인해 DROP 후 CREATE 필요)
DROP VIEW IF EXISTS public.incoming_items_analytics;
DROP VIEW IF EXISTS public.incoming_items_monthly_stats;
DROP VIEW IF EXISTS public.incoming_items_by_name;
DROP VIEW IF EXISTS public.transaction_net_summary;

-- 6. 통계 뷰 재생성 (transaction_type별 구분)
CREATE VIEW public.incoming_items_analytics AS
SELECT
    incoming_date,
    transaction_type,
    COUNT(*) as items_count,
    SUM(weight_kg) as total_weight_kg,
    SUM(total_price) as total_value,
    AVG(unit_price) as avg_unit_price,
    MIN(unit_price) as min_unit_price,
    MAX(unit_price) as max_unit_price
FROM public.incoming_items
GROUP BY incoming_date, transaction_type
ORDER BY incoming_date DESC, transaction_type;

-- 7. 월별 통계 뷰 재생성
CREATE VIEW public.incoming_items_monthly_stats AS
SELECT
    DATE_TRUNC('month', incoming_date) as month,
    transaction_type,
    COUNT(*) as items_count,
    SUM(weight_kg) as total_weight_kg,
    SUM(total_price) as total_value,
    AVG(unit_price) as avg_unit_price
FROM public.incoming_items
GROUP BY DATE_TRUNC('month', incoming_date), transaction_type
ORDER BY month DESC, transaction_type;

-- 8. 상품명별 통계 뷰 재생성
CREATE VIEW public.incoming_items_by_name AS
SELECT
    item_name,
    transaction_type,
    COUNT(*) as transaction_count,
    SUM(weight_kg) as total_weight_kg,
    SUM(total_price) as total_value,
    AVG(unit_price) as avg_unit_price,
    MIN(incoming_date) as first_date,
    MAX(incoming_date) as last_date
FROM public.incoming_items
GROUP BY item_name, transaction_type
ORDER BY total_value DESC;

-- 9. 순수익 계산 뷰 (입고 - 출고)
CREATE VIEW public.transaction_net_summary AS
SELECT
    COALESCE(incoming.total_weight, 0) as incoming_weight,
    COALESCE(incoming.total_value, 0) as incoming_value,
    COALESCE(incoming.count, 0) as incoming_count,
    COALESCE(outgoing.total_weight, 0) as outgoing_weight,
    COALESCE(outgoing.total_value, 0) as outgoing_value,
    COALESCE(outgoing.count, 0) as outgoing_count,
    COALESCE(incoming.total_weight, 0) - COALESCE(outgoing.total_weight, 0) as net_weight,
    COALESCE(outgoing.total_value, 0) - COALESCE(incoming.total_value, 0) as net_profit
FROM
    (SELECT SUM(weight_kg) as total_weight, SUM(total_price) as total_value, COUNT(*) as count
     FROM public.incoming_items WHERE transaction_type = 'incoming') as incoming,
    (SELECT SUM(weight_kg) as total_weight, SUM(total_price) as total_value, COUNT(*) as count
     FROM public.incoming_items WHERE transaction_type = 'outgoing') as outgoing;

-- 10. 완료 메시지
SELECT
    'Transaction Type 필드가 성공적으로 추가되었습니다!' as message,
    '기존 데이터는 모두 incoming으로 설정되었습니다.' as status;
