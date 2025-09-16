# 인증 시스템 문제 해결 가이드

## 문제: 406 오류 - 프로필을 가져올 수 없음

### 증상
```
Error: GET .../rest/v1/profiles?select=*&id=eq.[USER_ID] 406 (Not Acceptable)
Profile fetch error: {code: 'PGRST116', details: 'The result contains 0 rows', hint: null, message: 'Cannot coerce the result to a single JSON object'}
```

### 원인
사용자가 등록되었지만 해당하는 프로필이 `profiles` 테이블에 생성되지 않았습니다.

### 해결 방법

#### 1단계: 데이터베이스 트리거 설정
Supabase Dashboard → SQL Editor에서 다음 SQL을 실행하세요:

```sql
-- migrations/002_create_profile_trigger.sql 파일 내용 실행
```

#### 2단계: 기존 사용자 프로필 생성
Supabase Dashboard → SQL Editor에서 다음 SQL을 실행하세요:

```sql
-- migrations/003_create_existing_user_profiles.sql 파일 내용 실행
```

#### 3단계: 애플리케이션 재시작
개발 서버를 재시작하세요:

```bash
npm run dev
```

### 검증 방법

1. **데이터베이스 확인:**
   ```sql
   SELECT COUNT(*) FROM auth.users;
   SELECT COUNT(*) FROM public.profiles;
   ```
   두 개수가 일치해야 합니다.

2. **브라우저에서 테스트:**
   - 로그인 페이지에 접속
   - 기존 계정으로 로그인
   - 콘솔에서 "프로필이 없어서 생성합니다" 메시지 확인
   - 프로필이 자동으로 생성되는지 확인

### 추가 정보

- Auth 스토어는 이제 프로필이 없을 때 자동으로 생성합니다
- 새로운 사용자 등록 시 데이터베이스 트리거가 자동으로 프로필을 생성합니다
- RLS 정책이 올바르게 설정되어 있어 보안이 유지됩니다

### 로그 확인

개발자 도구 콘솔에서 다음과 같은 로그를 확인할 수 있습니다:
- "프로필이 없어서 생성합니다: [USER_ID]"
- "프로필이 성공적으로 생성되었습니다: [PROFILE_DATA]"

### 문제가 지속되는 경우

1. Supabase RLS 정책 확인
2. 환경 변수 확인 (.env 파일)
3. 네트워크 연결 상태 확인
4. Supabase 프로젝트 상태 확인