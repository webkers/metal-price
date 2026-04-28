-- 입찰별 산출 내역서 생성 이력 테이블
CREATE TABLE IF NOT EXISTS public.generated_estimates (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    bid_id UUID NOT NULL REFERENCES public.elevator_bids(id) ON DELETE CASCADE,
    template_id UUID REFERENCES public.estimate_statements(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    template_title TEXT,
    generated_html TEXT NOT NULL,
    variables_used JSONB DEFAULT '{}'::jsonb,
    overlay_images JSONB DEFAULT '[]'::jsonb,
    ai_warnings TEXT[],
    analysis_model TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    is_active BOOLEAN DEFAULT true
);

COMMENT ON TABLE public.generated_estimates IS '입찰별로 산출 내역서 템플릿을 채워 생성한 결과 이력';
COMMENT ON COLUMN public.generated_estimates.bid_id IS '연결된 elevator_bids id';
COMMENT ON COLUMN public.generated_estimates.template_id IS '사용한 estimate_statements id (템플릿 삭제 시 SET NULL)';
COMMENT ON COLUMN public.generated_estimates.generated_html IS 'template_defaults + AI로 채워진 최종 HTML';
COMMENT ON COLUMN public.generated_estimates.variables_used IS '치환에 사용된 변수 매핑 {bind: {value, source}}';

CREATE INDEX IF NOT EXISTS idx_generated_estimates_bid_id ON public.generated_estimates(bid_id) WHERE is_active;
CREATE INDEX IF NOT EXISTS idx_generated_estimates_created_at ON public.generated_estimates(created_at DESC);

ALTER TABLE public.generated_estimates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "generated_estimates_admin_all" ON public.generated_estimates;
CREATE POLICY "generated_estimates_admin_all" ON public.generated_estimates
    FOR ALL
    USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'))
    WITH CHECK (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin'));
