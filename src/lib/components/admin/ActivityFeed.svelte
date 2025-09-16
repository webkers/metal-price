<script>
	const { activities } = $props();

	function getActivityIcon(type) {
		switch (type) {
			case 'update':
				return '🔄';
			case 'create':
				return '✨';
			case 'alert':
				return '⚠️';
			case 'system':
				return '🔧';
			default:
				return 'ℹ️';
		}
	}

	function getActivityColor(type) {
		switch (type) {
			case 'update':
				return 'bg-blue-50 border-blue-200';
			case 'create':
				return 'bg-green-50 border-green-200';
			case 'alert':
				return 'bg-yellow-50 border-yellow-200';
			case 'system':
				return 'bg-gray-50 border-gray-200';
			default:
				return 'bg-gray-50 border-gray-200';
		}
	}
</script>

<div class="space-y-4">
	{#each activities as activity}
		<div class="flex items-start gap-4 py-3 px-4 rounded-lg border {getActivityColor(activity.type)}">
			<div class="flex-shrink-0 w-8 h-8 rounded-lg notion-bg flex items-center justify-center text-sm">
				{getActivityIcon(activity.type)}
			</div>
			<div class="flex-1 min-w-0">
				<div class="flex items-start justify-between">
					<div class="flex-1">
						<p class="notion-text-primary text-sm font-medium">{activity.action}</p>
						<p class="notion-text-secondary text-sm mt-1">{activity.item}</p>
					</div>
					<time class="notion-text-tertiary text-xs whitespace-nowrap ml-4">
						{activity.timestamp}
					</time>
				</div>
			</div>
		</div>
	{/each}
</div>

{#if activities.length === 0}
	<div class="text-center py-8">
		<div class="text-gray-400 text-4xl mb-2">📝</div>
		<p class="notion-text-secondary">최근 활동이 없습니다.</p>
	</div>
{/if}