-- Supabase RLS 정책 확인 및 세션 만료 문제 진단 SQL
-- Supabase Dashboard SQL Editor에서 실행하세요

-- 1. items 테이블의 현재 RLS 정책 확인
SELECT
    schemaname,
    tablename,
    policyname,
    permissive,
    roles,
    cmd,
    qual,
    with_check
FROM pg_policies
WHERE tablename = 'items';

-- 2. profiles 테이블의 RLS 정책 확인
SELECT
    schemaname,
    tablename,
    policyname,
    permissive,
    roles,
    cmd,
    qual,
    with_check
FROM pg_policies
WHERE tablename = 'profiles';

-- 3. 테이블 RLS 활성화 상태 확인
SELECT
    schemaname,
    tablename,
    rowsecurity as rls_enabled
FROM pg_tables
WHERE tablename IN ('items', 'profiles', 'prices')
    AND schemaname = 'public';

-- 4. items 테이블 INSERT 권한 진단을 위한 테스트 함수 생성
CREATE OR REPLACE FUNCTION test_items_insert_permission()
RETURNS TABLE(
    test_name TEXT,
    result TEXT,
    error_message TEXT
) AS $$
BEGIN
    -- 테스트 1: 현재 사용자 역할 확인
    RETURN QUERY
    SELECT
        'current_user_role'::TEXT,
        COALESCE(auth.jwt() ->> 'role', 'no_role')::TEXT,
        NULL::TEXT;

    -- 테스트 2: JWT 토큰에서 사용자 ID 확인
    RETURN QUERY
    SELECT
        'current_user_id'::TEXT,
        COALESCE(auth.uid()::TEXT, 'no_user_id')::TEXT,
        NULL::TEXT;

    -- 테스트 3: 현재 사용자의 프로필 정보 확인
    RETURN QUERY
    SELECT
        'user_profile'::TEXT,
        COALESCE(
            (SELECT role FROM profiles WHERE id = auth.uid()),
            'no_profile'
        )::TEXT,
        NULL::TEXT;

    -- 테스트 4: items 테이블 INSERT 권한 시뮬레이션
    BEGIN
        INSERT INTO items (
            item_name,
            description,
            composition,
            margin_rate
        ) VALUES (
            'TEST_ITEM_DELETE_ME',
            'Test insert permission',
            '{"test": 1.0}',
            0.1
        );

        -- 성공하면 즉시 삭제
        DELETE FROM items WHERE item_name = 'TEST_ITEM_DELETE_ME';

        RETURN QUERY
        SELECT
            'insert_permission'::TEXT,
            'SUCCESS'::TEXT,
            NULL::TEXT;
    EXCEPTION WHEN OTHERS THEN
        RETURN QUERY
        SELECT
            'insert_permission'::TEXT,
            'FAILED'::TEXT,
            SQLERRM::TEXT;
    END;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. 권한 진단 테스트 실행
SELECT * FROM test_items_insert_permission();

-- 6. items 테이블의 컬럼 정보 확인 (margin_rate 포함)
SELECT
    column_name,
    data_type,
    is_nullable,
    column_default,
    character_maximum_length
FROM information_schema.columns
WHERE table_name = 'items'
    AND table_schema = 'public'
ORDER BY ordinal_position;

-- 7. 관리자 사용자 목록 확인
SELECT
    id,
    email,
    role,
    created_at
FROM profiles
WHERE role = 'admin'
ORDER BY created_at;

-- 8. 최근 items 테이블 활동 로그 (있는 경우)
SELECT
    id,
    item_name,
    created_at,
    updated_at
FROM items
ORDER BY created_at DESC
LIMIT 10;

-- 진단 완료 메시지
SELECT 'RLS 정책 및 권한 진단 완료' as diagnosis_complete;