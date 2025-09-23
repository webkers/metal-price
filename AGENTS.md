# AGENTS.md

이 파일은 이 저장소에서 동작하는 코딩 에이전트(예: Codex, Claude 등)를 위한 작업 가이드입니다. 수정/추가 작업 시 본 문서를 우선 참고하세요. CLAUDE.md의 지침과 일치하도록 작성되었습니다.

## 언어 정책
- 모든 답변과 진행 과정을 한국어로 작성합니다. (CLAUDE.md와 동일)

## 프로젝트 개요
- 프레임워크: SvelteKit (Svelte 5, Runes API)
- 빌드: Vite
- 스타일: Tailwind CSS v4 + DaisyUI (CSS 기반 설정, tailwind.config.js 없음)
- 인증/DB/스토리지: Supabase (RLS 적용)
- 어댑터: `@sveltejs/adapter-vercel` (배포 대상: Vercel, `vercel.json`의 `regions: ["icn1"]`)

## 실행/빌드 명령
- 개발 서버: `npm run dev`
- 프로덕션 빌드: `npm run build`
- 프리뷰: `npm run preview`
- SvelteKit 타입 동기화: `npm run prepare`

## 소스 구조
- `src/routes/` 파일 기반 라우팅
  - 서버 로드/액션: `+page.server.js`, 레이아웃 서버 훅: `+layout.server.js`
  - 클라이언트 컴포넌트/페이지: `+page.svelte`, 레이아웃: `+layout.svelte`
- `src/lib/`
  - `components/`: UI 컴포넌트 (예: `PriceCalculator.svelte`)
  - `stores/`: Svelte 스토어 (예: `stores/auth.js`)
  - `supabase.js`: SSR/브라우저 클라이언트 생성 및 세션 유틸
- `supabase/migrations/`: SQL 스키마/정책/트리거/버킷 생성 등
- `migrations/`: 과거/보조 SQL 스크립트(참고용). 신규 작업은 `supabase/migrations/`를 사용하세요.
- `static/`: 정적 자산
- 최상위 문서: `README.md`, `CLAUDE.md`, `SUPABASE_SETUP.md`, `DASHBOARD_GUIDE.md`, `TROUBLESHOOTING.md`

## Svelte 5(Runes) 컨벤션
- Svelte 5 문법 사용: `$props()`, `$state`, `$derived`, `$effect`, `{@render ...}`
- 서버 전용 로직은 `+page.server.js`/`+layout.server.js`에 배치합니다.
- 클라이언트 전용 로직은 `browser` 가드 또는 브라우저 클라이언트 존재 체크로 보호합니다.
  - 예: `if (supabase) { ... }`, `import { browser } from '$app/environment'`

## Supabase 사용 규칙 (SSR/클라이언트)
- 서버: `src/lib/supabase.js`의 `createSupabaseServerClient(event)` 사용 후 `event.locals.supabase`로 접근합니다.
  - `src/hooks.server.js`에서 세션(`locals.session`, `locals.user`)과 프로필(`locals.profile`)을 설정합니다.
  - 서버 로드/액션에서 관리자 보호가 필요한 경우 `locals.user`와 `locals.profile.role === 'admin'`을 검사하여 `redirect` 또는 `fail` 처리합니다.
- 클라이언트: `supabase`(브라우저 클라이언트)가 `null`일 수 있으므로 존재 체크 후 사용합니다.
  - 인증 스토어 초기화는 최상위 레이아웃(`src/routes/+layout.svelte`)에서 `auth.initialize()`를 호출합니다.
  - 토큰 자동 갱신/가시성 이벤트 핸들링은 `src/lib/stores/auth.js`의 헬퍼를 재사용합니다. 중복 구현 금지.

## 인증 스토어(auth) 패턴
- 파일: `src/lib/stores/auth.js`
- 상태: `{ user, profile, loading, error }`
- 파생 스토어: `user`, `profile`, `isAuthenticated`, `isAdmin`, `isLoading`
- 주요 API: `initialize()`, `signIn()`, `signUp()`, `signOut()`, `refreshSession()`, `checkAndRefreshToken()` 등
- 새 코드에서 인증/프로필 접근이 필요하면 위 스토어와 `locals` 값을 사용하고, 별도 전역 상태를 추가하지 않습니다.

