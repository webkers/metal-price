<script>
    import { goto } from '$app/navigation';
    import { browser } from '$app/environment';
    import PriceCalculator from '$lib/components/PriceCalculator.svelte';
    import MobileMenu from '$lib/components/MobileMenu.svelte';

	/** @type {import('./$types').PageData} */
	let { data } = $props();

	let searchTerm = $state('');
	let selectedItem = $state(null);
	let showCalculator = $state(false);
	let sortBy = $state('name'); // 'name', 'created_at', 'composition'
	let selectedCategoryId = $state('');
    let mobileMenuOpen = $state(false);

    function toggleMobileMenu() {
        mobileMenuOpen = !mobileMenuOpen;
    }

	// 서버에서 로드한 데이터 사용
	let items = $derived(data?.items || []);
	let prices = $derived(data?.prices || []);
	let categories = $derived(data?.categories || []);

	// 🔍 디버그 로그 추가
	$effect(() => {
		console.log('📊 클라이언트 data 확인:', data);
		console.log('📦 items 데이터:', items);
		console.log('💰 prices 데이터:', prices);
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


			// 카테고리 필터
			const matchesCategory = !selectedCategoryId || item.category_id === selectedCategoryId;

			return matchesSearch && matchesCategory;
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



    function clearAllFilters() {
        searchTerm = '';
        selectedCategoryId = '';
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

<div class="min-h-screen bg-gray-50">
    <!-- Site Header (메인 페이지와 동일 스타일) -->
    <header class="bg-white shadow-sm border-b border-gray-200 sticky top-0 z-40">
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
                    <a href="/items" class="text-slate-900 font-semibold">제품 목록</a>
                    <a href="/about" class="text-slate-700 hover:text-blue-600 font-medium transition-colors">회사소개</a>
                    <a href="/contact" class="text-slate-700 hover:text-blue-600 font-medium transition-colors">문의</a>
                    <a href="/admin" class="bg-slate-800 text-white px-4 py-2 rounded-lg hover:bg-slate-700 transition-colors">관리자</a>
                </nav>

                <!-- Mobile Menu Button -->
                <button onclick={toggleMobileMenu} class="md:hidden p-2 rounded-lg hover:bg-gray-100">
                    <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path>
                    </svg>
                </button>
            </div>
        </div>
    </header>

    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
		<!-- 헤더 -->
		<div class="mb-8">
			<div class="flex justify-between items-start">
				<div>
                    <h1 class="text-3xl font-bold text-slate-900 mb-2">고철 품목 목록</h1>
                    <p class="text-slate-600">
                        {statistics.totalItems}개의 고철 품목을 확인하고 견적을 계산해보세요
                    </p>
                </div>
                <!-- 통계 요약 -->
                <div class="bg-white border border-gray-200 rounded-2xl p-4 text-center shadow-sm min-w-[200px]">
                    <div class="text-2xl font-bold text-blue-600">{statistics.filteredCount}</div>
                    <div class="text-sm text-slate-700">검색 결과</div>
                    {#if statistics.filteredCount !== statistics.totalItems}
                        <div class="text-xs text-slate-500 mt-1">전체 {statistics.totalItems}개</div>
                    {/if}
                </div>
            </div>
        </div>

        <!-- 검색 및 필터 영역 -->
        <div class="bg-white border border-gray-200 rounded-2xl p-6 mb-6 shadow-sm">
			<div class="flex flex-col lg:flex-row gap-4 mb-4">
				<!-- 검색 바 -->
				<div class="flex-1">
					<div class="relative">
                        <input
                            type="text"
                            bind:value={searchTerm}
                            placeholder="고철 품목명이나 설명으로 검색..."
                            class="w-full pl-10 pr-4 py-2 rounded-md border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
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
                    <select bind:value={sortBy} class="w-full py-2 px-3 rounded-md border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
                        <option value="name">이름순</option>
                        <option value="created_at">최신순</option>
                        <option value="composition">금속 종류순</option>
                    </select>
                </div>

				<!-- 카테고리 필터 -->
                <div class="lg:w-64">
                    <select bind:value={selectedCategoryId} class="w-full py-2 px-3 rounded-md border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
                        <option value="">전체 카테고리</option>
                        {#each categories as c}
                            <option value={c.id}>{c.name}</option>
                        {/each}
                    </select>
                </div>
            </div>

        </div>

		{#if filteredItems.length === 0}
			<!-- 빈 상태 -->
			<div class="text-center py-16">
				<div class="notion-card max-w-md mx-auto">
					<div class="text-5xl mb-4">🔍</div>
					<h3 class="text-2xl font-semibold notion-text-primary mb-2">
                        {searchTerm || selectedCategoryId ? '검색 결과가 없습니다' : '등록된 고철 품목이 없습니다'}
					</h3>
					<p class="notion-text-secondary mb-6">
                            {#if searchTerm || selectedCategoryId}
                                검색 조건을 변경하거나 필터를 초기화해보세요.
                            {:else}
                                관리자가 품목을 등록할 때까지 기다려주세요.
                            {/if}
                        </p>
                        {#if searchTerm || selectedCategoryId}
                            <div class="flex items-center justify-center gap-3">
                                <button class="notion-button" onclick={clearAllFilters}>
                                    모든 필터 초기화
                                </button>
                                <a href="/" class="notion-button-secondary">
                                    메인으로 돌아가기
                                </a>
                            </div>
                        {/if}
				</div>
			</div>
		{:else}
            <!-- 아이템 그리드 (메인 페이지 톤의 카드) -->
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {#each filteredItems as item}
                    <div
                        class="group bg-white border border-gray-200 rounded-2xl shadow-sm hover:shadow-lg transition-all duration-300 cursor-pointer transform hover:-translate-y-1"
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
                        <div class="p-4">
                            <h2 class="text-lg font-semibold text-slate-900 group-hover:text-blue-600 transition-colors duration-300">
                                {item.item_name}
                            </h2>

							<!-- 설명 -->
							{#if item.description}
                                <p class="text-sm text-slate-600 line-clamp-2 mb-2">
                                    {item.description}
                                </p>
                            {/if}

							<!-- 금속 구성 정보 -->
							{#if item.composition}
                                <div class="text-sm text-slate-600 mb-3">
                                    <div class="font-medium mb-2 text-slate-800">포함 금속</div>
                                    <div class="flex flex-wrap gap-1">
										{#each Object.entries(item.composition) as [metal, ratio]}
											{#if metal !== 'plastic' && metal !== 'others'}
												<span class="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-800 border border-blue-200">
													{metal} {(ratio * 100).toFixed(1)}%
												</span>
											{/if}
										{/each}
									</div>
								</div>
							{/if}

							<!-- 메타데이터 -->
                            <div class="text-xs text-slate-500 mb-3 border-t border-gray-200 pt-2">
                                등록일: {formatDate(item.created_at)}
                            </div>

							<!-- 액션 -->
                            <div class="flex justify-end">
                                <button class="bg-sky-500 hover:bg-sky-600 text-white rounded-md px-3 py-2 text-sm font-medium transition-colors">
                                    <svg class="w-4 h-4 mr-1 inline-block align-[-2px]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
                <div class="inline-flex items-center px-4 py-2 bg-white border border-gray-200 rounded-lg shadow-sm text-sm text-slate-600">
                    <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/>
                    </svg>
                    총 {filteredItems.length}개의 품목
                    {#if searchTerm || selectedCategoryId}
                        <span class="ml-2 px-2 py-1 bg-blue-50 text-blue-800 rounded-full text-xs border border-blue-200">
                            필터 적용됨
                        </span>
                    {/if}
                </div>
            </div>
        {/if}

        <!-- 견적 계산기 모달 -->
        {#if showCalculator && selectedItem}
            <div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
                <div class="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
                    <!-- 헤더 -->
                    <div class="flex justify-between items-center p-6 border-b">
                        <div>
                            <h2 class="text-2xl font-bold text-slate-900">{selectedItem.item_name}</h2>
                            <p class="text-slate-600">견적 계산기</p>
                        </div>
                        <button
                            class="p-2 rounded-lg hover:bg-gray-100"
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

        <!-- 하단 네비게이션 -->
        <div class="mt-16 text-center">
            <div class="inline-flex items-center gap-4 bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
                <a href="/" class="inline-flex items-center justify-center border border-gray-300 bg-white hover:bg-gray-50 text-slate-700 rounded-md px-4 py-2">
                    <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/>
                    </svg>
                    메인으로 돌아가기
                </a>
                <div class="text-sm text-slate-600">
                    총 {statistics.totalItems}개의 고철 품목
                </div>
            </div>
        </div>
    </div>
    <!-- Footer (메인 페이지와 동일 톤) -->
    <footer class="bg-slate-900 text-white py-12 mt-16">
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
                        <li><a href="/about" class="hover:text-white transition-colors">회사소개</a></li>
                        <li><a href="/contact" class="hover:text-white transition-colors">문의</a></li>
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
