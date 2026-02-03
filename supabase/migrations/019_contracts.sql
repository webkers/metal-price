-- 계약서 관리 테이블 생성
-- 목적: 샘플 계약서에서 텍스트를 추출하여 DB에 저장, 차후 낙찰 계약서 작성의 기반 데이터로 활용
-- 참고: 파일 자체는 저장하지 않고, 텍스트만 추출하여 보관

-- =====================================================
-- 1. contracts 테이블 생성
-- =====================================================
CREATE TABLE IF NOT EXISTS public.contracts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,

    -- 기본 정보
    title TEXT NOT NULL,                  -- 계약서 제목
    company_name TEXT NOT NULL,           -- 을(乙) 업체명
    business_number TEXT,                 -- 사업자번호 (000-00-00000)

    -- 문서 정보 (파일은 저장하지 않음, 메타정보만)
    source_file_name TEXT,                -- 원본 파일명 (참고용)
    source_file_type TEXT,                -- 원본 파일 타입 (pdf, hwp)
    extracted_text TEXT,                  -- 추출된 계약서 텍스트 내용

    -- 상태/메모
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    notes TEXT,

    -- 메타
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id),
    is_active BOOLEAN DEFAULT true
);

-- 테이블 코멘트
COMMENT ON TABLE public.contracts IS '계약서 샘플 관리 테이블 - 텍스트 추출 저장용';
COMMENT ON COLUMN public.contracts.title IS '계약서 제목';
COMMENT ON COLUMN public.contracts.company_name IS '을(乙) 업체명';
COMMENT ON COLUMN public.contracts.business_number IS '사업자번호 (000-00-00000 형식)';
COMMENT ON COLUMN public.contracts.source_file_name IS '원본 파일명 (참고용, 파일 자체는 저장 안함)';
COMMENT ON COLUMN public.contracts.source_file_type IS '원본 파일 타입 (pdf, hwp)';
COMMENT ON COLUMN public.contracts.extracted_text IS 'PDF/HWP에서 추출된 계약서 전문 텍스트';
COMMENT ON COLUMN public.contracts.status IS '상태 (active: 활성, archived: 보관)';

-- =====================================================
-- 2. 인덱스 생성
-- =====================================================
CREATE INDEX IF NOT EXISTS idx_contracts_company_name ON public.contracts(company_name);
CREATE INDEX IF NOT EXISTS idx_contracts_status ON public.contracts(status);
CREATE INDEX IF NOT EXISTS idx_contracts_created_at ON public.contracts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_contracts_is_active ON public.contracts(is_active);

-- 전문 검색을 위한 GIN 인덱스 (제목, 업체명, 추출텍스트)
CREATE INDEX IF NOT EXISTS idx_contracts_search ON public.contracts
    USING gin(to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(company_name, '') || ' ' || coalesce(extracted_text, '')));

-- =====================================================
-- 3. RLS (Row Level Security) 설정
-- =====================================================
ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;

-- 관리자 전체 접근
CREATE POLICY "contracts_admin_all" ON public.contracts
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

-- =====================================================
-- 4. updated_at 자동 갱신 트리거
-- =====================================================
-- 트리거 함수가 없으면 생성
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 트리거 생성
DROP TRIGGER IF EXISTS set_contracts_updated_at ON public.contracts;
CREATE TRIGGER set_contracts_updated_at
    BEFORE UPDATE ON public.contracts
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();
