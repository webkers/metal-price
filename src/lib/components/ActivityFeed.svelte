<!-- ActivityFeed.svelte -->
<script>
	let { activities = [], title = '최근 활동', showAll = false } = $props();

	// Activity type styling and icons
	const getActivityStyle = (type) => {
		switch (type) {
			case 'price':
				return {
					badge: 'badge-warning',
					icon: '💰',
					bgColor: 'bg-warning/10'
				};
			case 'product':
				return {
					badge: 'badge-success',
					icon: '📦',
					bgColor: 'bg-success/10'
				};
			case 'quote':
				return {
					badge: 'badge-info',
					icon: '📋',
					bgColor: 'bg-info/10'
				};
			case 'user':
				return {
					badge: 'badge-primary',
					icon: '👤',
					bgColor: 'bg-primary/10'
				};
			default:
				return {
					badge: 'badge-neutral',
					icon: '🔔',
					bgColor: 'bg-neutral/10'
				};
		}
	};

	// Format relative time
	function formatRelativeTime(timeString) {
		// Simple formatter - in real app, use a library like dayjs
		return timeString;
	}

	// Display activities with limit
	let displayActivities = $derived(
		!showAll && activities.length > 5
			? activities.slice(0, 5)
			: activities
	);
</script>

<div class="card bg-base-100 shadow-sm border border-base-200">
	<div class="card-body">
		<div class="flex items-center justify-between mb-4">
			<h2 class="card-title text-lg">{title}</h2>
			{#if !showAll && activities.length >= 5}
				<a href="/admin/activities" class="btn btn-sm btn-ghost">전체 보기</a>
			{/if}
		</div>

		{#if activities.length === 0}
			<div class="text-center py-8 text-base-content/60">
				<div class="text-4xl mb-2">📭</div>
				<p>최근 활동이 없습니다</p>
			</div>
		{:else}
			<div class="space-y-3">
				{#each displayActivities as activity}
					{@const style = getActivityStyle(activity.type)}
					<div class="flex items-start gap-3 p-3 rounded-lg {style.bgColor} hover:bg-opacity-20 transition-colors">
						<div class="flex-shrink-0 w-8 h-8 rounded-full bg-base-100 flex items-center justify-center text-sm shadow-sm">
							{style.icon}
						</div>

						<div class="flex-1 min-w-0">
							<div class="flex items-start justify-between gap-2">
								<p class="font-medium text-base-content leading-tight">{activity.action}</p>
								<div class="flex-shrink-0 flex items-center gap-2">
									<div class="badge {style.badge} badge-sm"></div>
									<span class="text-xs text-base-content/60 whitespace-nowrap">
										{formatRelativeTime(activity.time)}
									</span>
								</div>
							</div>

							{#if activity.details}
								<p class="text-sm text-base-content/70 mt-1">{activity.details}</p>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		{/if}

		{#if showAll && activities.length > 10}
			<div class="card-actions justify-center mt-4">
				<button class="btn btn-sm btn-outline">더 보기</button>
			</div>
		{/if}
	</div>
</div>

<style>
	.card {
		transition: all 0.2s ease;
	}

	.card:hover {
		shadow: 0 8px 25px -5px rgba(0, 0, 0, 0.1);
	}
</style>