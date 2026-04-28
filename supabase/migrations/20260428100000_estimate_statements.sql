-- 산출 내역서(estimate_statements) 관리 테이블
-- 목적: 엑셀/PDF 산출 내역서를 업로드 → AI로 분석 → HTML/JSON으로 저장하여 출력 가능하게 관리
-- 원본 파일은 Supabase Storage 'estimate-statements' 버킷에 보관

-- =====================================================
-- 1. estimate_statements 테이블 생성
-- =====================================================
CREATE TABLE IF NOT EXISTS public.estimate_statements (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,

    -- 기본 정보
    title TEXT NOT NULL,                  -- 산출 내역서 제목
    document_date DATE,                   -- 문서 작성일(추출 또는 수동 입력)
    company_name TEXT,                    -- 발급/공급 업체
    notes TEXT,

    -- 원본 파일 (Storage 보관)
    source_file_name TEXT,
    source_file_type TEXT CHECK (source_file_type IN ('pdf', 'xlsx', 'xls')),
    source_file_size INTEGER,
    source_file_path TEXT,                -- estimate-statements 버킷 내 경로 (예: "<uuid>/<filename>")

    -- AI 분석 결과
    extracted_text TEXT,                  -- 원본에서 추출한 텍스트(검색용)
    extracted_html TEXT,                  -- AI가 생성한 출력용 HTML
    extracted_json JSONB,                 -- AI가 생성한 구조화 데이터 (line_items, total_amount 등)
    analysis_model TEXT,                  -- 사용한 AI 모델명 (gpt-5.5 등)
    analysis_warnings TEXT[],             -- AI 분석 경고 메시지

    -- 상태
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    is_active BOOLEAN DEFAULT true,       -- 소프트 삭제

    -- 메타
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id)
);

-- 테이블/컬럼 코멘트
COMMENT ON TABLE public.estimate_statements IS '산출 내역서 관리 테이블 - 엑셀/PDF AI 분석 후 HTML로 저장';
COMMENT ON COLUMN public.estimate_statements.title IS '산출 내역서 제목';
COMMENT ON COLUMN public.estimate_statements.document_date IS '문서 작성일';
COMMENT ON COLUMN public.estimate_statements.company_name IS '발급 업체명';
COMMENT ON COLUMN public.estimate_statements.source_file_path IS 'Storage 버킷(estimate-statements) 내 파일 경로';
COMMENT ON COLUMN public.estimate_statements.extracted_html IS 'AI가 생성한 출력용 HTML';
COMMENT ON COLUMN public.estimate_statements.extracted_json IS 'AI가 추출한 구조화 데이터 (항목/금액)';
COMMENT ON COLUMN public.estimate_statements.analysis_model IS 'AI 분석에 사용한 모델명';
COMMENT ON COLUMN public.estimate_statements.status IS '상태 (active: 활성, archived: 보관)';

-- =====================================================
-- 2. 인덱스
-- =====================================================
CREATE INDEX IF NOT EXISTS idx_estimate_statements_status
    ON public.estimate_statements(status) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_estimate_statements_created_at
    ON public.estimate_statements(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_estimate_statements_company
    ON public.estimate_statements(company_name);
CREATE INDEX IF NOT EXISTS idx_estimate_statements_is_active
    ON public.estimate_statements(is_active);

-- 전문 검색
CREATE INDEX IF NOT EXISTS idx_estimate_statements_search
    ON public.estimate_statements
    USING gin(to_tsvector('simple',
        coalesce(title, '') || ' ' ||
        coalesce(company_name, '') || ' ' ||
        coalesce(extracted_text, '')
    ));

-- =====================================================
-- 3. RLS (관리자 전용)
-- =====================================================
ALTER TABLE public.estimate_statements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "estimate_statements_admin_all" ON public.estimate_statements;
CREATE POLICY "estimate_statements_admin_all" ON public.estimate_statements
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
-- 4. updated_at 트리거 (contracts와 동일한 함수 재사용)
-- =====================================================
DROP TRIGGER IF EXISTS set_estimate_statements_updated_at ON public.estimate_statements;
CREATE TRIGGER set_estimate_statements_updated_at
    BEFORE UPDATE ON public.estimate_statements
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();

-- =====================================================
-- 5. Storage 버킷 + 정책
-- =====================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('estimate-statements', 'estimate-statements', false)
ON CONFLICT (id) DO NOTHING;

-- 관리자만 select/insert/delete 가능
DROP POLICY IF EXISTS "estimate_statements_storage_select" ON storage.objects;
CREATE POLICY "estimate_statements_storage_select" ON storage.objects
    FOR SELECT
    USING (
        bucket_id = 'estimate-statements'
        AND EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

DROP POLICY IF EXISTS "estimate_statements_storage_insert" ON storage.objects;
CREATE POLICY "estimate_statements_storage_insert" ON storage.objects
    FOR INSERT
    WITH CHECK (
        bucket_id = 'estimate-statements'
        AND EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

DROP POLICY IF EXISTS "estimate_statements_storage_delete" ON storage.objects;
CREATE POLICY "estimate_statements_storage_delete" ON storage.objects
    FOR DELETE
    USING (
        bucket_id = 'estimate-statements'
        AND EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );
