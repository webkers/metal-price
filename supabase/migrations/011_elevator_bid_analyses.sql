-- 011_elevator_bid_analyses.sql
-- AI 기반 엘리베이터 입찰 분석 결과 저장 테이블

CREATE TABLE IF NOT EXISTS public.elevator_bid_analyses (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    bid_id UUID NOT NULL REFERENCES public.elevator_bids(id) ON DELETE CASCADE,

    -- AI 예측 결과
    predicted_amount NUMERIC(15,2),           -- 예상 낙찰가
    predicted_per_unit NUMERIC(15,2),         -- 대당 예상 금액
    confidence_level TEXT,                     -- 신뢰도 (low/medium/high)

    -- 분석 인사이트
    insights JSONB DEFAULT '[]'::JSONB,       -- 특이사항/인사이트 배열
    similar_bids JSONB DEFAULT '[]'::JSONB,   -- 유사 과거 입찰 참조

    -- 원본 AI 응답
    raw_response JSONB,
    model_used TEXT DEFAULT 'gemini-3.1-flash-lite-preview',

    -- 메타 정보
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),

    UNIQUE (bid_id)  -- 입찰당 최신 분석 1개만 유지
);

-- 인덱스
CREATE INDEX IF NOT EXISTS idx_elevator_bid_analyses_bid_id ON public.elevator_bid_analyses(bid_id);
CREATE INDEX IF NOT EXISTS idx_elevator_bid_analyses_created_at ON public.elevator_bid_analyses(created_at DESC);

-- RLS 활성화
ALTER TABLE public.elevator_bid_analyses ENABLE ROW LEVEL SECURITY;

-- RLS 정책: 관리자만 접근 가능
CREATE POLICY "관리자만 AI 분석 조회 가능" ON public.elevator_bid_analyses
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND profiles.role = 'admin'
        )
    );

CREATE POLICY "관리자만 AI 분석 생성 가능" ON public.elevator_bid_analyses
    FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND profiles.role = 'admin'
        )
    );

CREATE POLICY "관리자만 AI 분석 수정 가능" ON public.elevator_bid_analyses
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND profiles.role = 'admin'
        )
    );

CREATE POLICY "관리자만 AI 분석 삭제 가능" ON public.elevator_bid_analyses
    FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE profiles.id = auth.uid()
            AND profiles.role = 'admin'
        )
    );

-- 코멘트 추가
COMMENT ON TABLE public.elevator_bid_analyses IS 'AI 기반 엘리베이터 입찰 분석 결과';
COMMENT ON COLUMN public.elevator_bid_analyses.predicted_amount IS '예상 낙찰가';
COMMENT ON COLUMN public.elevator_bid_analyses.predicted_per_unit IS '대당 예상 금액';
COMMENT ON COLUMN public.elevator_bid_analyses.confidence_level IS '신뢰도 (low/medium/high)';
COMMENT ON COLUMN public.elevator_bid_analyses.insights IS 'AI 분석 인사이트 배열';
COMMENT ON COLUMN public.elevator_bid_analyses.similar_bids IS '유사 과거 입찰 참조';
COMMENT ON COLUMN public.elevator_bid_analyses.raw_response IS 'AI 원본 응답';
COMMENT ON COLUMN public.elevator_bid_analyses.model_used IS '사용된 AI 모델';
