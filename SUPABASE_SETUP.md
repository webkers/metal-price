# Supabase 인증 시스템 설정 가이드

이 가이드는 Metal Price 프로젝트의 Supabase 인증 시스템을 설정하는 방법을 설명합니다.

## 📋 설정 단계

### 1. Supabase 프로젝트 생성
1. [Supabase Dashboard](https://supabase.com/dashboard)에 접속
2. "New Project" 클릭
3. 프로젝트 이름: `metal-price`
4. 데이터베이스 비밀번호 설정
5. 리전 선택 (ap-northeast-1 권장)

### 2. SQL 스키마 실행
Supabase Dashboard의 SQL Editor에서 다음 파일을 실행하세요:

```sql
-- 파일 위치: /supabase/migrations/001_user_profiles.sql
-- SQL Editor에서 파일 내용을 복사하여 실행
```

**실행할 SQL 스키마 포함사항:**
- ✅ `profiles` 테이블 생성
- ✅ Row Level Security (RLS) 정책 설정
- ✅ 사용자 등록 시 자동 프로필 생성 트리거
- ✅ `avatars` Storage 버킷 생성
- ✅ Storage 접근 정책 설정
- ✅ 관리자 권한 및 보안 함수
- ✅ 감사 로그 테이블 (선택사항)

### 3. 환경 변수 설정
`.env` 파일의 환경 변수를 업데이트하세요:

```env
PUBLIC_SUPABASE_URL=your_supabase_project_url
PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

**API Keys 확인 방법:**
1. Supabase Dashboard → Settings → API
2. Project URL과 `anon` `public` key 복사

### 4. Authentication 설정

#### 4.1 URL Configuration
**Authentication → URL Configuration**에서:
- **Site URL**: `http://localhost:5173` (개발), `https://yourdomain.com` (운영)
- **Redirect URLs**:
  - `http://localhost:5173/auth/callback`
  - `https://yourdomain.com/auth/callback`

#### 4.2 Email Templates (선택사항)
**Authentication → Email Templates**에서 한글 이메일 템플릿 설정

#### 4.3 Social Providers (선택사항)
**Authentication → Providers**에서 Google, GitHub 등 소셜 로그인 설정

### 5. 초기 관리자 계정 생성

#### 방법 1: Supabase Dashboard (권장)
1. **Authentication → Users** 페이지 이동
2. "Add user" 클릭
3. 이메일과 비밀번호 입력
4. User Metadata에 다음 추가:
```json
{
  "full_name": "시스템 관리자",
  "role": "admin"
}
```

#### 방법 2: SQL로 직접 생성
```sql
-- SQL Editor에서 실행
INSERT INTO auth.users (
  id,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_user_meta_data,
  role
) VALUES (
  gen_random_uuid(),
  'admin@metalPrice.com',
  crypt('your-secure-password', gen_salt('bf')),
  NOW(),
  '{"full_name": "시스템 관리자", "role": "admin"}'::jsonb,
  'authenticated'
);
```

### 6. RLS 정책 테스트
생성된 정책이 올바르게 작동하는지 확인:

```sql
-- 현재 사용자 확인
SELECT auth.uid();

-- 프로필 조회 테스트
SELECT * FROM profiles WHERE id = auth.uid();

-- 관리자 권한 확인
SELECT public.is_admin();
```

## 🔒 보안 설정

### Row Level Security (RLS) 정책
- ✅ 사용자는 자신의 프로필만 수정 가능
- ✅ 모든 프로필은 공개적으로 조회 가능
- ✅ 관리자는 모든 프로필 수정 가능
- ✅ Storage는 소유자만 수정/삭제 가능

### Storage 정책
- ✅ 아바타 이미지는 공개적으로 접근 가능
- ✅ 인증된 사용자만 업로드 가능
- ✅ 소유자만 수정/삭제 가능

## 🧪 테스트 방법

### 1. 개발 서버 실행
```bash
npm run dev
```

### 2. 기능 테스트
1. **회원가입**: `http://localhost:5173/login`에서 새 계정 생성
2. **이메일 인증**: 이메일 확인 후 계정 활성화
3. **로그인**: 생성된 계정으로 로그인
4. **관리자 접근**: 관리자 계정으로 `/admin` 접근
5. **프로필 수정**: `/profile`에서 프로필 정보 수정
6. **아바타 업로드**: 프로필 사진 업로드 테스트

### 3. Database 확인
Supabase Dashboard에서 다음 테이블 확인:
- `auth.users`: 사용자 계정 정보
- `public.profiles`: 프로필 정보
- `storage.objects`: 업로드된 아바타 이미지

## 📁 프로젝트 구조

```
src/
├── lib/
│   ├── supabase.js              # Supabase 클라이언트 설정
│   ├── stores/
│   │   └── auth.js              # 인증 상태 관리
│   └── components/
│       └── auth/
│           ├── LoginForm.svelte      # 로그인/회원가입 폼
│           └── ProfileSettings.svelte # 프로필 설정
├── routes/
│   ├── +layout.svelte           # 전역 레이아웃
│   ├── +layout.server.js        # 서버 사이드 데이터 로드
│   ├── login/
│   │   └── +page.svelte         # 로그인 페이지
│   ├── profile/
│   │   └── +page.svelte         # 프로필 설정 페이지
│   └── auth/
│       └── callback/
│           └── +page.server.js  # OAuth 콜백 처리
├── hooks.server.js              # 서버 사이드 미들웨어
└── app.d.ts                     # TypeScript 타입 정의
```

## 🚀 배포 전 체크리스트

- [ ] 운영 환경 Supabase URL과 키로 업데이트
- [ ] Site URL을 운영 도메인으로 변경
- [ ] Redirect URLs에 운영 도메인 추가
- [ ] 소셜 로그인 설정 (사용 시)
- [ ] 이메일 템플릿 한글화
- [ ] 초기 관리자 계정 생성
- [ ] RLS 정책 테스트 완료
- [ ] 모든 인증 플로우 테스트 완료

## ❓ 트러블슈팅

### 자주 발생하는 오류

**1. "Invalid JWT" 오류**
- 환경 변수가 올바르게 설정되었는지 확인
- 개발 서버 재시작

**2. RLS 정책 오류**
- SQL 스키마가 완전히 실행되었는지 확인
- 사용자 프로필이 올바르게 생성되었는지 확인

**3. 소셜 로그인 오류**
- Redirect URL이 올바르게 설정되었는지 확인
- 소셜 프로바이더 설정 확인

### 도움이 필요한 경우
- [Supabase 문서](https://supabase.com/docs)
- [SvelteKit 문서](https://kit.svelte.dev/docs)
- [GitHub Issues](https://github.com/your-repo/issues)

---

✅ **설정 완료!** 이제 Metal Price 프로젝트에서 완전한 사용자 인증 시스템을 사용할 수 있습니다.