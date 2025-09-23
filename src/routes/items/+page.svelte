<script>
	import { goto } from '$app/navigation';
	import { browser } from '$app/environment';
	import PriceCalculator from '$lib/components/PriceCalculator.svelte';

	/** @type {import('./$types').PageData} */
	let { data } = $props();

	let searchTerm = $state('');
	let selectedItem = $state(null);
	let showCalculator = $state(false);
	let selectedMetals = $state([]);
	let sortBy = $state('name'); // 'name', 'created_at', 'composition'
	let showFilters = $state(false);

	// 서버에서 로드한 데이터 사용
	let items = $derived(data?.items || []);
	let prices = $derived(data?.prices || []);

	// 🔍 디버그 로그 추가
	$effect(() => {
		console.log('📊 클라이언트 data 확인:', data);
		console.log('📦 items 데이터:', items);
		console.log('💰 prices 데이터:', prices);
	});


	// 사용 가능한 금속 종류 추출
	let availableMetals = $derived(() => {
		const metals = new Set();
		items.forEach(item => {
			if (item.composition && typeof item.composition === 'object') {
				Object.keys(item.composition).forEach(metal => {
					if (metal !== 'plastic' && metal !== 'others') {
						metals.add(metal);
					}
				});
			}
		});
		return Array.from(metals).sort();
	});

	// 고급 필터링 로직 - $state와 $effect 사용
	let filteredItems = $state([]);

	// 필터링 로직 함수
	function updateFilteredItems() {
		let result = items.filter(item => {
			// 텍스트 검색 - 안전한 접근
			const matchesSearch = !searchTerm || (
				(item.item_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
				(item.description || '').toLowerCase().includes(searchTerm.toLowerCase())
			);

			// 금속 종류 필터
			const matchesMetals = selectedMetals.length === 0 ||
				(item.composition && selectedMetals.some(metal =>
					item.composition[metal] && item.composition[metal] > 0
				));

			return matchesSearch && matchesMetals;
		});

		// 정렬
		switch (sortBy) {
			case 'name':
				result.sort((a, b) => (a.item_name || '').localeCompare(b.item_name || ''));
				break;
			case 'created_at':
				result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
				break;
			case 'composition':
				result.sort((a, b) => {
					const aMetals = Object.keys(a.composition || {}).length;
					const bMetals = Object.keys(b.composition || {}).length;
					return bMetals - aMetals;
				});
				break;
		}

		filteredItems = result;
	}

	// 의존성이 변경될 때마다 필터링 업데이트
	$effect(() => {
		updateFilteredItems();
	});

	// 통계 계산
	let statistics = $derived(() => {
		const totalItems = items.length;
		const filteredCount = filteredItems.length;
		const metalCounts = {};

		items.forEach(item => {
			if (item.composition) {
				Object.keys(item.composition).forEach(metal => {
					if (metal !== 'plastic' && metal !== 'others') {
						metalCounts[metal] = (metalCounts[metal] || 0) + 1;
					}
				});
			}
		});

		return {
			totalItems,
			filteredCount,
			metalCounts
		};
	});

	function handleItemClick(item) {
		selectedItem = item;
		showCalculator = true;
	}

	function closeCalculator() {
		showCalculator = false;
		selectedItem = null;
	}

	function formatComposition(composition) {
		if (!composition || typeof composition !== 'object') return '';

		return Object.entries(composition)
			.filter(([key, value]) => key !== 'plastic' && key !== 'others')
			.map(([metal, ratio]) => `${metal}: ${(ratio * 100).toFixed(1)}%`)
			.join(', ');
	}

	function toggleMetalFilter(metal) {
		if (selectedMetals.includes(metal)) {
			selectedMetals = selectedMetals.filter(m => m !== metal);
		} else {
			selectedMetals = [...selectedMetals, metal];
		}
	}

	function clearAllFilters() {
		searchTerm = '';
		selectedMetals = [];
		sortBy = 'name';
	}

	function formatDate(dateString) {
		return new Date(dateString).toLocaleDateString('ko-KR', {
			year: 'numeric',
			month: 'long',
			day: 'numeric'
		});
	}
</script>

<svelte:head>
	<title>고철 목록 - Metal Price</title>
	<meta name="description" content="다양한 고철 품목을 확인하고 견적을 계산해보세요." />
</svelte:head>

<div class="container mx-auto px-4 py-8">
	<div class="max-w-6xl mx-auto">
		<!-- 헤더 -->
		<div class="mb-8">
			<div class="flex justify-between items-start">
				<div>
					<h1 class="text-3xl font-bold text-gray-900 mb-2">고철 품목 목록</h1>
					<p class="text-gray-600">
						{statistics.totalItems}개의 고철 품목을 확인하고 견적을 계산해보세요
					</p>
				</div>
				<!-- 통계 요약 -->
				<div class="bg-blue-50 rounded-lg p-4 text-center min-w-[200px]">
					<div class="text-2xl font-bold text-blue-600">{statistics.filteredCount}</div>
					<div class="text-sm text-blue-800">검색 결과</div>
					{#if statistics.filteredCount !== statistics.totalItems}
						<div class="text-xs text-blue-600 mt-1">전체 {statistics.totalItems}개</div>
					{/if}
				</div>
			</div>
		</div>

		<!-- 검색 및 필터 영역 -->
		<div class="bg-white border border-gray-200 rounded-lg p-6 mb-6 shadow-sm">
			<div class="flex flex-col lg:flex-row gap-4 mb-4">
				<!-- 검색 바 -->
				<div class="flex-1">
					<div class="relative">
						<input
							type="text"
							bind:value={searchTerm}
							placeholder="고철 품목명이나 설명으로 검색..."
							class="input input-bordered w-full pl-10 pr-4"
						/>
						<svg
							class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
							/>
						</svg>
					</div>
				</div>

				<!-- 정렬 -->
				<div class="lg:w-48">
					<select bind:value={sortBy} class="select select-bordered w-full">
						<option value="name">이름순</option>
						<option value="created_at">최신순</option>
						<option value="composition">금속 종류순</option>
					</select>
				</div>

				<!-- 필터 토글 -->
				<button
					class="btn {showFilters ? 'btn-primary' : 'btn-outline'} lg:w-auto w-full"
					onclick={() => showFilters = !showFilters}
				>
					<svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.207A1 1 0 013 6.5V4z"/>
					</svg>
					필터 {showFilters ? '닫기' : '열기'}
				</button>
			</div>

			<!-- 고급 필터 (토글 가능) -->
			{#if showFilters}
				<div class="border-t pt-4">
					<div class="flex flex-col gap-4">
						<!-- 금속 종류 필터 -->
						<div>
							<label class="text-sm font-medium text-gray-700 mb-2 block">포함 금속 종류</label>
							<div class="flex flex-wrap gap-2">
								{#each availableMetals as metal}
									<button
										class="btn btn-sm {selectedMetals.includes(metal) ? 'btn-primary' : 'btn-outline'}"
										onclick={() => toggleMetalFilter(metal)}
									>
										{metal}
										{#if statistics.metalCounts[metal]}
											<span class="ml-1 text-xs opacity-70">({statistics.metalCounts[metal]})</span>
										{/if}
									</button>
								{/each}
							</div>
						</div>

						<!-- 필터 초기화 -->
						{#if searchTerm || selectedMetals.length > 0}
							<div class="flex justify-end">
								<button class="btn btn-ghost btn-sm" onclick={clearAllFilters}>
									모든 필터 초기화
								</button>
							</div>
						{/if}
					</div>
				</div>
			{/if}
		</div>

		{#if filteredItems.length === 0}
			<!-- 개선된 빈 상태 -->
			<div class="text-center py-16">
				<div class="max-w-md mx-auto">
					<div class="text-6xl mb-6">🔍</div>
					<h3 class="text-2xl font-semibold text-gray-900 mb-3">
						{searchTerm || selectedMetals.length > 0 ? '검색 결과가 없습니다' : '등록된 고철 품목이 없습니다'}
					</h3>
					<p class="text-gray-500 mb-6">
						{#if searchTerm || selectedMetals.length > 0}
							검색 조건을 변경하거나 필터를 초기화해보세요.
						{:else}
							관리자가 품목을 등록할 때까지 기다려주세요.
						{/if}
					</p>
					{#if searchTerm || selectedMetals.length > 0}
						<div class="space-x-3">
							<button class="btn btn-primary" onclick={clearAllFilters}>
								모든 필터 초기화
							</button>
							<a href="/" class="btn btn-outline">
								메인으로 돌아가기
							</a>
						</div>
					{/if}
				</div>
			</div>
		{:else}
			<!-- 개선된 아이템 그리드 -->
			<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
				{#each filteredItems as item}
					<div
						class="group card bg-white border border-gray-200 hover:border-blue-300 shadow-sm hover:shadow-lg transition-all duration-300 cursor-pointer transform hover:-translate-y-1"
						onclick={() => handleItemClick(item)}
						onkeypress={(e) => e.key === 'Enter' && handleItemClick(item)}
						role="button"
						tabindex="0"
					>
						<!-- 이미지 -->
						{#if item.image_url}
							<figure class="px-4 pt-4">
								<img
									src={item.image_url}
									alt={item.item_name}
									class="rounded-xl h-48 w-full object-contain group-hover:scale-105 transition-transform duration-300"
									loading="lazy"
								/>
							</figure>
						{:else}
							<figure class="px-4 pt-4">
								<div class="bg-gradient-to-br from-gray-100 to-gray-200 rounded-xl h-48 w-full flex items-center justify-center group-hover:from-blue-50 group-hover:to-blue-100 transition-colors duration-300">
									<svg class="w-16 h-16 text-gray-400 group-hover:text-blue-400 transition-colors duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path
											stroke-linecap="round"
											stroke-linejoin="round"
											stroke-width="2"
											d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
										/>
									</svg>
								</div>
							</figure>
						{/if}

						<!-- 카드 바디 -->
						<div class="card-body p-4">
							<h2 class="card-title text-lg font-semibold text-gray-900 group-hover:text-blue-600 transition-colors duration-300">
								{item.item_name}
							</h2>

							<!-- 설명 -->
							{#if item.description}
								<p class="text-sm text-gray-600 line-clamp-2 mb-2">
									{item.description}
								</p>
							{/if}

							<!-- 금속 구성 정보 -->
							{#if item.composition}
								<div class="text-sm text-gray-600 mb-3">
									<div class="font-medium mb-2 text-gray-700">포함 금속</div>
									<div class="flex flex-wrap gap-1">
										{#each Object.entries(item.composition) as [metal, ratio]}
											{#if metal !== 'plastic' && metal !== 'others'}
												<span class="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
													{metal} {(ratio * 100).toFixed(1)}%
												</span>
											{/if}
										{/each}
									</div>
								</div>
							{/if}

							<!-- 메타데이터 -->
							<div class="text-xs text-gray-500 mb-3 border-t pt-2">
								등록일: {formatDate(item.created_at)}
							</div>

							<!-- 액션 -->
							<div class="card-actions justify-end">
								<button class="btn btn-primary btn-sm group-hover:btn-primary transition-all duration-300">
									<svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"/>
									</svg>
									견적 계산
								</button>
							</div>
						</div>
					</div>
				{/each}
			</div>

			<!-- 결과 요약 -->
			<div class="mt-8 text-center">
				<div class="inline-flex items-center px-4 py-2 bg-gray-50 rounded-lg text-sm text-gray-600">
					<svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/>
					</svg>
					총 {filteredItems.length}개의 품목
					{#if searchTerm || selectedMetals.length > 0}
						<span class="ml-2 px-2 py-1 bg-blue-100 text-blue-800 rounded-full text-xs">
							필터 적용됨
						</span>
					{/if}
				</div>
			</div>
		{/if}

		<!-- 개선된 견적 계산기 -->
		{#if showCalculator && selectedItem}
			<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
				<div class="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
					<!-- 헤더 -->
					<div class="flex justify-between items-center p-6 border-b">
						<div>
							<h2 class="text-2xl font-bold text-gray-900">{selectedItem.item_name}</h2>
							<p class="text-gray-600">견적 계산기</p>
						</div>
						<button
							class="btn btn-sm btn-circle btn-ghost hover:btn-error"
							onclick={closeCalculator}
							aria-label="견적 계산기 닫기"
						>
							<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
							</svg>
						</button>
					</div>

					<!-- 계산기 내용 -->
					<div class="p-6">
						<PriceCalculator selectedItem={selectedItem} allItems={items} allPrices={prices} />
					</div>
				</div>
			</div>
		{/if}

		<!-- 개선된 하단 네비게이션 -->
		<div class="mt-16 text-center">
			<div class="inline-flex items-center gap-4 bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
				<a href="/" class="btn btn-outline">
					<svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/>
					</svg>
					메인으로 돌아가기
				</a>
				<div class="text-sm text-gray-500">
					총 {statistics.totalItems}개의 고철 품목
				</div>
			</div>
		</div>
	</div>
</div>