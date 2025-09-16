# 📊 관리자 대시보드 사용법

Metal Price 시스템의 관리자 대시보드 설계 사양 및 사용법입니다.

## 🎨 설계 개요

### 디자인 시스템
- **테마**: DaisyUI `business` 테마 (전문적이고 깔끔한 디자인)
- **폰트**: Inter + Noto Sans KR (한글 최적화)
- **색상**: 계층적 색상 시스템 (Primary/Secondary/Accent)
- **반응형**: 모바일 퍼스트 접근법

### 레이아웃 구조
```
┌─────────────────────────────────────────┐
│ 상단 네비게이션 바                         │
├─────────────┬───────────────────────────┤
│             │ 주요 지표 (4개 통계 카드)     │
│ 사이드바     ├───────────────────────────┤
│ 네비게이션   │ 빠른 실행 버튼들            │
│             ├───────────────────────────┤
│             │ 최근 활동 | 시스템 상태      │
└─────────────┴───────────────────────────┘
```

## 🧩 주요 컴포넌트

### 1. 메인 대시보드 (`AdminDashboard.svelte`)
- **역할**: 전체 레이아웃 및 데이터 조합
- **특징**: 반응형 drawer 레이아웃, 모바일 최적화

### 2. 지표 카드 (`MetricsCard.svelte`)
- **역할**: 주요 KPI 표시
- **특징**: 트렌드 표시, 색상 테마, 아이콘 지원

### 3. 활동 피드 (`ActivityFeed.svelte`)
- **역할**: 최근 시스템 활동 표시
- **특징**: 타입별 색상 구분, 시간 표시

### 4. 시스템 상태 (`SystemStatus.svelte`)
- **역할**: 시스템 헬스 모니터링
- **특징**: 실시간 상태, 주간 통계

## 📱 반응형 설계

### 데스크톱 (1024px+)
- 고정 사이드바 (256px 너비)
- 3열 그리드 레이아웃
- 전체 메트릭스 가로 배치

### 태블릿 (768px - 1023px)
- 접이식 사이드바
- 2열 그리드 레이아웃
- 메트릭스 부분 가로 배치

### 모바일 (< 768px)
- 오버레이 사이드바
- 1열 세로 레이아웃
- 메트릭스 세로 스택

## 🎨 테마 및 색상

### DaisyUI Business 테마
```css
/* 주요 색상 변수 */
--p: primary     /* 브랜드 메인 컬러 */
--s: secondary   /* 보조 액션 */
--a: accent      /* 하이라이트 */
--n: neutral     /* 중성 텍스트/배경 */
--b1: base-100   /* 메인 배경 */
--b2: base-200   /* 보조 배경 */
```

### 상태별 색상
- **성공**: `badge-success` (초록색)
- **경고**: `badge-warning` (노란색)
- **에러**: `badge-error` (빨간색)
- **정보**: `badge-info` (파란색)

## 🔧 커스터마이징

### 1. 메트릭스 추가/수정
```javascript
// AdminDashboard.svelte에서 수정
const dashboardMetrics = {
  totalMetals: 12,
  totalProducts: 45,
  lastUpdate: '2024-01-15 14:30',
  todayQuotes: 28,
  // 새로운 메트릭 추가
  newMetric: 100
};
```

### 2. 네비게이션 항목 수정
```javascript
const navItems = [
  { label: '대시보드', href: '/admin', icon: '📊', active: true },
  // 새 메뉴 항목 추가
  { label: '새 메뉴', href: '/admin/new', icon: '🆕', active: false }
];
```

### 3. 활동 타입 추가
```javascript
// ActivityFeed.svelte에서 수정
const getActivityStyle = (type) => {
  switch (type) {
    case 'newType':
      return {
        badge: 'badge-primary',
        icon: '🆕',
        bgColor: 'bg-primary/10'
      };
    // ... 기존 케이스들
  }
};
```

## 🚀 최적화 기능

### 성능 최적화
- **지연 로딩**: 큰 컴포넌트의 동적 임포트
- **이미지 최적화**: WebP 포맷, 반응형 이미지
- **번들 최적화**: Vite 빌드 최적화

### 사용자 경험
- **부드러운 애니메이션**: CSS 트랜지션 및 fadeIn 효과
- **로딩 상태**: 스켈레톤 UI 및 로딩 스피너
- **에러 처리**: 사용자 친화적 에러 메시지

### 접근성
- **키보드 탐색**: 모든 인터랙티브 요소 키보드 접근 가능
- **스크린 리더**: 적절한 ARIA 라벨 및 의미론적 HTML
- **색상 대비**: WCAG 2.1 AA 수준 준수

## 📊 데이터 연동

### Supabase 연동 예시
```javascript
import { createClient } from '@supabase/supabase-js';

// 실시간 메트릭스 업데이트
const fetchMetrics = async () => {
  const { data } = await supabase
    .from('dashboard_metrics')
    .select('*')
    .single();

  return data;
};

// 실시간 활동 피드
const subscribeToActivities = () => {
  return supabase
    .channel('activities')
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'activities' },
      (payload) => {
        // UI 업데이트
      }
    )
    .subscribe();
};
```

## 🛠️ 개발 및 배포

### 로컬 개발
```bash
npm run dev  # 개발 서버 시작
```

### 프로덕션 빌드
```bash
npm run build    # 프로덕션 빌드
npm run preview  # 빌드 결과 미리보기
```

### 환경 변수 설정
```env
PUBLIC_SUPABASE_URL=your_supabase_url
PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
```

## 📈 향후 개선 사항

### 단기 개선사항
- [ ] 다크/라이트 테마 토글
- [ ] 실시간 차트 추가
- [ ] 알림 시스템 구현
- [ ] 검색 기능 강화

### 장기 개선사항
- [ ] PWA 지원
- [ ] 오프라인 모드
- [ ] 고급 분석 대시보드
- [ ] 사용자별 커스터마이징