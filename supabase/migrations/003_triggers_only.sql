-- =============================================
-- Metal Price 트리거만 추가 (최종 안전 버전)
-- =============================================
-- 작성일: 2025-09-15
-- 설명: 누락된 트리거만 안전하게 추가 (Storage 정책 제외)
-- =============================================

-- 1. updated_at 자동 업데이트 함수 생성 (이미 있으면 교체)
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 2. profiles 테이블의 updated_at 자동 업데이트 트리거 (안전하게 추가)
DROP TRIGGER IF EXISTS profiles_updated_at_trigger ON public.profiles;
CREATE TRIGGER profiles_updated_at_trigger
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION handle_updated_at();

-- 3. 신규 사용자 자동 프로필 생성 트리거 (안전하게 추가)
-- 먼저 기존 트리거 제거 (있다면)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

-- 새로운 트리거 생성
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. 완료 메시지
SELECT 'Metal Price 인증 시스템 트리거가 성공적으로 추가되었습니다!' as message;

-- 5. 추가된 트리거 확인
SELECT
    trigger_name,
    event_object_table,
    action_statement
FROM information_schema.triggers
WHERE event_object_table IN ('profiles', 'users')
   AND trigger_schema IN ('public', 'auth')
ORDER BY event_object_table, trigger_name;