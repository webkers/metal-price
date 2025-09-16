-- =============================================
-- nalriblus@naver.com 사용자 관리자 설정
-- =============================================
-- 작성일: 2025-09-15
-- 설명: nalriblus@naver.com 사용자 프로필 생성 및 관리자 권한 부여
-- =============================================

-- 1. 먼저 nalriblus@naver.com 사용자가 auth.users에 존재하는지 확인
SELECT
    'auth.users 사용자 확인' as check_type,
    email,
    created_at,
    email_confirmed_at
FROM auth.users
WHERE email = 'nalriblus@naver.com';

-- 2. profiles 테이블에서 nalriblus@naver.com 사용자 프로필 확인
SELECT
    'profiles 테이블 확인' as check_type,
    email,
    role,
    created_at
FROM public.profiles
WHERE email = 'nalriblus@naver.com';

-- 3. nalriblus@naver.com 사용자의 프로필이 없는 경우 생성
-- auth.users에서 사용자 ID를 가져와서 프로필 생성
INSERT INTO public.profiles (id, email, full_name, role)
SELECT
    u.id,
    u.email,
    COALESCE(u.raw_user_meta_data->>'full_name', 'nalriblus'),
    'admin'
FROM auth.users u
WHERE u.email = 'nalriblus@naver.com'
    AND NOT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = u.id
    );

-- 4. 이미 프로필이 있는 경우 관리자 권한으로 업데이트
UPDATE public.profiles
SET
    role = 'admin',
    updated_at = NOW()
WHERE email = 'nalriblus@naver.com';

-- 5. 결과 확인
SELECT
    '✅ nalriblus@naver.com 사용자 관리자 설정 완료!' as message,
    email,
    full_name,
    role,
    CASE
        WHEN role = 'admin' THEN '✅ 관리자 권한 부여됨'
        ELSE '❌ 관리자 권한 없음'
    END as admin_status,
    created_at,
    updated_at
FROM public.profiles
WHERE email = 'nalriblus@naver.com';

-- 6. 전체 관리자 목록 확인
SELECT
    '전체 관리자 사용자 목록' as list_type,
    email,
    full_name,
    role,
    created_at
FROM public.profiles
WHERE role = 'admin'
ORDER BY created_at;

-- 7. auth.users와 profiles 테이블 동기화 확인
SELECT
    'auth.users와 profiles 동기화 확인' as sync_check,
    u.email as auth_email,
    p.email as profile_email,
    p.role,
    CASE
        WHEN p.id IS NULL THEN '❌ 프로필 없음'
        WHEN p.role = 'admin' THEN '✅ 관리자'
        ELSE '👤 일반 사용자'
    END as status
FROM auth.users u
LEFT JOIN public.profiles p ON u.id = p.id
WHERE u.email IN ('nalriblus@naver.com', 'moakim175@gmail.com')
ORDER BY u.email;