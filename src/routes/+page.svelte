<script>
	// Simple main page content
	let metalPrices = [
		{ name: '구리', price: 8500, change: '+2.3%' },
		{ name: '철', price: 450, change: '-1.2%' },
		{ name: '알루미늄', price: 2200, change: '+0.8%' },
		{ name: '납', price: 2800, change: '+3.1%' }
	];

	function formatPrice(price) {
		return new Intl.NumberFormat('ko-KR', {
			style: 'currency',
			currency: 'KRW',
			minimumFractionDigits: 0
		}).format(price);
	}

	function getChangeColor(change) {
		if (change.startsWith('+')) return 'text-green-600';
		if (change.startsWith('-')) return 'text-red-500';
		return 'notion-text-secondary';
	}
</script>

<svelte:head>
	<title>Metal Price - 고철 가격 견적</title>
</svelte:head>

<div class="min-h-screen">
	<!-- Header -->
	<header class="notion-bg border-b notion-border">
		<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
			<div class="flex justify-between items-center h-16">
				<div class="flex items-center gap-3">
					<div class="text-2xl">⚡</div>
					<h1 class="text-xl font-bold notion-text-primary">Metal Price</h1>
				</div>
				<nav class="flex items-center gap-6">
					<a href="/" class="notion-text-secondary hover:notion-text-primary transition-colors">홈</a>
					<a href="/items" class="notion-text-secondary hover:notion-text-primary transition-colors">상품 목록</a>
					<a href="/admin" class="notion-button text-sm">관리자</a>
				</nav>
			</div>
		</div>
	</header>

	<!-- Main Content -->
	<main class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
		<!-- Hero Section -->
		<div class="text-center mb-12">
			<h1 class="text-4xl font-bold notion-text-primary mb-4">고철 가격 견적 시스템</h1>
			<p class="text-lg notion-text-secondary max-w-2xl mx-auto">
				정확하고 투명한 고철 가격 정보로 합리적인 거래를 도와드립니다.
			</p>
		</div>

		<!-- Price Cards -->
		<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
			{#each metalPrices as metal}
				<div class="notion-card text-center">
					<h3 class="notion-text-secondary text-sm font-medium mb-2">{metal.name}</h3>
					<p class="text-2xl font-bold notion-text-primary mb-1">{formatPrice(metal.price)}</p>
					<p class="text-sm {getChangeColor(metal.change)}">{metal.change}</p>
				</div>
			{/each}
		</div>

		<!-- Call to Action -->
		<div class="notion-card text-center max-w-2xl mx-auto">
			<h2 class="text-2xl font-semibold notion-text-primary mb-4">견적 받아보기</h2>
			<p class="notion-text-secondary mb-6">
				보유하고 있는 고철의 종류와 무게를 입력하여 실시간 견적을 확인해보세요.
			</p>
			<div class="flex flex-col sm:flex-row gap-4 justify-center">
				<button class="notion-button px-6 py-3">견적 계산하기</button>
				<button class="notion-button-secondary px-6 py-3">상품 둘러보기</button>
			</div>
		</div>

		<!-- Features Grid -->
		<div class="grid grid-cols-1 md:grid-cols-3 gap-8 mt-16">
			<div class="text-center">
				<div class="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
					<span class="text-2xl">📊</span>
				</div>
				<h3 class="text-lg font-semibold notion-text-primary mb-2">실시간 가격</h3>
				<p class="notion-text-secondary">시장 변동을 반영한 최신 금속 가격 정보</p>
			</div>
			<div class="text-center">
				<div class="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
					<span class="text-2xl">⚡</span>
				</div>
				<h3 class="text-lg font-semibold notion-text-primary mb-2">빠른 견적</h3>
				<p class="notion-text-secondary">몇 초 만에 정확한 고철 가격 견적 확인</p>
			</div>
			<div class="text-center">
				<div class="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-4">
					<span class="text-2xl">🔒</span>
				</div>
				<h3 class="text-lg font-semibold notion-text-primary mb-2">투명한 거래</h3>
				<p class="notion-text-secondary">명확하고 투명한 가격 산정 방식</p>
			</div>
		</div>
	</main>

	<!-- Footer -->
	<footer class="mt-20 py-8 border-t notion-border">
		<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
			<div class="text-center">
				<p class="notion-text-tertiary text-sm">
					© 2024 Metal Price. All rights reserved.
				</p>
			</div>
		</div>
	</footer>
</div>
