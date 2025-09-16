-- =============================================
-- Metal Price 누락된 트리거 추가 (안전 버전)
-- =============================================
-- 작성일: 2025-09-15
-- 설명: 이미 존재하는 데이터베이스에 누락된 트리거만 안전하게 추가
-- =============================================

-- 1. updated_at 자동 업데이트 함수 생성 (이미 있으면 무시)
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

-- 4. Storage 정책 확인 및 추가 (avatars 버킷용)
-- 기존 정책이 있는지 확인하고 없으면 생성
DO $$
BEGIN
  -- avatars 버킷에 대한 SELECT 정책
  IF NOT EXISTS (
    SELECT 1 FROM storage.policies
    WHERE bucket_id = 'avatars' AND name = 'Avatar images are publicly accessible'
  ) THEN
    INSERT INTO storage.policies (id, bucket_id, name, definition, check_expression)
    VALUES (
      gen_random_uuid(),
      'avatars',
      'Avatar images are publicly accessible',
      '(bucket_id = ''avatars''::text)',
      '(bucket_id = ''avatars''::text)'
    );
  END IF;

  -- avatars 버킷에 대한 INSERT 정책
  IF NOT EXISTS (
    SELECT 1 FROM storage.policies
    WHERE bucket_id = 'avatars' AND name = 'Anyone can upload an avatar'
  ) THEN
    INSERT INTO storage.policies (id, bucket_id, name, definition, check_expression)
    VALUES (
      gen_random_uuid(),
      'avatars',
      'Anyone can upload an avatar',
      'true',
      'true'
    );
  END IF;

  -- avatars 버킷에 대한 UPDATE 정책
  IF NOT EXISTS (
    SELECT 1 FROM storage.policies
    WHERE bucket_id = 'avatars' AND name = 'Anyone can update an avatar'
  ) THEN
    INSERT INTO storage.policies (id, bucket_id, name, definition, check_expression)
    VALUES (
      gen_random_uuid(),
      'avatars',
      'Anyone can update an avatar',
      'true',
      'true'
    );
  END IF;

  -- avatars 버킷에 대한 DELETE 정책
  IF NOT EXISTS (
    SELECT 1 FROM storage.policies
    WHERE bucket_id = 'avatars' AND name = 'Anyone can delete an avatar'
  ) THEN
    INSERT INTO storage.policies (id, bucket_id, name, definition, check_expression)
    VALUES (
      gen_random_uuid(),
      'avatars',
      'Anyone can delete an avatar',
      'true',
      'true'
    );
  END IF;
END $$;

-- 5. 완료 메시지
SELECT 'Metal Price 인증 시스템 누락 구성요소가 성공적으로 추가되었습니다!' as message;