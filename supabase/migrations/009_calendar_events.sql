-- =============================================
-- Calendar Events Management Schema
-- =============================================
-- 작성일: 2025-12-12
-- 설명: 캘린더 일정 관리를 위한 데이터베이스 스키마
-- =============================================

-- 1. 이벤트 카테고리 테이블 생성
CREATE TABLE IF NOT EXISTS public.event_categories (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#3B82F6',
    description TEXT,
    is_active BOOLEAN DEFAULT true,
    sort_order INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id),
    CONSTRAINT event_categories_name_len CHECK (char_length(name) BETWEEN 1 AND 50),
    CONSTRAINT event_categories_color_hex CHECK (color ~ '^#[0-9A-Fa-f]{6}$')
);

-- 2. 반복 이벤트 테이블 생성 (events보다 먼저 생성해야 참조 가능)
CREATE TABLE IF NOT EXISTS public.recurring_events (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    start_time TIME,
    end_time TIME,
    is_all_day BOOLEAN DEFAULT true,
    category_id UUID REFERENCES public.event_categories(id) ON DELETE SET NULL,
    -- 반복 패턴
    recurrence_type TEXT NOT NULL CHECK (recurrence_type IN ('weekly', 'monthly', 'yearly')),
    recurrence_interval INT DEFAULT 1 CHECK (recurrence_interval > 0),
    -- 주별: 비트마스크 (일=1, 월=2, 화=4, 수=8, 목=16, 금=32, 토=64)
    weekly_days INT DEFAULT 0 CHECK (weekly_days >= 0 AND weekly_days <= 127),
    -- 월별: 매월 N일
    monthly_day INT CHECK (monthly_day IS NULL OR (monthly_day >= 1 AND monthly_day <= 31)),
    -- 반복 범위
    start_date DATE NOT NULL,
    end_date DATE,
    -- 메타 정보
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id),
    CONSTRAINT recurring_events_title_len CHECK (char_length(title) BETWEEN 1 AND 200),
    CONSTRAINT recurring_events_date_order CHECK (end_date IS NULL OR end_date >= start_date)
);

-- 3. 일반 이벤트 테이블 생성
CREATE TABLE IF NOT EXISTS public.events (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    start_date DATE NOT NULL,
    end_date DATE,
    start_time TIME,
    end_time TIME,
    is_all_day BOOLEAN DEFAULT true,
    category_id UUID REFERENCES public.event_categories(id) ON DELETE SET NULL,
    -- 반복 이벤트 참조 (수정된 인스턴스인 경우)
    recurring_event_id UUID REFERENCES public.recurring_events(id) ON DELETE CASCADE,
    recurring_instance_date DATE,
    -- 메타 정보
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id),
    CONSTRAINT events_title_len CHECK (char_length(title) BETWEEN 1 AND 200),
    CONSTRAINT events_time_check CHECK (
        (is_all_day = true AND start_time IS NULL AND end_time IS NULL) OR
        (is_all_day = false AND start_time IS NOT NULL)
    )
);

-- 4. 반복 이벤트 예외 테이블 생성
CREATE TABLE IF NOT EXISTS public.recurring_event_exceptions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    recurring_event_id UUID NOT NULL REFERENCES public.recurring_events(id) ON DELETE CASCADE,
    exception_date DATE NOT NULL,
    exception_type TEXT NOT NULL CHECK (exception_type IN ('skip', 'modified')),
    modified_event_id UUID REFERENCES public.events(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(recurring_event_id, exception_date)
);

-- 5. 인덱스 생성 (성능 최적화)
CREATE INDEX IF NOT EXISTS idx_event_categories_is_active ON public.event_categories(is_active);
CREATE INDEX IF NOT EXISTS idx_event_categories_sort_order ON public.event_categories(sort_order);

CREATE INDEX IF NOT EXISTS idx_events_start_date ON public.events(start_date);
CREATE INDEX IF NOT EXISTS idx_events_end_date ON public.events(end_date);
CREATE INDEX IF NOT EXISTS idx_events_category_id ON public.events(category_id);
CREATE INDEX IF NOT EXISTS idx_events_recurring_event_id ON public.events(recurring_event_id);
CREATE INDEX IF NOT EXISTS idx_events_created_at ON public.events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_created_by ON public.events(created_by);

