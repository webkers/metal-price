<script>
	import PriceCalculator from '$lib/components/PriceCalculator.svelte';
	import MobileMenu from '$lib/components/MobileMenu.svelte';

	let mobileMenuOpen = $state(false);

	function toggleMobileMenu() {
		mobileMenuOpen = !mobileMenuOpen;
	}
</script>

<svelte:head>
	<title>NK 나경산업 - 고철 가격 견적 시스템</title>
	<meta name="description" content="NK 나경산업의 전문적인 고철 가격 견적 시스템으로 정확하고 신뢰할 수 있는 견적을 받아보세요." />
</svelte:head>

<div class="min-h-screen bg-gray-50">
	<!-- Header -->
	<header class="bg-white shadow-sm border-b border-gray-200 sticky top-0 z-50">
		<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
			<div class="flex justify-between items-center h-20">
				<!-- Logo & Company Name -->
				<div class="flex items-center gap-4">
					<div class="flex items-center">
						<img
							src="/nakyung_logo.png"
							alt="나경산업 로고"
							class="h-10 sm:h-12 w-auto mr-2 sm:mr-3 object-contain"
							loading="lazy"
						/>
						<div class="text-slate-600">
							<div class="text-base sm:text-lg font-bold text-slate-800 leading-tight">(주)나경산업</div>
							<div class="text-xs text-slate-500 font-medium tracking-wide hidden sm:block">NAKYUNG INDUSTRIAL</div>
						</div>
					</div>
				</div>

				<!-- Navigation -->
				<nav class="hidden md:flex items-center gap-8">
					<a href="/" class="text-slate-700 hover:text-blue-600 font-medium transition-colors">홈</a>
					<a href="/items" class="text-slate-700 hover:text-blue-600 font-medium transition-colors">제품 목록</a>
					<a href="/about" class="text-slate-700 hover:text-blue-600 font-medium transition-colors">회사소개</a>
					<a href="/contact" class="text-slate-700 hover:text-blue-600 font-medium transition-colors">문의</a>
					<a href="/admin" class="bg-slate-800 text-white px-4 py-2 rounded-lg hover:bg-slate-700 transition-colors">관리자</a>
				</nav>

				<!-- Mobile Menu Button -->
				<button
					onclick={toggleMobileMenu}
					class="md:hidden p-2 rounded-lg hover:bg-gray-100"
				>
					<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path>
					</svg>
				</button>
			</div>
		</div>
	</header>

	<!-- Hero Section -->
	<section class="relative bg-gradient-to-br from-slate-900 via-slate-800 to-blue-900 text-white py-20 lg:py-32">
		<div class="absolute inset-0 bg-black/20"></div>
		<div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
			<div class="text-center">
				<h1 class="text-4xl md:text-6xl font-bold mb-6 leading-tight">
					<span class="block">고철 산업의</span>
					<span class="text-sky-400">신뢰할 수 있는 파트너</span>
				</h1>
				<p class="text-xl md:text-2xl text-slate-300 mb-8 max-w-3xl mx-auto leading-relaxed">
					40년의 경험과 노하우로 정확하고 투명한 고철 가격 견적을 제공합니다
				</p>
				<div class="flex flex-col sm:flex-row gap-4 justify-center">
					<a href="#calculator" class="bg-sky-500 hover:bg-sky-600 text-white px-8 py-4 rounded-xl font-semibold text-lg transition-colors shadow-lg">
						견적 계산하기
					</a>
					<a href="/items" class="border-2 border-white text-white hover:bg-white hover:text-slate-900 px-8 py-4 rounded-xl font-semibold text-lg transition-colors">
						제품 둘러보기
					</a>
				</div>
			</div>
		</div>

		<!-- Decorative Elements -->
		<div class="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-gray-50 to-transparent"></div>
	</section>

	<!-- Features Section -->
	<section class="py-16 lg:py-20">
		<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
			<div class="text-center mb-16">
				<h2 class="text-3xl md:text-4xl font-bold text-slate-900 mb-4">왜 NK 나경산업인가?</h2>
				<p class="text-xl text-slate-600 max-w-2xl mx-auto">
					고철 산업 전문 기업으로서 정확성과 신뢰성을 바탕으로 최고의 서비스를 제공합니다
				</p>
			</div>

			<div class="grid md:grid-cols-3 gap-8">
				<div class="text-center p-8 rounded-2xl bg-white shadow-sm hover:shadow-lg transition-shadow">
					<div class="w-16 h-16 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-6 text-2xl">
						📊
					</div>
					<h3 class="text-xl font-bold text-slate-900 mb-4">정확한 견적</h3>
					<p class="text-slate-600 leading-relaxed">
						실시간 시장 가격을 반영한 정확하고 투명한 견적을 제공합니다
					</p>
				</div>

				<div class="text-center p-8 rounded-2xl bg-white shadow-sm hover:shadow-lg transition-shadow">
					<div class="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-6 text-2xl">
						🏭
					</div>
					<h3 class="text-xl font-bold text-slate-900 mb-4">40년 경험</h3>
					<p class="text-slate-600 leading-relaxed">
						오랜 경험과 전문성으로 고객의 다양한 요구사항에 맞춤형 서비스를 제공합니다
					</p>
				</div>

				<div class="text-center p-8 rounded-2xl bg-white shadow-sm hover:shadow-lg transition-shadow">
					<div class="w-16 h-16 bg-purple-100 text-purple-600 rounded-full flex items-center justify-center mx-auto mb-6 text-2xl">
						🤝
					</div>
					<h3 class="text-xl font-bold text-slate-900 mb-4">신뢰성</h3>
					<p class="text-slate-600 leading-relaxed">
						공정하고 투명한 거래를 통해 고객과의 신뢰 관계를 구축해왔습니다
					</p>
				</div>
			</div>
		</div>
	</section>

	<!-- Calculator Section -->
	<section id="calculator" class="py-16 lg:py-20 bg-white">
		<div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
			<div class="text-center mb-12">
				<h2 class="text-3xl md:text-4xl font-bold text-slate-900 mb-4">고철 가격 견적 계산</h2>
				<p class="text-xl text-slate-600 max-w-2xl mx-auto">
					보유하신 고철의 종류와 무게를 입력하여 실시간 견적을 확인하세요
				</p>
			</div>

			<div class="bg-gray-50 rounded-2xl p-8 shadow-sm">
				<PriceCalculator />
			</div>
		</div>
	</section>

	<!-- CTA Section -->
	<section class="py-16 lg:py-20 bg-gradient-to-r from-slate-800 to-blue-900 text-white">
		<div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
			<h2 class="text-3xl md:text-4xl font-bold mb-6">더 자세한 정보가 필요하신가요?</h2>
			<p class="text-xl text-slate-300 mb-8 max-w-2xl mx-auto">
				전체 고철 제품 목록을 확인하거나 직접 문의해주세요
			</p>
			<div class="flex flex-col sm:flex-row gap-4 justify-center">
				<a href="/items" class="bg-white text-slate-900 hover:bg-gray-100 px-8 py-4 rounded-xl font-semibold text-lg transition-colors">
					전체 제품 목록 보기
				</a>
				<a href="/contact" class="border-2 border-white text-white hover:bg-white hover:text-slate-900 px-8 py-4 rounded-xl font-semibold text-lg transition-colors">
					문의하기
				</a>
			</div>
		</div>
	</section>

	<!-- Footer -->
	<footer class="bg-slate-900 text-white py-12">
		<div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
			<div class="grid md:grid-cols-3 gap-8 mb-8">
				<div>
					<div class="flex items-center gap-2 mb-4">
						<div class="text-2xl font-bold">NK</div>
						<div>
							<div class="text-sm font-medium">(주)나경산업</div>
							<div class="text-xs text-slate-400">NAKYUNG INDUSTRIAL</div>
						</div>
					</div>
					<p class="text-slate-400 leading-relaxed">
						고철 산업 전문 기업으로 40년간 신뢰받는 파트너로 함께해왔습니다.
					</p>
				</div>

				<div>
					<h4 class="font-semibold mb-4">서비스</h4>
					<ul class="space-y-2 text-slate-400">
						<li><a href="/items" class="hover:text-white transition-colors">고철 제품</a></li>
						<li><a href="#calculator" class="hover:text-white transition-colors">가격 견적</a></li>
						<li><a href="/about" class="hover:text-white transition-colors">회사소개</a></li>
					</ul>
				</div>

				<div>
					<h4 class="font-semibold mb-4">연락처</h4>
					<ul class="space-y-2 text-slate-400">
						<li>전화: 02-1234-5678</li>
						<li>팩스: 02-1234-5679</li>
						<li>이메일: info@nakyung.co.kr</li>
					</ul>
				</div>
			</div>

			<div class="border-t border-slate-700 pt-8 text-center">
				<p class="text-slate-400">
					© 2024 NK (주)나경산업. All rights reserved.
				</p>
			</div>
		</div>
	</footer>

	<!-- Mobile Menu -->
	<MobileMenu bind:isOpen={mobileMenuOpen} />
</div>
