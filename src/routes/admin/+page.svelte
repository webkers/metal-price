<script>
	import MetricsCard from '$lib/components/admin/MetricsCard.svelte';
	import ActivityFeed from '$lib/components/admin/ActivityFeed.svelte';
	import SystemStatus from '$lib/components/admin/SystemStatus.svelte';

	// Mock data
	const metrics = [
		{
			title: '총 상품 수',
			value: '42',
			change: '+3',
			changeType: 'increase',
			description: '이번 달'
		},
		{
			title: '활성 금속 종류',
			value: '8',
			change: '+1',
			changeType: 'increase',
			description: '현재 등록됨'
		},
		{
			title: '평균 견적 요청',
			value: '127',
			change: '+12%',
			changeType: 'increase',
			description: '일일 평균'
		},
		{
			title: '시스템 상태',
			value: '정상',
			change: '99.9%',
			changeType: 'neutral',
			description: '가동률'
		}
	];

	const activities = [
		{
			id: 1,
			action: '새 금속 단가 업데이트',
			item: '구리 - ₩8,500/kg',
			timestamp: '2분 전',
			type: 'update'
		},
		{
			id: 2,
			action: '새 상품 등록',
			item: '폐전선 (대형)',
			timestamp: '15분 전',
			type: 'create'
		},
		{
			id: 3,
			action: '견적 요청 급증 알림',
			item: '알루미늄 관련 상품',
			timestamp: '1시간 전',
			type: 'alert'
		},
		{
			id: 4,
			action: '시스템 백업 완료',
			item: '데이터베이스 및 이미지',
			timestamp: '3시간 전',
			type: 'system'
		}
	];

	const systemStatus = {
		database: { status: 'online', responseTime: '12ms' },
		storage: { status: 'online', usage: '45%' },
		api: { status: 'online', requests: '1,247/hour' },
		cache: { status: 'online', hitRate: '94%' }
	};
</script>

<svelte:head>
	<title>관리자 대시보드 - Metal Price</title>
</svelte:head>

<div class="max-w-7xl">
	<!-- Header -->
	<div class="mb-8">
		<h1 class="text-2xl font-bold notion-text-primary mb-2">대시보드</h1>
		<p class="notion-text-secondary">시스템 현황과 주요 지표를 확인하세요.</p>
	</div>

	<!-- Metrics Grid -->
	<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
		{#each metrics as metric}
			<MetricsCard {metric} />
		{/each}
	</div>

	<!-- Main Content Grid -->
	<div class="grid grid-cols-1 lg:grid-cols-3 gap-8">
		<!-- Activity Feed -->
		<div class="lg:col-span-2">
			<div class="notion-card">
				<div class="flex items-center justify-between mb-6">
					<h2 class="text-lg font-semibold notion-text-primary">최근 활동</h2>
					<button class="notion-button-secondary text-sm">모든 활동 보기</button>
				</div>
				<ActivityFeed {activities} />
			</div>
		</div>

		<!-- System Status -->
		<div>
			<div class="notion-card">
				<div class="flex items-center justify-between mb-6">
					<h2 class="text-lg font-semibold notion-text-primary">시스템 상태</h2>
					<div class="w-3 h-3 bg-green-400 rounded-full"></div>
				</div>
				<SystemStatus status={systemStatus} />
			</div>

			<!-- Quick Actions -->
			<div class="notion-card mt-6">
				<h3 class="text-lg font-semibold notion-text-primary mb-4">빠른 작업</h3>
				<div class="space-y-3">
					<a href="/admin/items/new" class="block">
						<button class="notion-button w-full">새 상품 등록</button>
					</a>
					<a href="/admin/prices" class="block">
						<button class="notion-button-secondary w-full">단가 업데이트</button>
					</a>
					<button class="notion-button-secondary w-full">백업 실행</button>
				</div>
			</div>
		</div>
	</div>

	<!-- Recent Stats -->
	<div class="mt-8">
		<div class="notion-card">
			<h2 class="text-lg font-semibold notion-text-primary mb-6">주간 통계</h2>
			<div class="grid grid-cols-1 md:grid-cols-3 gap-6">
				<div class="text-center py-6">
					<div class="text-2xl font-bold notion-text-primary mb-1">326</div>
					<div class="notion-text-secondary text-sm">견적 요청</div>
					<div class="text-green-600 text-xs mt-1">+8% 증가</div>
				</div>
				<div class="text-center py-6">
					<div class="text-2xl font-bold notion-text-primary mb-1">12</div>
					<div class="notion-text-secondary text-sm">새 상품 등록</div>
					<div class="text-green-600 text-xs mt-1">+2 신규</div>
				</div>
				<div class="text-center py-6">
					<div class="text-2xl font-bold notion-text-primary mb-1">98.7%</div>
					<div class="notion-text-secondary text-sm">시스템 가동률</div>
					<div class="text-green-600 text-xs mt-1">안정적</div>
				</div>
			</div>
		</div>
	</div>
</div>