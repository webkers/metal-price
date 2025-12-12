# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 중요: 언어 설정
**모든 답변과 진행 과정은 한글로 작성해주세요.**

## 프로젝트 개요

고철 중량 견적 산출 웹 애플리케이션. 관리자가 금속 단가와 고철 품목을 등록하고, 사용자가 견적을 계산할 수 있습니다.

## 개발 명령어

```bash
npm run dev          # 개발 서버 (http://localhost:5173)
npm run build        # 프로덕션 빌드
npm run preview      # 프로덕션 빌드 미리보기
npm run prepare      # SvelteKit 타입 동기화

# 테스트 (Playwright)
npm run test         # 전체 테스트 실행
npm run test:ui      # UI 모드로 테스트
npm run test:debug   # 디버그 모드로 테스트
```

## 기술 스택

- **SvelteKit** with Svelte 5 Runes (`$props()`, `$state`, `$derived`, `$effect`, `{@render}`)
- **Tailwind CSS v4** + **DaisyUI** (CSS 기반 설정, `tailwind.config.js` 없음)
- **Supabase** (PostgreSQL, Auth, Storage, RLS)
- **Vite** + `@sveltejs/adapter-vercel`
- **Zod** 입력 검증

## 핵심 아키텍처

### 인증 흐름
```
hooks.server.js → createSupabaseServerClient() → event.locals.{supabase, session, user, profile}
     ↓
+layout.server.js → locals.user, locals.profile을 클라이언트에 노출
     ↓
+layout.svelte → auth.initialize() 호출 (최상위에서 한 번만)
     ↓
$lib/stores/auth.js → 클라이언트 인증 상태 관리
```

- **서버 클라이언트**: `createSupabaseServerClient(event)` → `event.locals.supabase`
- **브라우저 클라이언트**: `$lib/supabase.js`의 `supabase` (null일 수 있음)
- **인증 스토어**: `$lib/stores/auth.js` - `initialize`, `signIn`, `signOut`, `refreshSession` 등

### Admin 보호
`src/routes/admin/+layout.server.js`에서:
1. `locals.user` 확인
2. `locals.profile.role === 'admin'` 검증
3. 실패 시 `redirect(303, '/login?error=unauthorized')`

### 라우트 구조
```
src/routes/
├── +layout.svelte            # 전역 레이아웃, auth.initialize()
├── +layout.server.js         # user, profile 노출
├── (public)/                 # 공개 페이지 그룹
│   ├── +page.svelte          # 메인 (견적 계산)
│   ├── about/
│   └── items/                # 품목 조회
├── admin/                    # 관리자 영역 (보호됨)
│   ├── +layout.server.js     # 권한 검증
│   ├── prices/               # 금속 단가 관리
│   ├── items/                # 품목 관리
│   ├── categories/           # 카테고리 관리
│   ├── incoming/             # 입고 관리
│   │   ├── new/              # 신규 입고 등록
│   │   └── [id]/             # 입고 수정
│   └── settings/
├── login/
├── profile/
└── auth/callback/            # OAuth 콜백
```

### 주요 컴포넌트
- `$lib/components/PriceCalculator.svelte` - 견적 계산기
- `$lib/components/RatioCalculator.svelte` - 비율 계산기
- `$lib/components/admin/` - 관리자 UI 컴포넌트

## 데이터베이스

### 스키마
- `profiles` - 사용자 프로필 (role: 'admin' | 'user')
- `metal_prices` - 금속 단가
- `items` - 고철 품목 (composition: JSONB)
- `categories` - 품목 카테고리
- `incoming_items` - 입고 기록

### 마이그레이션
`supabase/migrations/` 폴더에 SQL 파일로 관리. Supabase Dashboard SQL Editor에서 실행.

## 개발 규칙

### Svelte 5 패턴
```svelte
<script>
  let { data } = $props();           // props 받기
  let count = $state(0);             // 반응성 상태
  let double = $derived(count * 2);  // 파생 값
  $effect(() => { /* 사이드 이펙트 */ });
</script>

{@render children?.()}  <!-- 슬롯 대체 -->
```

### 서버 로직
- `+page.server.js`, `+layout.server.js`에 배치
- `zod`로 입력 검증, 실패 시 `fail(status, payload)` 반환
- RLS 정책을 전제로 Supabase 쿼리 작성

### 클라이언트 로직
- `import { browser } from '$app/environment'`로 브라우저 가드
- `supabase`가 `null`일 수 있음을 항상 고려
- 인증 관련은 `$lib/stores/auth.js` API 재사용

### 스타일링
- Tailwind v4 + DaisyUI 사용
- `tailwind.config.js` 신설 금지 (CSS `@theme` 확장 사용)
- 테마 변수: `--color-notion-*`

## 환경 변수

```env
PUBLIC_SUPABASE_URL=your_supabase_url
PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

`PUBLIC_` 접두사만 클라이언트 노출 가능. 비밀은 서버 전용.
