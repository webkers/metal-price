<!-- SystemStatus.svelte -->
<script>
	let {
		systemHealth = {
			database: { status: 'healthy', message: '정상', latency: '12ms' },
			storage: { status: 'healthy', message: '정상', latency: '8ms' },
			backup: { status: 'warning', message: '진행중', progress: 75 },
			api: { status: 'healthy', message: '빠름', latency: '45ms' }
		},
		weeklyStats = {
			newQuotes: 156,
			priceUpdates: 8,
			newProducts: 3,
			totalActivity: 167
		}
	} = $props();

	// Status styling
	const getStatusStyle = (status) => {
		switch (status) {
			case 'healthy':
				return { badge: 'badge-success', color: 'text-success' };
			case 'warning':
				return { badge: 'badge-warning', color: 'text-warning' };
			case 'error':
				return { badge: 'badge-error', color: 'text-error' };
			default:
				return { badge: 'badge-neutral', color: 'text-neutral' };
		}
	};

	// Format system status
	const formatSystemStatus = (item) => {
		if (item.latency) {
			return `${item.message} (${item.latency})`;
		}
		if (item.progress) {
			return `${item.message} ${item.progress}%`;
		}
		return item.message;
	};
</script>

<div class="space-y-6">
	<!-- System Status Card -->
	<div class="card bg-base-100 shadow-sm border border-base-200">
		<div class="card-body">
			<h2 class="card-title text-lg mb-4 flex items-center gap-2">
				<span class="text-lg">🖥️</span>
				시스템 상태
			</h2>

			<div class="space-y-4">
				<div class="flex items-center justify-between p-3 bg-base-200/30 rounded-lg">
					<div class="flex items-center gap-3">
						<div class="w-2 h-2 rounded-full bg-success animate-pulse"></div>
						<span class="font-medium">데이터베이스</span>
					</div>
					<div class="flex items-center gap-2">
						<span class="text-sm text-base-content/70">{formatSystemStatus(systemHealth.database)}</span>
						<div class="badge {getStatusStyle(systemHealth.database.status).badge} badge-sm">
							{systemHealth.database.status === 'healthy' ? '✓' : '⚠'}
						</div>
					</div>
				</div>

				<div class="flex items-center justify-between p-3 bg-base-200/30 rounded-lg">
					<div class="flex items-center gap-3">
						<div class="w-2 h-2 rounded-full bg-success animate-pulse"></div>
						<span class="font-medium">이미지 저장소</span>
					</div>
					<div class="flex items-center gap-2">
						<span class="text-sm text-base-content/70">{formatSystemStatus(systemHealth.storage)}</span>
						<div class="badge {getStatusStyle(systemHealth.storage.status).badge} badge-sm">
							{systemHealth.storage.status === 'healthy' ? '✓' : '⚠'}
						</div>
					</div>
				</div>

				<div class="flex items-center justify-between p-3 bg-base-200/30 rounded-lg">
					<div class="flex items-center gap-3">
						<div class="w-2 h-2 rounded-full bg-warning animate-pulse"></div>
						<span class="font-medium">백업 상태</span>
					</div>
					<div class="flex items-center gap-2">
						{#if systemHealth.backup.progress}
							<div class="flex items-center gap-2">
								<progress class="progress progress-warning w-16 h-2" value={systemHealth.backup.progress} max="100"></progress>
								<span class="text-sm text-base-content/70">{systemHealth.backup.progress}%</span>
							</div>
						{:else}
							<span class="text-sm text-base-content/70">{formatSystemStatus(systemHealth.backup)}</span>
						{/if}
						<div class="badge {getStatusStyle(systemHealth.backup.status).badge} badge-sm">
							{systemHealth.backup.status === 'healthy' ? '✓' : '⚠'}
						</div>
					</div>
				</div>

				<div class="flex items-center justify-between p-3 bg-base-200/30 rounded-lg">
					<div class="flex items-center gap-3">
						<div class="w-2 h-2 rounded-full bg-success animate-pulse"></div>
						<span class="font-medium">API 응답</span>
					</div>
					<div class="flex items-center gap-2">
						<span class="text-sm text-base-content/70">{formatSystemStatus(systemHealth.api)}</span>
						<div class="badge {getStatusStyle(systemHealth.api.status).badge} badge-sm">
							{systemHealth.api.status === 'healthy' ? '✓' : '⚠'}
						</div>
					</div>
				</div>
			</div>

			<div class="card-actions justify-end mt-4">
				<a href="/admin/system" class="btn btn-sm btn-ghost">상세 보기</a>
			</div>
		</div>
	</div>

	<!-- Weekly Summary Card -->
	<div class="card bg-base-100 shadow-sm border border-base-200">
		<div class="card-body">
			<h2 class="card-title text-lg mb-4 flex items-center gap-2">
				<span class="text-lg">📊</span>
				금주 요약
			</h2>

			<div class="space-y-3">
				<div class="flex justify-between items-center">
					<span class="text-sm text-base-content/70">신규 견적</span>
					<div class="flex items-center gap-2">
						<span class="font-semibold text-lg">{weeklyStats.newQuotes}</span>
						<span class="text-xs text-base-content/60">건</span>
					</div>
				</div>

				<div class="flex justify-between items-center">
					<span class="text-sm text-base-content/70">단가 업데이트</span>
					<div class="flex items-center gap-2">
						<span class="font-semibold text-lg">{weeklyStats.priceUpdates}</span>
						<span class="text-xs text-base-content/60">회</span>
					</div>
				</div>

				<div class="flex justify-between items-center">
					<span class="text-sm text-base-content/70">신규 상품</span>
					<div class="flex items-center gap-2">
						<span class="font-semibold text-lg">{weeklyStats.newProducts}</span>
						<span class="text-xs text-base-content/60">개</span>
					</div>
				</div>
			</div>

			<div class="divider my-3"></div>

			<div class="flex justify-between items-center font-semibold">
				<span>총 활동</span>
				<div class="flex items-center gap-2">
					<span class="text-primary text-xl">{weeklyStats.totalActivity}</span>
					<span class="text-sm text-base-content/60">건</span>
				</div>
			</div>

			<div class="card-actions justify-end mt-4">
				<a href="/admin/analytics" class="btn btn-sm btn-ghost">분석 보기</a>
			</div>
		</div>
	</div>
</div>

<style>
	.animate-pulse {
		animation: pulse 2s infinite;
	}

	@keyframes pulse {
		0%, 100% {
			opacity: 1;
		}
		50% {
			opacity: 0.5;
		}
	}

	.progress {
		transition: all 0.3s ease;
	}
</style>