CREATE INDEX IF NOT EXISTS idx_recurring_events_start_date ON public.recurring_events(start_date);
CREATE INDEX IF NOT EXISTS idx_recurring_events_end_date ON public.recurring_events(end_date);
CREATE INDEX IF NOT EXISTS idx_recurring_events_recurrence_type ON public.recurring_events(recurrence_type);
CREATE INDEX IF NOT EXISTS idx_recurring_events_category_id ON public.recurring_events(category_id);
CREATE INDEX IF NOT EXISTS idx_recurring_events_created_by ON public.recurring_events(created_by);

CREATE INDEX IF NOT EXISTS idx_recurring_event_exceptions_recurring_event_id ON public.recurring_event_exceptions(recurring_event_id);
CREATE INDEX IF NOT EXISTS idx_recurring_event_exceptions_exception_date ON public.recurring_event_exceptions(exception_date);

-- 6. RLS (Row Level Security) 활성화
ALTER TABLE public.event_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_event_exceptions ENABLE ROW LEVEL SECURITY;

-- 7. RLS 정책 설정 - event_categories 테이블
CREATE POLICY "Only admins can view event_categories"
    ON public.event_categories
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

CREATE POLICY "Only admins can manage event_categories"
    ON public.event_categories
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

-- 8. RLS 정책 설정 - events 테이블
CREATE POLICY "Only admins can view events"
    ON public.events
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

CREATE POLICY "Only admins can manage events"
    ON public.events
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

-- 9. RLS 정책 설정 - recurring_events 테이블
CREATE POLICY "Only admins can view recurring_events"
    ON public.recurring_events
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

CREATE POLICY "Only admins can manage recurring_events"
    ON public.recurring_events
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

-- 10. RLS 정책 설정 - recurring_event_exceptions 테이블
CREATE POLICY "Only admins can view recurring_event_exceptions"
    ON public.recurring_event_exceptions
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

CREATE POLICY "Only admins can manage recurring_event_exceptions"
    ON public.recurring_event_exceptions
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

-- 11. 자동 업데이트 트리거 함수 생성
CREATE OR REPLACE FUNCTION public.handle_calendar_update()
RETURNS TRIGGER AS $$
DECLARE
    current_user_id UUID;
BEGIN
    current_user_id := auth.uid();
    NEW.updated_at = NOW();
    NEW.updated_by = current_user_id;

    IF TG_OP = 'INSERT' THEN
        NEW.created_by = current_user_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 12. 트리거 생성
DROP TRIGGER IF EXISTS events_update_trigger ON public.events;
CREATE TRIGGER events_update_trigger
    BEFORE INSERT OR UPDATE ON public.events
    FOR EACH ROW EXECUTE FUNCTION public.handle_calendar_update();

DROP TRIGGER IF EXISTS recurring_events_update_trigger ON public.recurring_events;
CREATE TRIGGER recurring_events_update_trigger
    BEFORE INSERT OR UPDATE ON public.recurring_events
    FOR EACH ROW EXECUTE FUNCTION public.handle_calendar_update();

DROP TRIGGER IF EXISTS event_categories_update_trigger ON public.event_categories;
CREATE TRIGGER event_categories_update_trigger
    BEFORE INSERT OR UPDATE ON public.event_categories
    FOR EACH ROW EXECUTE FUNCTION public.handle_calendar_update();

-- 13. 기본 카테고리 데이터 삽입
INSERT INTO public.event_categories (name, color, description, sort_order) VALUES
    ('업무', '#3B82F6', '업무 관련 일정', 1),
    ('개인', '#10B981', '개인 일정', 2),
    ('휴일', '#EF4444', '휴일 및 휴가', 3),
    ('회의', '#8B5CF6', '회의 일정', 4),
    ('기타', '#6B7280', '기타 일정', 5)
ON CONFLICT DO NOTHING;

-- 14. 완료 메시지
SELECT
    'Calendar Events Management System이 성공적으로 생성되었습니다!' as message,
    'event_categories, events, recurring_events, recurring_event_exceptions 테이블이 생성되었습니다.' as status;
