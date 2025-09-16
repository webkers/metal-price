# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 중요: 언어 설정
**모든 답변과 진행 과정은 한글로 작성해주세요.**

## Project Overview

Metal Price is a SvelteKit application using Svelte 5 with Tailwind CSS (v4) and DaisyUI for styling. The project uses Vite as the build tool with the new @tailwindcss/vite plugin for CSS processing.

## Development Commands

```bash
# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview

# Sync SvelteKit types
npm run prepare
```

## Architecture & Technology Stack

### Core Framework
- **SvelteKit** with Svelte 5 (uses runes syntax: `$props()`, `@render`)
- **Vite** build tool with SvelteKit plugin
- **Tailwind CSS v4** with the new @tailwindcss/vite plugin (CSS-based configuration)
- **DaisyUI** component library loaded as Tailwind plugin

### Project Structure
- `/src/routes/` - SvelteKit file-based routing
- `/src/lib/` - Shared components and utilities
- `/src/app.html` - HTML template with SvelteKit placeholders
- `/src/app.css` - Main CSS file with Tailwind imports and DaisyUI plugin

### Key Configuration Files
- `vite.config.js` - Configures both Tailwind CSS and SvelteKit plugins
- `svelte.config.js` - Uses adapter-auto for deployment flexibility
- No separate `tailwind.config.js` - Tailwind v4 uses CSS-based configuration

## Important Notes

### Svelte 5 Syntax
This project uses Svelte 5 with the new runes API:
- Props are destructured using `$props()`
- Child content is rendered using `{@render children?.()}`
- Components should follow the new Svelte 5 patterns

### Tailwind CSS v4 Setup
The project uses Tailwind CSS v4's new approach:
- Configuration is done directly in CSS files using `@plugin` directives
- The Vite plugin handles processing without a separate config file
- DaisyUI is loaded as a plugin through `@plugin "daisyui"` in `app.css`

## 프로젝트 개요 및 목표

### 고철 중량 견적 프로그램
SvelteKit, Supabase, Tailwind CSS, DaisyUI 프레임워크를 활용한 고철 견적 산출 웹 애플리케이션입니다. 관리자가 금속별 단가를 수동으로 등록하고, 다양한 고철 품목을 등록하여 사용자가 손쉽게 견적을 확인할 수 있습니다.

## 주요 기능 및 요구사항

### 1. 관리자 기능

#### 금속 단가 관리
- 구리, 철, 동 등 다양한 금속의 kg당 단가를 수동으로 등록/수정/삭제
- 시가 변동에 따른 실시간 단가 조정 기능
- CRUD 인터페이스 제공

#### 상품(고철) 등록
- 고철 종류명 입력 (예: 폐전선, 폐PCB 등)
- 고철 종류 사진 업로드 기능
- 총 중량 설정
- 포함된 금속 종류 및 중량 설정 (예: 폐전선 1kg당 구리 0.7kg, 피복 0.3kg)

#### 상품 조회 및 수정
- 등록된 고철 품목 리스트 조회
- 각 품목 정보 수정/삭제 기능

### 2. 사용자 기능

#### 상품 조회 및 검색
- 고철 종류명으로 검색
- 고철 품목 목록 탐색 UI

#### 견적 산출
- 고철 품목 선택 및 중량(kg) 입력
- 자동 견적 금액 계산 및 표시
- 계산 공식: '고철 중량' × 'kg당 포함된 금속 중량' × '해당 금속 단가'

## 기술 스택 상세

### Backend: Supabase
- PostgreSQL 기반 BaaS(Backend-as-a-Service)
- 인증(Authentication) 시스템
- 데이터베이스 관리
- 이미지 스토리지(Storage)
- Row Level Security(RLS) 적용

### 데이터베이스 스키마 설계

> **중요**: Supabase 데이터베이스 수정이 필요한 경우, SQL 파일을 생성하여 제공합니다. 생성된 SQL 파일은 Supabase Dashboard의 SQL Editor에서 직접 실행하세요.

#### prices 테이블
```sql
- id: UUID (Primary Key)
- metal_name: TEXT (금속명)
- price_per_kg: DECIMAL (kg당 가격)
- updated_at: TIMESTAMP (가격 업데이트 시간)
- created_at: TIMESTAMP
```

#### items 테이블
```sql
- id: UUID (Primary Key)
- item_name: TEXT (고철 종류명)
- image_url: TEXT (이미지 URL)
- composition: JSONB (금속 종류 및 비율)
  예: {"copper": 0.7, "plastic": 0.3}
- created_at: TIMESTAMP
- updated_at: TIMESTAMP
```

### Supabase SQL 파일 관리
- 테이블 생성: `/supabase/migrations/create_tables.sql`
- RLS 정책: `/supabase/migrations/rls_policies.sql`
- 초기 데이터: `/supabase/migrations/seed_data.sql`
- 함수 및 트리거: `/supabase/migrations/functions.sql`

## 개발 로드맵

### Phase 1: 초기 설정
- SvelteKit 프로젝트 구조 설정
- Supabase 연동 및 환경 변수 설정
- Tailwind CSS v4 및 DaisyUI 설정

### Phase 2: 데이터베이스 구축
- Supabase 테이블 생성
- RLS 정책 설정
- Storage 버킷 생성 (이미지 업로드용)

### Phase 3: 관리자 기능 개발
- Supabase Auth를 활용한 관리자 인증 시스템
- 금속 단가 관리 페이지 (`/admin/prices`)
- 상품 등록/관리 페이지 (`/admin/items`)
- 이미지 업로드 기능 (Supabase Storage)

### Phase 4: 사용자 기능 개발
- 메인 페이지 UI (`/`)
- 고철 목록 조회 및 검색 기능
- 실시간 견적 계산 컴포넌트
- 반응형 디자인 적용

### Phase 5: 배포 및 최적화
- Vercel 또는 Netlify 배포
- 성능 최적화
- SEO 설정

## 보안 및 확장성 고려사항

### 보안
- 관리자 페이지 접근 제한 (인증 필수)
- Supabase RLS(Row Level Security) 적용
- 환경 변수를 통한 민감 정보 관리

### 확장성
- 금속 종류 동적 추가 가능한 구조
- 혼합물 견적 산출 기능 확장 가능
- 다국어 지원 고려한 구조

### 성능
- 이미지 최적화 및 lazy loading
- 데이터 캐싱 전략
- 서버 사이드 렌더링(SSR) 활용

## UI/UX 가이드라인

### 디자인 원칙
- 모바일 우선 반응형 디자인
- DaisyUI 컴포넌트 활용한 일관된 UI
- 직관적인 네비게이션 구조
- 접근성(Accessibility) 고려

### 주요 페이지 구조
```
/                    # 메인 페이지 (견적 계산)
/items               # 고철 목록 조회
/admin               # 관리자 대시보드
/admin/login         # 관리자 로그인
/admin/prices        # 금속 단가 관리
/admin/items         # 상품 관리
/admin/items/new     # 신규 상품 등록
/admin/items/[id]    # 상품 수정
```

## 컴포넌트 구조

### 주요 컴포넌트
- `MetalPriceForm.svelte`: 금속 단가 입력/수정 폼
- `ItemForm.svelte`: 고철 상품 등록/수정 폼
- `ItemCard.svelte`: 고철 상품 카드 컴포넌트
- `PriceCalculator.svelte`: 견적 계산기 컴포넌트
- `SearchBar.svelte`: 검색 바 컴포넌트
- `AdminLayout.svelte`: 관리자 페이지 레이아웃

## 환경 변수 설정

```env
PUBLIC_SUPABASE_URL=your_supabase_url
PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```