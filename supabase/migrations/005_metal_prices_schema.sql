-- =============================================
-- Metal Price Management System Schema
-- =============================================
-- 작성일: 2025-09-15
-- 설명: 금속 단가 관리를 위한 완전한 데이터베이스 스키마
-- =============================================

-- 1. 금속 단가 테이블 생성
CREATE TABLE IF NOT EXISTS public.prices (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    metal_name TEXT NOT NULL UNIQUE,
    price_per_kg DECIMAL(10,2) NOT NULL CHECK (price_per_kg > 0),
    previous_price DECIMAL(10,2),
    change_percentage DECIMAL(5,2) DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id),

    -- 제약 조건
    CONSTRAINT valid_metal_name CHECK (char_length(metal_name) >= 1 AND char_length(metal_name) <= 50),
    CONSTRAINT valid_change_percentage CHECK (change_percentage >= -100 AND change_percentage <= 100)
);

-- 2. 가격 히스토리 테이블 생성 (추세 분석용)
CREATE TABLE IF NOT EXISTS public.price_history (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    price_id UUID NOT NULL REFERENCES public.prices(id) ON DELETE CASCADE,
    metal_name TEXT NOT NULL, -- 비정규화로 성능 향상
    price_per_kg DECIMAL(10,2) NOT NULL,
    previous_price DECIMAL(10,2),
    change_percentage DECIMAL(5,2),
    recorded_at TIMESTAMPTZ DEFAULT NOW(),
    recorded_by UUID REFERENCES auth.users(id)
);

-- 3. 인덱스 생성 (성능 최적화)
-- prices 테이블 인덱스
CREATE INDEX IF NOT EXISTS idx_prices_metal_name ON public.prices(metal_name);
CREATE INDEX IF NOT EXISTS idx_prices_updated_at ON public.prices(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_prices_active ON public.prices(is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_prices_price_per_kg ON public.prices(price_per_kg DESC);

-- price_history 테이블 인덱스
CREATE INDEX IF NOT EXISTS idx_price_history_price_id_recorded_at ON public.price_history(price_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_price_history_metal_name_recorded_at ON public.price_history(metal_name, recorded_at DESC);

-- 4. RLS (Row Level Security) 활성화
ALTER TABLE public.prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_history ENABLE ROW LEVEL SECURITY;

-- 5. RLS 정책 - prices 테이블
-- 5.1 모든 사용자가 가격을 조회할 수 있음
CREATE POLICY "Everyone can view prices"
    ON public.prices
    FOR SELECT
    USING (is_active = true);

-- 5.2 관리자만 가격을 생성/수정/삭제할 수 있음
CREATE POLICY "Only admins can manage prices"
    ON public.prices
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

-- 6. RLS 정책 - price_history 테이블
-- 6.1 모든 사용자가 가격 히스토리를 조회할 수 있음
CREATE POLICY "Everyone can view price history"
    ON public.price_history
    FOR SELECT
    USING (true);

-- 6.2 관리자만 가격 히스토리를 생성할 수 있음 (시스템에서 자동 생성)
CREATE POLICY "Only admins can insert price history"
    ON public.price_history
    FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- 7. 자동 업데이트 트리거 함수 생성 (BEFORE 트리거)
CREATE OR REPLACE FUNCTION public.handle_price_before_update()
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
        NEW.previous_price = NULL;
        NEW.change_percentage = 0;
        RETURN NEW;
    END IF;

    -- 업데이트되는 경우
    IF TG_OP = 'UPDATE' AND OLD.price_per_kg != NEW.price_per_kg THEN
        -- 이전 가격과 변동률 계산
        NEW.previous_price = OLD.price_per_kg;

        -- 변동률 계산 (0으로 나누기 방지)
        IF OLD.price_per_kg > 0 THEN
            NEW.change_percentage = ROUND(
                ((NEW.price_per_kg - OLD.price_per_kg) / OLD.price_per_kg * 100)::numeric, 2
            );
        ELSE
            NEW.change_percentage = 0;
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 8. AFTER 트리거 함수 생성 (히스토리 기록용)
CREATE OR REPLACE FUNCTION public.handle_price_after_update()
RETURNS TRIGGER AS $$
DECLARE
    current_user_id UUID;
BEGIN
    -- 현재 사용자 ID 가져오기
    current_user_id := auth.uid();

    -- 새로 생성되는 경우 히스토리 기록
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.price_history (
            price_id, metal_name, price_per_kg, previous_price,
            change_percentage, recorded_by
        ) VALUES (
            NEW.id, NEW.metal_name, NEW.price_per_kg, NULL,
            0, current_user_id
        );
        RETURN NEW;
    END IF;

    -- 업데이트되는 경우 히스토리 기록
    IF TG_OP = 'UPDATE' AND OLD.price_per_kg != NEW.price_per_kg THEN
        INSERT INTO public.price_history (
            price_id, metal_name, price_per_kg, previous_price,
            change_percentage, recorded_by
        ) VALUES (
            NEW.id, NEW.metal_name, NEW.price_per_kg, NEW.previous_price,
            NEW.change_percentage, current_user_id
        );
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 9. 트리거 생성
DROP TRIGGER IF EXISTS prices_before_trigger ON public.prices;
DROP TRIGGER IF EXISTS prices_after_trigger ON public.prices;

CREATE TRIGGER prices_before_trigger
    BEFORE INSERT OR UPDATE ON public.prices
    FOR EACH ROW EXECUTE FUNCTION public.handle_price_before_update();

CREATE TRIGGER prices_after_trigger
    AFTER INSERT OR UPDATE ON public.prices
    FOR EACH ROW EXECUTE FUNCTION public.handle_price_after_update();

-- 10. 초기 데이터 삽입 (샘플 데이터)
INSERT INTO public.prices (metal_name, price_per_kg) VALUES
    ('구리', 8500.00),
    ('철', 450.00),
    ('알루미늄', 2200.00),
    ('납', 2800.00),
    ('아연', 3100.00),
    ('니켈', 18500.00),
    ('주석', 27300.00),
    ('황동', 6800.00)
ON CONFLICT (metal_name) DO NOTHING;

-- 11. 유용한 뷰 생성 (관리자용 대시보드)
CREATE OR REPLACE VIEW public.price_analytics AS
SELECT
    p.id,
    p.metal_name,
    p.price_per_kg,
    p.previous_price,
    p.change_percentage,
    p.updated_at,
    p.updated_by,
    -- 최근 24시간 변동 횟수
    (
        SELECT COUNT(*)
        FROM public.price_history ph
        WHERE ph.price_id = p.id
        AND ph.recorded_at >= NOW() - INTERVAL '24 hours'
    ) as changes_24h,
    -- 최근 7일 평균 가격
    (
        SELECT AVG(ph.price_per_kg)
        FROM public.price_history ph
        WHERE ph.price_id = p.id
        AND ph.recorded_at >= NOW() - INTERVAL '7 days'
    ) as avg_price_7d,
    -- 최고가
    (
        SELECT MAX(ph.price_per_kg)
        FROM public.price_history ph
        WHERE ph.price_id = p.id
    ) as max_price_ever,
    -- 최저가
    (
        SELECT MIN(ph.price_per_kg)
        FROM public.price_history ph
        WHERE ph.price_id = p.id
    ) as min_price_ever
FROM public.prices p
WHERE p.is_active = true
ORDER BY p.updated_at DESC;

-- 12. 완료 메시지
SELECT
    'Metal Price Management System이 성공적으로 생성되었습니다!' as message,
    COUNT(*) as initial_metals_count
FROM public.prices;