-- 생성된 계약서 이력 테이블 (테이블이 없으면 생성)
-- AI가 생성한 계약서를 저장하고 이력을 관리

CREATE TABLE IF NOT EXISTS public.generated_contracts (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,

    -- 연결 정보
    bid_id UUID NOT NULL REFERENCES public.elevator_bids(id) ON DELETE CASCADE,
    contract_template_id UUID NOT NULL REFERENCES public.contracts(id),
    winning_rank INTEGER NOT NULL,

    -- 생성 시점 정보 (스냅샷)
    company_name TEXT NOT NULL,           -- 낙찰 업체명
    bid_amount NUMERIC NOT NULL,          -- 낙찰 금액

    -- 생성된 계약서
    generated_content TEXT NOT NULL,      -- AI가 생성한 계약서 내용 (마크다운)

    -- 메타
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),

    -- 수정 정보 (신규 추가)
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by UUID REFERENCES auth.users(id)
);

-- 인덱스 (IF NOT EXISTS로 중복 방지)
CREATE INDEX IF NOT EXISTS idx_generated_contracts_bid_id ON public.generated_contracts(bid_id);
CREATE INDEX IF NOT EXISTS idx_generated_contracts_created_at ON public.generated_contracts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_generated_contracts_updated_at ON public.generated_contracts(updated_at DESC);

-- 테이블 코멘트
COMMENT ON TABLE public.generated_contracts IS 'AI 기반 생성된 계약서 이력';
COMMENT ON COLUMN public.generated_contracts.bid_id IS '연결된 엘리베이터 입찰 ID';
COMMENT ON COLUMN public.generated_contracts.contract_template_id IS '사용된 계약서 템플릿 ID';
COMMENT ON COLUMN public.generated_contracts.winning_rank IS '낙찰 순위';
COMMENT ON COLUMN public.generated_contracts.company_name IS '낙찰 업체명 (생성 시점 스냅샷)';
COMMENT ON COLUMN public.generated_contracts.bid_amount IS '낙찰 금액 (생성 시점 스냅샷)';
COMMENT ON COLUMN public.generated_contracts.generated_content IS 'AI가 생성한 계약서 내용 (마크다운 형식)';
COMMENT ON COLUMN public.generated_contracts.updated_at IS '최종 수정 시각';
COMMENT ON COLUMN public.generated_contracts.updated_by IS '최종 수정자 ID';

-- RLS 활성화
ALTER TABLE public.generated_contracts ENABLE ROW LEVEL SECURITY;

-- RLS 정책: 관리자만 모든 작업 가능 (IF NOT EXISTS 대용으로 DROP 후 생성)
DROP POLICY IF EXISTS "generated_contracts_admin_all" ON public.generated_contracts;
CREATE POLICY "generated_contracts_admin_all" ON public.generated_contracts
    FOR ALL USING (
        EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
    );
