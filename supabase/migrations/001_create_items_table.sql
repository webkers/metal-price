-- 고철 상품 테이블 생성
-- 이 파일을 Supabase Dashboard의 SQL Editor에서 실행하세요

-- 고철 상품 테이블 생성
CREATE TABLE IF NOT EXISTS items (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    item_name TEXT NOT NULL CHECK (char_length(item_name) >= 1 AND char_length(item_name) <= 100),
    description TEXT,
    image_url TEXT,
    composition JSONB NOT NULL DEFAULT '{}',
    estimated_value_per_kg NUMERIC(10,2) DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id)
);

-- 인덱스 생성
CREATE INDEX IF NOT EXISTS idx_items_item_name ON items (item_name);
CREATE INDEX IF NOT EXISTS idx_items_is_active ON items (is_active);
CREATE INDEX IF NOT EXISTS idx_items_created_at ON items (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_items_composition ON items USING GIN (composition);

-- 부분 유니크 제약조건 (활성 상품 중 중복 이름 방지)
CREATE UNIQUE INDEX IF NOT EXISTS unique_active_item_name ON items (item_name) WHERE is_active = true;

-- RLS 정책 설정
ALTER TABLE items ENABLE ROW LEVEL SECURITY;

-- 기존 정책이 있다면 삭제
DROP POLICY IF EXISTS "Everyone can view active items" ON items;
DROP POLICY IF EXISTS "Admins can manage items" ON items;

-- 모든 사용자가 활성 상품을 조회 가능
CREATE POLICY "Everyone can view active items" ON items
    FOR SELECT
    USING (is_active = true);

-- 관리자만 상품 CUD 가능
CREATE POLICY "Admins can manage items" ON items
    FOR ALL
    USING (
        EXISTS (
            SELECT 1 FROM profiles
            WHERE profiles.id = auth.uid()
            AND profiles.role = 'admin'
        )
    );

-- updated_at 자동 업데이트 함수 및 트리거
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- 기존 트리거가 있다면 삭제 후 재생성
DROP TRIGGER IF EXISTS update_items_updated_at ON items;
CREATE TRIGGER update_items_updated_at
    BEFORE UPDATE ON items
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- 견적 계산 함수 생성
CREATE OR REPLACE FUNCTION calculate_item_value(
    item_composition JSONB,
    metal_prices JSONB DEFAULT NULL
)
RETURNS NUMERIC AS $$
DECLARE
    total_value NUMERIC := 0;
    metal_key TEXT;
    metal_ratio NUMERIC;
    metal_price NUMERIC;
BEGIN
    -- metal_prices가 null이면 현재 활성 가격 조회
    IF metal_prices IS NULL THEN
        SELECT jsonb_object_agg(metal_name, price_per_kg)
        INTO metal_prices
        FROM prices
        WHERE is_active = true;
    END IF;

    -- 각 금속별로 가치 계산
    FOR metal_key, metal_ratio IN SELECT * FROM jsonb_each_text(item_composition)
    LOOP
        -- 해당 금속의 현재 가격 조회
        metal_price := (metal_prices ->> metal_key)::NUMERIC;

        IF metal_price IS NOT NULL AND metal_ratio::NUMERIC > 0 THEN
            total_value := total_value + (metal_ratio::NUMERIC * metal_price);
        END IF;
    END LOOP;

    RETURN COALESCE(total_value, 0);
END;
$$ LANGUAGE plpgsql;

-- 견적 업데이트 함수 생성
CREATE OR REPLACE FUNCTION update_item_estimated_value()
RETURNS TRIGGER AS $$
BEGIN
    -- composition이 변경되었을 때 estimated_value_per_kg 자동 계산
    NEW.estimated_value_per_kg := calculate_item_value(NEW.composition);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 상품 삽입/업데이트시 견적 자동 계산 트리거
DROP TRIGGER IF EXISTS update_item_value_trigger ON items;
CREATE TRIGGER update_item_value_trigger
    BEFORE INSERT OR UPDATE OF composition ON items
    FOR EACH ROW
    EXECUTE FUNCTION update_item_estimated_value();

-- 가격 변경시 모든 상품의 견적 재계산 함수
CREATE OR REPLACE FUNCTION recalculate_all_item_values()
RETURNS VOID AS $$
BEGIN
    UPDATE items
    SET estimated_value_per_kg = calculate_item_value(composition)
    WHERE is_active = true;
END;
$$ LANGUAGE plpgsql;

-- 금속 가격 변경시 모든 상품 견적 재계산 트리거
CREATE OR REPLACE FUNCTION trigger_recalculate_items()
RETURNS TRIGGER AS $$
BEGIN
    PERFORM recalculate_all_item_values();
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- prices 테이블 변경시 items 재계산 트리거 (기존에 있다면 삭제 후 재생성)
DROP TRIGGER IF EXISTS prices_change_recalculate_items ON prices;
CREATE TRIGGER prices_change_recalculate_items
    AFTER INSERT OR UPDATE OR DELETE ON prices
    FOR EACH STATEMENT
    EXECUTE FUNCTION trigger_recalculate_items();

-- 샘플 데이터 삽입 (테스트용)
-- 중복 데이터가 있을 수 있으므로 조건부로 삽입
DO $$
DECLARE
    admin_user_id UUID;
BEGIN
    -- 관리자 사용자 ID 조회
    SELECT id INTO admin_user_id FROM profiles WHERE role = 'admin' LIMIT 1;

    -- 각 샘플 데이터를 개별적으로 삽입 (중복 검사)
    IF NOT EXISTS (SELECT 1 FROM items WHERE item_name = '폐전선 (소형)' AND is_active = true) THEN
        INSERT INTO items (item_name, description, composition, created_by, updated_by) VALUES
        ('폐전선 (소형)', '가정용 전선, 구리 함량이 높은 고품질 고철', '{"구리": 0.7, "피복": 0.3}', admin_user_id, admin_user_id);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM items WHERE item_name = '폐PCB' AND is_active = true) THEN
        INSERT INTO items (item_name, description, composition, created_by, updated_by) VALUES
        ('폐PCB', 'PC 메인보드, 귀금속 함량이 있는 전자폐기물', '{"구리": 0.2, "금": 0.001, "은": 0.005, "기타": 0.794}', admin_user_id, admin_user_id);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM items WHERE item_name = '알루미늄 캔' AND is_active = true) THEN
        INSERT INTO items (item_name, description, composition, created_by, updated_by) VALUES
        ('알루미늄 캔', '음료수 캔, 고순도 알루미늄', '{"알루미늄": 0.95, "도료": 0.05}', admin_user_id, admin_user_id);
    END IF;

    IF NOT EXISTS (SELECT 1 FROM items WHERE item_name = '철 파이프' AND is_active = true) THEN
        INSERT INTO items (item_name, description, composition, created_by, updated_by) VALUES
        ('철 파이프', '건설용 철 파이프, 일반 철강', '{"철": 0.98, "녹": 0.02}', admin_user_id, admin_user_id);
    END IF;
END $$;

-- 결과 확인
SELECT
    item_name,
    composition,
    estimated_value_per_kg,
    created_at
FROM items
ORDER BY created_at;