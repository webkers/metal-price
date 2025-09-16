# Metal Price - 고철 중량 견적 프로그램

SvelteKit, Supabase, Tailwind CSS, DaisyUI를 활용한 고철 견적 산출 웹 애플리케이션입니다.

## 기술 스택

- **Frontend**: SvelteKit (Svelte 5), Tailwind CSS v4, DaisyUI
- **Backend**: Supabase (PostgreSQL, Auth, Storage)
- **Build Tool**: Vite

## 초기 설정

### 1. 의존성 설치
```sh
npm install
```

### 2. 환경 변수 설정
`.env` 파일을 생성하고 Supabase 설정을 추가하세요:

```env
PUBLIC_SUPABASE_URL=your_supabase_url
PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

### 3. 데이터베이스 설정
Supabase Dashboard → SQL Editor에서 다음 마이그레이션 파일들을 순서대로 실행하세요:

1. `migrations/002_create_profile_trigger.sql` - 사용자 프로필 자동 생성 트리거
2. `migrations/003_create_existing_user_profiles.sql` - 기존 사용자 프로필 생성

## Developing

Once you've created a project and installed dependencies with `npm install` (or `pnpm install` or `yarn`), start a development server:

```sh
npm run dev

# or start the server and open the app in a new browser tab
npm run dev -- --open
```

## Building

To create a production version of your app:

```sh
npm run build
```

You can preview the production build with `npm run preview`.

> To deploy your app, you may need to install an [adapter](https://svelte.dev/docs/kit/adapters) for your target environment.
