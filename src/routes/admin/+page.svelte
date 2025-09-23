<script>
	import MetricsCard from '$lib/components/admin/MetricsCard.svelte';
	import ActivityFeed from '$lib/components/admin/ActivityFeed.svelte';
	import SystemStatus from '$lib/components/admin/SystemStatus.svelte';

	/** @type {import('./$types').PageData} */
	let { data } = $props();

	// 실시간 데이터에서 메트릭 구성
	const metrics = [
		{
			title: '총 상품 수',
			value: data.stats.total_items.toString(),
			change: data.stats.total_items > 0 ? '+' + Math.floor(data.stats.total_items * 0.1) : '0',
			changeType: 'increase',
			description: '현재 등록됨'
		},
		{
			title: '활성 금속 종류',
			value: data.stats.active_metals.toString(),
			change: data.stats.active_metals > 0 ? '+' + Math.floor(data.stats.active_metals * 0.2) : '0',
			changeType: 'increase',
			description: '현재 등록됨'
		},
		{
			title: '평균 상품 가치',
			value: data.stats.avg_item_value > 0 ? `₩${data.stats.avg_item_value.toLocaleString()}` : '₩0',
			change: data.stats.avg_item_value > 0 ? '+5%' : '0%',
			changeType: data.stats.avg_item_value > 0 ? 'increase' : 'neutral',
			description: 'kg당 평균'
		},
		{
			title: '시스템 상태',
			value: '정상',
			change: `${data.stats.system_uptime}%`,
			changeType: 'neutral',
			description: '가동률'
		}
	];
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
					<a href="/admin/items" class="notion-button-secondary text-sm">모든 상품 보기</a>
				</div>
				<ActivityFeed activities={data.activities} />
			</div>
		</div>

		<!-- System Status and Quick Actions -->
		<div>
			<div class="notion-card">
				<div class="flex items-center justify-between mb-6">
					<h2 class="text-lg font-semibold notion-text-primary">시스템 상태</h2>
					<div class="w-3 h-3 bg-green-400 rounded-full" title="모든 시스템 정상 작동 중"></div>
				</div>
				<SystemStatus status={data.systemStatus} />
			</div>

			<!-- Quick Actions -->
			<div class="notion-card mt-6">
				<h3 class="text-lg font-semibold notion-text-primary mb-4">빠른 작업</h3>
				<div class="space-y-3">
					<a href="/admin/items/new" class="block">
						<button class="notion-button w-full flex items-center justify-center gap-2">
							<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"></path>
							</svg>
							새 상품 등록
						</button>
					</a>
					<a href="/admin/prices" class="block">
						<button class="notion-button-secondary w-full flex items-center justify-center gap-2">
							<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1"></path>
							</svg>
							단가 업데이트
						</button>
					</a>
					<a href="/admin/items" class="block">
						<button class="notion-button-secondary w-full flex items-center justify-center gap-2">
							<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01"></path>
							</svg>
							상품 관리
						</button>
					</a>
				</div>
			</div>

			<!-- Data Summary -->
			<div class="notion-card mt-6">
				<h3 class="text-lg font-semibold notion-text-primary mb-4">데이터 요약</h3>
				<div class="space-y-4">
					<div class="flex justify-between items-center">
						<span class="notion-text-secondary">등록된 상품</span>
						<span class="font-semibold notion-text-primary">{data.stats.total_items}개</span>
					</div>
					<div class="flex justify-between items-center">
						<span class="notion-text-secondary">활성 금속 종류</span>
						<span class="font-semibold notion-text-primary">{data.stats.active_metals}개</span>
					</div>
					{#if data.stats.avg_item_value > 0}
						<div class="flex justify-between items-center">
							<span class="notion-text-secondary">평균 상품 가치</span>
							<span class="font-semibold notion-text-primary">₩{data.stats.avg_item_value.toLocaleString()}/kg</span>
						</div>
					{/if}
					<div class="flex justify-between items-center pt-2 border-t border-gray-200">
						<span class="notion-text-secondary">시스템 가동률</span>
						<span class="font-semibold text-green-600">{data.stats.system_uptime}%</span>
					</div>
				</div>
			</div>
		</div>
	</div>
</div>