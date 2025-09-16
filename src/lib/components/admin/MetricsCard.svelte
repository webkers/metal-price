<script>
	const { metric } = $props();

	function getChangeColor(changeType) {
		switch (changeType) {
			case 'increase':
				return 'text-green-600';
			case 'decrease':
				return 'text-red-500';
			default:
				return 'notion-text-secondary';
		}
	}

	function getChangeIcon(changeType) {
		switch (changeType) {
			case 'increase':
				return '↗';
			case 'decrease':
				return '↘';
			default:
				return '→';
		}
	}
</script>

<div class="notion-card h-full">
	<div class="flex items-start justify-between mb-4">
		<div>
			<h3 class="notion-text-secondary text-sm font-medium mb-1">{metric.title}</h3>
			<p class="text-2xl font-bold notion-text-primary">{metric.value}</p>
		</div>
		<div class="text-right">
			<div class="flex items-center gap-1 {getChangeColor(metric.changeType)} text-sm font-medium">
				<span>{getChangeIcon(metric.changeType)}</span>
				<span>{metric.change}</span>
			</div>
		</div>
	</div>
	<p class="notion-text-tertiary text-xs">{metric.description}</p>
</div>

<style>
	.notion-card {
		min-height: 120px;
	}
</style>