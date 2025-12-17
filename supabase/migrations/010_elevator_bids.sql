-- ============================================
-- 엘리베이터 매입 입찰 기록 관리 테이블
-- ============================================

-- 엘리베이터 입찰 메인 테이블
CREATE TABLE IF NOT EXISTS public.elevator_bids (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,

    -- 공고 기본 정보
    announcement_date DATE NOT NULL,
    announcement_title TEXT NOT NULL CHECK (char_length(announcement_title) >= 1 AND char_length(announcement_title) <= 500),

    -- 지역 정보 (3단계)
    region_sido TEXT NOT NULL,           -- 시도 (예: 서울특별시)
    region_sigungu TEXT NOT NULL,        -- 시군구 (예: 강남구)
    region_eupmyeondong TEXT,            -- 읍면동 (선택, 예: 역삼동)

    -- 구분 및 상태
    sale_type TEXT NOT NULL CHECK (sale_type IN ('partial', 'full')),  -- 부분매각/전체매각
    status TEXT NOT NULL DEFAULT 'ongoing' CHECK (status IN ('ongoing', 'completed')),  -- 진행중/완료

    -- 물건정보 (JSONB 배열)
    -- 구조: [{weight_type: 'passenger'|'kg', weight_value: number, floors: number, quantity: number}]
    items_info JSONB NOT NULL DEFAULT '[]'::JSONB,

    -- 메모
    notes TEXT,

    -- 메타 정보
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id)
);

-- 총대수 계산을 위한 함수 (GENERATED COLUMN 대신 뷰 또는 쿼리 시 계산)
-- PostgreSQL의 GENERATED ALWAYS AS는 서브쿼리를 지원하지 않으므로 애플리케이션에서 계산

-- 낙찰정보 테이블 (정규화)
CREATE TABLE IF NOT EXISTS public.elevator_bid_results (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    bid_id UUID NOT NULL REFERENCES public.elevator_bids(id) ON DELETE CASCADE,

    -- 낙찰 정보
    rank INTEGER NOT NULL CHECK (rank > 0),               -- 순위 (1, 2, 3...)
    company_name TEXT NOT NULL CHECK (char_length(company_name) >= 1 AND char_length(company_name) <= 200),
    bid_amount NUMERIC(15,2) NOT NULL CHECK (bid_amount >= 0),  -- 낙찰 금액

    -- 메타 정보
    created_at TIMESTAMPTZ DEFAULT NOW(),

    -- 유니크 제약: 같은 입찰에서 같은 순위는 하나만
    UNIQUE (bid_id, rank)
);

-- ============================================
-- 인덱스
-- ============================================

-- 날짜 기반 검색 (최신순)
CREATE INDEX IF NOT EXISTS idx_elevator_bids_announcement_date ON public.elevator_bids(announcement_date DESC);

-- 상태 필터
CREATE INDEX IF NOT EXISTS idx_elevator_bids_status ON public.elevator_bids(status);

-- 구분 필터
CREATE INDEX IF NOT EXISTS idx_elevator_bids_sale_type ON public.elevator_bids(sale_type);

-- 지역 기반 검색
CREATE INDEX IF NOT EXISTS idx_elevator_bids_region ON public.elevator_bids(region_sido, region_sigungu);

-- 낙찰정보 조회
CREATE INDEX IF NOT EXISTS idx_bid_results_bid_id ON public.elevator_bid_results(bid_id);

-- 업체명 검색
CREATE INDEX IF NOT EXISTS idx_bid_results_company ON public.elevator_bid_results(company_name);

-- JSONB 인덱싱 (물건정보 검색용)
CREATE INDEX IF NOT EXISTS idx_elevator_bids_items_info ON public.elevator_bids USING GIN (items_info);

-- ============================================
-- RLS 정책
-- ============================================

-- elevator_bids 테이블
ALTER TABLE public.elevator_bids ENABLE ROW LEVEL SECURITY;

-- 관리자만 조회 가능
CREATE POLICY "elevator_bids_select_admin" ON public.elevator_bids
    FOR SELECT
    USING (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    ));

-- 관리자만 생성 가능
CREATE POLICY "elevator_bids_insert_admin" ON public.elevator_bids
    FOR INSERT
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    ));

-- 관리자만 수정 가능
CREATE POLICY "elevator_bids_update_admin" ON public.elevator_bids
    FOR UPDATE
    USING (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    ));

-- 관리자만 삭제 가능
CREATE POLICY "elevator_bids_delete_admin" ON public.elevator_bids
    FOR DELETE
    USING (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    ));

-- elevator_bid_results 테이블
ALTER TABLE public.elevator_bid_results ENABLE ROW LEVEL SECURITY;

-- 관리자만 조회 가능
CREATE POLICY "bid_results_select_admin" ON public.elevator_bid_results
    FOR SELECT
    USING (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    ));

-- 관리자만 생성 가능
CREATE POLICY "bid_results_insert_admin" ON public.elevator_bid_results
    FOR INSERT
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    ));

-- 관리자만 수정 가능
CREATE POLICY "bid_results_update_admin" ON public.elevator_bid_results
    FOR UPDATE
    USING (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    ));

-- 관리자만 삭제 가능
CREATE POLICY "bid_results_delete_admin" ON public.elevator_bid_results
    FOR DELETE
    USING (EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin'
    ));

-- ============================================
-- 트리거
-- ============================================

-- updated_at 자동 갱신 트리거 (기존 함수 재사용)
DROP TRIGGER IF EXISTS elevator_bids_updated_at ON public.elevator_bids;
CREATE TRIGGER elevator_bids_updated_at
    BEFORE UPDATE ON public.elevator_bids
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

-- ============================================
-- 코멘트
-- ============================================

COMMENT ON TABLE public.elevator_bids IS '엘리베이터 매입 입찰 기록';
COMMENT ON COLUMN public.elevator_bids.announcement_date IS '공고일';
COMMENT ON COLUMN public.elevator_bids.announcement_title IS '공고명';
COMMENT ON COLUMN public.elevator_bids.region_sido IS '시도';
COMMENT ON COLUMN public.elevator_bids.region_sigungu IS '시군구';
COMMENT ON COLUMN public.elevator_bids.region_eupmyeondong IS '읍면동 (선택)';
COMMENT ON COLUMN public.elevator_bids.sale_type IS '구분: partial=부분매각, full=전체매각';
COMMENT ON COLUMN public.elevator_bids.status IS '상태: ongoing=진행중, completed=완료';
COMMENT ON COLUMN public.elevator_bids.items_info IS '물건정보 JSONB 배열: [{weight_type, weight_value, floors, quantity}]';

COMMENT ON TABLE public.elevator_bid_results IS '엘리베이터 입찰 낙찰정보';
COMMENT ON COLUMN public.elevator_bid_results.rank IS '순위 (1, 2, 3...)';
COMMENT ON COLUMN public.elevator_bid_results.company_name IS '업체명';
COMMENT ON COLUMN public.elevator_bid_results.bid_amount IS '낙찰 금액';
