-- =============================================
-- Metal Price 사용자 인증 시스템 SQL 스키마
-- =============================================
-- 작성일: 2024-01-15
-- 설명: Supabase Auth와 연동되는 사용자 프로필 및 권한 관리 시스템
-- =============================================

-- 1. 사용자 프로필 테이블 생성
-- auth.users와 1:1 관계를 가지는 public.profiles 테이블
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT,
  username TEXT UNIQUE,
  avatar_url TEXT,
  role TEXT DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  phone TEXT,
  company TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  CONSTRAINT username_length CHECK (char_length(username) >= 3),
  CONSTRAINT valid_phone CHECK (phone ~ '^\+?[0-9\-\s]+$' OR phone IS NULL)
);

-- 2. 프로필 테이블 인덱스 생성
CREATE INDEX IF NOT EXISTS profiles_username_idx ON public.profiles(username);
CREATE INDEX IF NOT EXISTS profiles_role_idx ON public.profiles(role);
CREATE INDEX IF NOT EXISTS profiles_email_idx ON public.profiles(email);

-- 3. RLS (Row Level Security) 활성화
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- 4. RLS 정책 설정
-- 4.1 모든 사용자가 프로필을 조회할 수 있음 (공개 프로필)
CREATE POLICY "Public profiles are viewable by everyone"
  ON public.profiles
  FOR SELECT
  USING (true);

-- 4.2 사용자는 자신의 프로필만 생성할 수 있음
CREATE POLICY "Users can insert their own profile"
  ON public.profiles
  FOR INSERT
  WITH CHECK (auth.uid() = id);

-- 4.3 사용자는 자신의 프로필만 수정할 수 있음
CREATE POLICY "Users can update own profile"
  ON public.profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 4.4 사용자는 자신의 프로필만 삭제할 수 있음 (회원 탈퇴)
CREATE POLICY "Users can delete own profile"
  ON public.profiles
  FOR DELETE
  USING (auth.uid() = id);

-- 5. 관리자 권한 정책
-- 관리자는 모든 프로필을 수정할 수 있음
CREATE POLICY "Admins can update any profile"
  ON public.profiles
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
      AND role = 'admin'
    )
  );

-- 6. 트리거 함수: 새 사용자 등록 시 자동으로 프로필 생성
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    role
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', ''),
    COALESCE(NEW.raw_user_meta_data->>'role', 'user')
  );
  RETURN NEW;
END;
$$;

-- 7. auth.users 테이블에 트리거 연결
CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 8. 프로필 업데이트 시 updated_at 자동 갱신
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 9. 사용자 삭제 함수 (회원 탈퇴)
CREATE OR REPLACE FUNCTION public.delete_user()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- 현재 사용자의 프로필 삭제 (CASCADE로 auth.users도 삭제됨)
  DELETE FROM auth.users WHERE id = auth.uid();
END;
$$;

-- 10. 관리자 확인 함수
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
    AND role = 'admin'
  );
END;
$$;

-- 11. Storage 버킷 생성 (프로필 이미지용)
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- 12. Storage 접근 정책
-- 12.1 모든 사용자가 아바타 이미지를 볼 수 있음
CREATE POLICY "Avatar images are publicly accessible"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'avatars');

-- 12.2 인증된 사용자는 아바타를 업로드할 수 있음
CREATE POLICY "Users can upload avatars"
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'avatars'
    AND auth.uid() IS NOT NULL
  );

-- 12.3 사용자는 자신의 아바타만 수정할 수 있음
CREATE POLICY "Users can update own avatar"
  ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'avatars'
    AND owner = auth.uid()
  )
  WITH CHECK (bucket_id = 'avatars');

-- 12.4 사용자는 자신의 아바타만 삭제할 수 있음
CREATE POLICY "Users can delete own avatar"
  ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'avatars'
    AND owner = auth.uid()
  );

-- 13. 감사 로그 테이블 (선택사항)
CREATE TABLE IF NOT EXISTS public.auth_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  details JSONB,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 감사 로그 인덱스
CREATE INDEX IF NOT EXISTS auth_logs_user_id_idx ON public.auth_logs(user_id);
CREATE INDEX IF NOT EXISTS auth_logs_action_idx ON public.auth_logs(action);
CREATE INDEX IF NOT EXISTS auth_logs_created_at_idx ON public.auth_logs(created_at DESC);

-- RLS 활성화
ALTER TABLE public.auth_logs ENABLE ROW LEVEL SECURITY;

-- 관리자만 로그를 볼 수 있음
CREATE POLICY "Only admins can view logs"
  ON public.auth_logs
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
      AND role = 'admin'
    )
  );

-- =============================================
-- 초기 관리자 계정 생성 (선택사항)
-- 주의: 실제 운영 환경에서는 이 부분을 제거하고
-- Supabase 대시보드에서 직접 생성하세요
-- =============================================
-- INSERT INTO auth.users (
--   id,
--   email,
--   encrypted_password,
--   email_confirmed_at,
--   raw_user_meta_data
-- ) VALUES (
--   gen_random_uuid(),
--   'admin@metalPrice.com',
--   crypt('your-secure-password', gen_salt('bf')),
--   NOW(),
--   '{"full_name": "시스템 관리자", "role": "admin"}'::jsonb
-- );

-- =============================================
-- 설치 완료 메시지
-- =============================================
DO $$
BEGIN
  RAISE NOTICE '✅ Metal Price 인증 시스템 스키마가 성공적으로 생성되었습니다.';
  RAISE NOTICE '📝 다음 단계:';
  RAISE NOTICE '1. Supabase 대시보드에서 관리자 계정을 생성하세요';
  RAISE NOTICE '2. 환경 변수를 설정하세요 (SUPABASE_URL, SUPABASE_ANON_KEY)';
  RAISE NOTICE '3. 클라이언트 코드를 구현하세요';
END $$;