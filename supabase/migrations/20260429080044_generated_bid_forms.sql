-- 입찰별 입찰서 생성 이력 테이블
-- 공고문 AI 분석으로 저장된 elevator_bids.bid_form_extract_json을 템플릿처럼 사용해
-- 해당 입찰정보/낙찰정보를 채운 최종 입찰서 HTML을 보관한다.

CREATE TABLE IF NOT EXISTS public.generated_bid_forms (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    bid_id UUID NOT NULL REFERENCES public.elevator_bids(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    template_title TEXT,
    template_source_label TEXT,
    generated_html TEXT NOT NULL,
    generated_json JSONB DEFAULT '{}'::jsonb,
    variables_used JSONB DEFAULT '{}'::jsonb,
    ai_warnings TEXT[],
    analysis_model TEXT,
    winning_rank INTEGER,
    company_name TEXT,
    bid_amount NUMERIC(15,2),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    is_active BOOLEAN DEFAULT true
);

COMMENT ON TABLE public.generated_bid_forms IS '입찰별로 공고문 입찰서 양식을 채워 생성한 입찰서 결과 이력';
COMMENT ON COLUMN public.generated_bid_forms.bid_id IS '연결된 elevator_bids id';
COMMENT ON COLUMN public.generated_bid_forms.template_title IS '공고문에서 추출한 입찰서 양식 제목';
COMMENT ON COLUMN public.generated_bid_forms.template_source_label IS '별지/서식 번호 등 원본 양식 출처';
COMMENT ON COLUMN public.generated_bid_forms.generated_html IS '입찰정보 + AI로 채워진 최종 입찰서 HTML';
COMMENT ON COLUMN public.generated_bid_forms.generated_json IS '값이 채워진 입찰서 양식 구조화 JSON 스냅샷';
COMMENT ON COLUMN public.generated_bid_forms.variables_used IS '치환에 사용된 변수 매핑 {key: {value, source, rationale}}';
COMMENT ON COLUMN public.generated_bid_forms.winning_rank IS '입찰자 정보에 사용한 낙찰/입찰 결과 순위';
COMMENT ON COLUMN public.generated_bid_forms.company_name IS '생성 시점의 입찰자/업체명 스냅샷';
COMMENT ON COLUMN public.generated_bid_forms.bid_amount IS '생성 시점의 입찰가액 스냅샷';

CREATE INDEX IF NOT EXISTS idx_generated_bid_forms_bid_id
    ON public.generated_bid_forms(bid_id) WHERE is_active;

CREATE INDEX IF NOT EXISTS idx_generated_bid_forms_created_at
    ON public.generated_bid_forms(created_at DESC);

ALTER TABLE public.generated_bid_forms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "generated_bid_forms_admin_all" ON public.generated_bid_forms;
CREATE POLICY "generated_bid_forms_admin_all" ON public.generated_bid_forms
    FOR ALL
    USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'))
    WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));