## 스타일/디자인 가이드
- Tailwind v4 + DaisyUI. Tailwind 설정은 `src/app.css`에서 `@import "tailwindcss"; @plugin "daisyui";`로 처리합니다.
- `tailwind.config.js`를 새로 추가하지 않습니다. 색상/테마 커스터마이즈는 CSS `@theme` 변수로 확장합니다.
- 기존 Notion 스타일 변수(`--color-notion-*`)와 유틸 클래스를 재사용합니다.

## 라우트/서버 액션 컨벤션
- 입력 검증: `zod` 스키마 사용. 실패 시 `fail(status, { ... })`로 오류/반환값 구성.
- 보안: 관리자 전용 라우트는 서버에서 권한 확인 후 `redirect(303, '/login?error=unauthorized')` 또는 `fail(403, ...)` 처리.
- 데이터 접근: Supabase 쿼리 사용. RLS 정책을 전제로 하며, 정책에 맞는 select/insert/update/delete만 수행.
- 로깅: 민감 데이터 노출 금지. 개발 로그는 콘솔에만 남기고, 사용자-facing 메시지는 일반화합니다.

## 데이터베이스/마이그레이션
- 위치: `supabase/migrations/` 아래에 신규 SQL 파일 추가.
- 원칙:
  - 가능하면 idempotent: `IF NOT EXISTS`, `ON CONFLICT DO NOTHING` 활용.
  - RLS 활성화와 정책 포함. 관리자/일반 사용자 정책을 명확히 구분.
  - 트리거/함수는 `SECURITY DEFINER` 필요 여부를 신중히 검토.
  - Storage 버킷/정책은 필요한 범위만 허용.
- 적용: 로컬에서 작성 후 Supabase Dashboard의 SQL Editor로 적용합니다. (자동 적용 스크립트 없음)
- 테이블/컬럼 네이밍: snake_case, 명확한 의미. JS 코드에서는 camelCase 사용.

## 환경 변수/비밀정보
- 클라이언트에 노출 가능한 값은 `PUBLIC_` 접두사 사용 (`PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`).
- 비밀정보는 서버 환경 변수에만 두고 커밋 금지. `.env.example` 갱신 권장.

## 테스트/검증
- Playwright 설정: `playwright.config.js` (웹 서버 `npm run dev` 기반)
- ad-hoc 스크립트: `screenshot-test.js`, `test_*.js` 등은 수동 실행용입니다.
  - 예) `node screenshot-test.js` (로컬 서버 실행 후)
- MCP 연동: `.mcp.json`에 `playwright` 및 `supabase` MCP 서버가 정의되어 있음.
  - 브라우저 상호작용/스크린샷, Supabase 리소스 조회 등에 활용할 수 있습니다.

## 코드 스타일/패치 지침
- 기존 스타일 유지: 자바스크립트(ESM) + Svelte 5. 불필요한 리팩터링/파일명 변경 금지.
- 들여쓰기 2스페이스, 세미콜론/따옴표 등은 기존 파일 관례를 따릅니다.
- 변경은 최소 범위로, 관련 문서(README/CLAUDE.md/이 파일) 업데이트 포함.
- 대규모 변경 전에는 단계를 쪼개고 각 단계가 동작 가능하도록 합니다.

## 기능 추가 체크리스트
- 라우트 추가: `src/routes/.../+page.svelte`와 필요한 경우 `+page.server.js` 동시 생성
  - 권한 확인(필요 시), `zod` 검증, 오류 처리(`fail`) 포함
- 서버에서 필요한 데이터는 `load`로 공급하고, 클라이언트에서는 안전한 파생 상태로 처리
- Supabase 스키마 변경 시: 새 마이그레이션 SQL 추가 + RLS 정책 검토
- UI: Tailwind v4 유틸과 DaisyUI 컴포넌트로 구성, 기존 테마 변수 활용
- 테스트: 중요한 흐름은 Playwright로 수동 검증(또는 `@playwright/test` 디렉토리 생성하여 정식 테스트로 이관)

## 문서 우선순위
1) 이 `AGENTS.md`
2) `CLAUDE.md` (특히 한국어 응답 원칙, 스택/구조 설명)
3) `README.md`, `SUPABASE_SETUP.md`, 기타 안내 문서

충돌 시 이 파일의 지침을 우선 적용하되, CLAUDE.md의 의도(언어/스택 전반)는 유지하세요.

