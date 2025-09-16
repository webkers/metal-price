-- =============================================
-- 관리자 사용자 설정
-- =============================================
-- 작성일: 2025-09-15
-- 설명: moakim175@gmail.com 사용자를 관리자로 설정
-- =============================================

-- 1. 사용자를 관리자 역할로 변경
UPDATE public.profiles
SET
    role = 'admin',
    updated_at = NOW()
WHERE email = 'moakim175@gmail.com';

-- 2. 변경 결과 확인
SELECT
    '사용자 역할이 성공적으로 변경되었습니다!' as message,
    email,
    full_name,
    role,
    updated_at
FROM public.profiles
WHERE email = 'moakim175@gmail.com';

-- 3. 모든 사용자 역할 현황 확인
SELECT
    email,
    full_name,
    role,
    CASE
        WHEN role = 'admin' THEN '✅ 관리자'
        ELSE '👤 일반 사용자'
    END as role_display,
    created_at,
    updated_at
FROM public.profiles
ORDER BY role DESC, created_at DESC;