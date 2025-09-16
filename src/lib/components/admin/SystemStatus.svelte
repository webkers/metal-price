<script>
	const { status } = $props();

	function getStatusColor(statusValue) {
		switch (statusValue) {
			case 'online':
				return 'bg-green-100 text-green-800 border-green-200';
			case 'warning':
				return 'bg-yellow-100 text-yellow-800 border-yellow-200';
			case 'offline':
			case 'error':
				return 'bg-red-100 text-red-800 border-red-200';
			default:
				return 'bg-gray-100 text-gray-800 border-gray-200';
		}
	}

	function getStatusIcon(statusValue) {
		switch (statusValue) {
			case 'online':
				return '●';
			case 'warning':
				return '●';
			case 'offline':
			case 'error':
				return '●';
			default:
				return '●';
		}
	}

	function getStatusText(statusValue) {
		switch (statusValue) {
			case 'online':
				return '정상';
			case 'warning':
				return '주의';
			case 'offline':
				return '오프라인';
			case 'error':
				return '오류';
			default:
				return '알 수 없음';
		}
	}

	const services = [
		{ key: 'database', name: '데이터베이스', info: status.database?.responseTime },
		{ key: 'storage', name: '스토리지', info: status.storage?.usage },
		{ key: 'api', name: 'API 서버', info: status.api?.requests },
		{ key: 'cache', name: '캐시', info: status.cache?.hitRate }
	];
</script>

<div class="space-y-4">
	{#each services as service}
		{@const serviceStatus = status[service.key]?.status || 'unknown'}
		<div class="flex items-center justify-between py-3">
			<div class="flex items-center gap-3">
				<span class="text-sm {getStatusIcon(serviceStatus) === '●' ? getStatusColor(serviceStatus).split(' ')[1] : ''}">{getStatusIcon(serviceStatus)}</span>
				<div>
					<p class="notion-text-primary text-sm font-medium">{service.name}</p>
					{#if service.info}
						<p class="notion-text-tertiary text-xs">{service.info}</p>
					{/if}
				</div>
			</div>
			<div class="px-2 py-1 rounded-md border text-xs font-medium {getStatusColor(serviceStatus)}">
				{getStatusText(serviceStatus)}
			</div>
		</div>
	{/each}
</div>

<div class="mt-6 pt-4 border-t notion-border">
	<div class="flex items-center justify-between text-sm">
		<span class="notion-text-secondary">마지막 업데이트</span>
		<span class="notion-text-tertiary">방금 전</span>
	</div>
</div>