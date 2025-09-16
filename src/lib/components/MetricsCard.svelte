<!-- MetricsCard.svelte -->
<script>
	let {
		title,
		value,
		description,
		icon,
		color = 'primary',
		trend = null,
		trendDirection = null
	} = $props();

	// Color mapping for different metric types
	const colorMap = {
		primary: 'text-primary',
		secondary: 'text-secondary',
		accent: 'text-accent',
		success: 'text-success',
		warning: 'text-warning',
		error: 'text-error',
		info: 'text-info'
	};

	const colorClass = colorMap[color] || colorMap.primary;
</script>

<div class="stat">
	<div class="stat-figure {colorClass}">
		{#if icon}
			<div class="text-2xl">{icon}</div>
		{:else}
			<svg class="w-8 h-8" fill="currentColor" viewBox="0 0 20 20">
				<path fill-rule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 011 1v2a1 1 0 01-1 1H4a1 1 0 01-1-1V4zm0 4a1 1 0 011-1h12a1 1 0 011 1v6a1 1 0 01-1 1H4a1 1 0 01-1-1V8z"/>
			</svg>
		{/if}
	</div>

	<div class="stat-title text-base-content/70">{title}</div>

	<div class="stat-value {colorClass}">
		{value}
		{#if trend}
			<span class="text-sm font-normal ml-2
				{trendDirection === 'up' ? 'text-success' :
				  trendDirection === 'down' ? 'text-error' : 'text-base-content/70'}">
				{trendDirection === 'up' ? '↗' : trendDirection === 'down' ? '↘' : '→'}
				{trend}
			</span>
		{/if}
	</div>

	<div class="stat-desc text-base-content/60">{description}</div>
</div>