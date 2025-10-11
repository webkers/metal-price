-- =============================================
-- Incoming Items Management System Schema
-- =============================================
-- 작성일: 2025-10-11
-- 설명: 고철 입고 관리를 위한 데이터베이스 스키마
-- =============================================

-- 1. 입고 관리 테이블 생성
CREATE TABLE IF NOT EXISTS public.incoming_items (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    incoming_date DATE NOT NULL DEFAULT CURRENT_DATE,
    item_name TEXT NOT NULL CHECK (char_length(item_name) >= 1 AND char_length(item_name) <= 200),
    weight_kg NUMERIC(10,2) NOT NULL CHECK (weight_kg > 0),
    unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
    total_price NUMERIC(15,2) GENERATED ALWAYS AS (weight_kg * unit_price) STORED,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id)
);

-- 2. 인덱스 생성 (성능 최적화)
CREATE INDEX IF NOT EXISTS idx_incoming_items_incoming_date ON public.incoming_items(incoming_date DESC);
CREATE INDEX IF NOT EXISTS idx_incoming_items_item_name ON public.incoming_items(item_name);
CREATE INDEX IF NOT EXISTS idx_incoming_items_created_at ON public.incoming_items(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_incoming_items_created_by ON public.incoming_items(created_by);

-- 3. RLS (Row Level Security) 활성화
ALTER TABLE public.incoming_items ENABLE ROW LEVEL SECURITY;

-- 4. RLS 정책 설정
-- 4.1 관리자만 입고 기록을 조회할 수 있음
CREATE POLICY "Only admins can view incoming items"
    ON public.incoming_items
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- 4.2 관리자만 입고 기록을 생성/수정/삭제할 수 있음
CREATE POLICY "Only admins can manage incoming items"
    ON public.incoming_items
    FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- 5. 자동 업데이트 트리거 함수 생성
CREATE OR REPLACE FUNCTION public.handle_incoming_items_update()
RETURNS TRIGGER AS $$
DECLARE
    current_user_id UUID;
BEGIN
    -- 현재 사용자 ID 가져오기
    current_user_id := auth.uid();

    -- updated_at 자동 설정
    NEW.updated_at = NOW();
    NEW.updated_by = current_user_id;

    -- 새로 생성되는 경우
    IF TG_OP = 'INSERT' THEN
        NEW.created_by = current_user_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. 트리거 생성
DROP TRIGGER IF EXISTS incoming_items_update_trigger ON public.incoming_items;

CREATE TRIGGER incoming_items_update_trigger
    BEFORE INSERT OR UPDATE ON public.incoming_items
    FOR EACH ROW EXECUTE FUNCTION public.handle_incoming_items_update();

-- 7. 통계 및 분석을 위한 뷰 생성
CREATE OR REPLACE VIEW public.incoming_items_analytics AS
SELECT
    incoming_date,
    COUNT(*) as items_count,
    SUM(weight_kg) as total_weight_kg,
    SUM(total_price) as total_value,
    AVG(unit_price) as avg_unit_price,
    MIN(unit_price) as min_unit_price,
    MAX(unit_price) as max_unit_price
FROM public.incoming_items
GROUP BY incoming_date
ORDER BY incoming_date DESC;

-- 8. 월별 통계 뷰 생성
CREATE OR REPLACE VIEW public.incoming_items_monthly_stats AS
SELECT
    DATE_TRUNC('month', incoming_date) as month,
    COUNT(*) as items_count,
    SUM(weight_kg) as total_weight_kg,
    SUM(total_price) as total_value,
    AVG(unit_price) as avg_unit_price
FROM public.incoming_items
GROUP BY DATE_TRUNC('month', incoming_date)
ORDER BY month DESC;

-- 9. 상품명별 통계 뷰 생성
CREATE OR REPLACE VIEW public.incoming_items_by_name AS
SELECT
    item_name,
    COUNT(*) as incoming_count,
    SUM(weight_kg) as total_weight_kg,
    SUM(total_price) as total_value,
    AVG(unit_price) as avg_unit_price,
    MIN(incoming_date) as first_incoming_date,
    MAX(incoming_date) as last_incoming_date
FROM public.incoming_items
GROUP BY item_name
ORDER BY total_value DESC;

-- 10. 완료 메시지
SELECT
    'Incoming Items Management System이 성공적으로 생성되었습니다!' as message,
    'incoming_items 테이블이 생성되었습니다.' as status;
