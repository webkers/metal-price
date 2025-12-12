-- =============================================
-- Cashbook Transactions Management Schema
-- =============================================
-- 작성일: 2025-12-12
-- 설명: 입출금 내역 및 금고금액 관리를 위한 데이터베이스 스키마
-- =============================================

-- 1. 입출금 테이블 생성
CREATE TABLE IF NOT EXISTS public.transactions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC(15,2) NOT NULL CHECK (amount > 0),
    type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    method TEXT NOT NULL DEFAULT 'safe' CHECK (method IN ('safe', 'transfer', 'other')),
    category TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id)
);

-- 2. 금고금액 재설정 로그 테이블
CREATE TABLE IF NOT EXISTS public.safe_balance_resets (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    reset_amount NUMERIC(15,2) NOT NULL,
    reset_at TIMESTAMPTZ DEFAULT NOW(),
    notes TEXT,
    created_by UUID REFERENCES auth.users(id)
);

-- 3. 인덱스 생성 (성능 최적화)
CREATE INDEX IF NOT EXISTS idx_transactions_date ON public.transactions(transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_type ON public.transactions(type);
CREATE INDEX IF NOT EXISTS idx_transactions_method ON public.transactions(method);
CREATE INDEX IF NOT EXISTS idx_transactions_category ON public.transactions(category);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON public.transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_created_by ON public.transactions(created_by);
CREATE INDEX IF NOT EXISTS idx_safe_balance_resets_reset_at ON public.safe_balance_resets(reset_at DESC);

-- 4. RLS (Row Level Security) 활성화
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safe_balance_resets ENABLE ROW LEVEL SECURITY;

-- 5. RLS 정책 설정 - transactions 테이블
-- 5.1 관리자만 입출금 기록을 조회할 수 있음
CREATE POLICY "Only admins can view transactions"
    ON public.transactions
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- 5.2 관리자만 입출금 기록을 생성/수정/삭제할 수 있음
CREATE POLICY "Only admins can manage transactions"
    ON public.transactions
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

-- 6. RLS 정책 설정 - safe_balance_resets 테이블
-- 6.1 관리자만 재설정 로그를 조회할 수 있음
CREATE POLICY "Only admins can view safe_balance_resets"
    ON public.safe_balance_resets
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- 6.2 관리자만 재설정 로그를 생성할 수 있음
CREATE POLICY "Only admins can manage safe_balance_resets"
    ON public.safe_balance_resets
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

-- 7. 자동 업데이트 트리거 함수 생성
CREATE OR REPLACE FUNCTION public.handle_transactions_update()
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

-- 8. 트리거 생성
DROP TRIGGER IF EXISTS transactions_update_trigger ON public.transactions;

CREATE TRIGGER transactions_update_trigger
    BEFORE INSERT OR UPDATE ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.handle_transactions_update();

-- 9. 통계 및 분석을 위한 뷰 생성
CREATE OR REPLACE VIEW public.transactions_daily_stats AS
SELECT
    transaction_date,
    COUNT(*) as transaction_count,
    SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) as total_income,
    SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) as total_expense,
    SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END) as net_amount
FROM public.transactions
GROUP BY transaction_date
ORDER BY transaction_date DESC;

-- 10. 월별 통계 뷰 생성
CREATE OR REPLACE VIEW public.transactions_monthly_stats AS
SELECT
    DATE_TRUNC('month', transaction_date) as month,
    COUNT(*) as transaction_count,
    SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END) as total_income,
    SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) as total_expense,
    SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END) as net_amount
FROM public.transactions
GROUP BY DATE_TRUNC('month', transaction_date)
ORDER BY month DESC;

-- 11. 완료 메시지
SELECT
    'Cashbook Transactions Management System이 성공적으로 생성되었습니다!' as message,
    'transactions, safe_balance_resets 테이블이 생성되었습니다.' as status;
