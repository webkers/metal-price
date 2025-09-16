<script>
	import { goto } from '$app/navigation';
	import { browser } from '$app/environment';

	/** @type {import('./$types').PageData} */
	export let data;

	let searchTerm = '';

	// 서버에서 로드한 데이터 사용
	$: items = data.items || [];

	// 반응형 상태
	$: filteredItems = items.filter(item =>
		item.item_name.toLowerCase().includes(searchTerm.toLowerCase())
	);

	function handleItemClick(itemId) {
		if (browser) {
			goto(`/?item=${itemId}`);
		}
	}

	function formatComposition(composition) {
		if (!composition || typeof composition !== 'object') return '';

		return Object.entries(composition)
			.filter(([key, value]) => key !== 'plastic' && key !== 'others')
			.map(([metal, ratio]) => `${metal}: ${(ratio * 100).toFixed(1)}%`)
			.join(', ');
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
			<h1 class="text-3xl font-bold text-gray-900 mb-2">고철 품목 목록</h1>
			<p class="text-gray-600">
				원하는 고철 품목을 선택하여 견적을 확인해보세요.
			</p>
		</div>

		<!-- 검색 바 -->
		<div class="mb-6">
			<div class="relative">
				<input
					type="text"
					bind:value={searchTerm}
					placeholder="고철 품목명으로 검색..."
					class="input input-bordered w-full max-w-md pl-10"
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

		{#if filteredItems.length === 0}
			<!-- 빈 상태 -->
			<div class="text-center py-12">
				<div class="text-6xl mb-4">📦</div>
				<h3 class="text-xl font-semibold text-gray-900 mb-2">
					{searchTerm ? '검색 결과가 없습니다' : '등록된 고철 품목이 없습니다'}
				</h3>
				<p class="text-gray-500 mb-4">
					{searchTerm ? '다른 검색어를 시도해보세요.' : '관리자가 품목을 등록할 때까지 기다려주세요.'}
				</p>
				{#if searchTerm}
					<button class="btn btn-primary" on:click={() => (searchTerm = '')}>
						전체 목록 보기
					</button>
				{/if}
			</div>
		{:else}
			<!-- 아이템 그리드 -->
			<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
				{#each filteredItems as item}
					<div
						class="card bg-base-100 shadow-lg hover:shadow-xl transition-all duration-200 cursor-pointer transform hover:-translate-y-1"
						on:click={() => handleItemClick(item.id)}
						on:keypress={(e) => e.key === 'Enter' && handleItemClick(item.id)}
						role="button"
						tabindex="0"
					>
						<!-- 이미지 -->
						{#if item.image_url}
							<figure class="px-4 pt-4">
								<img
									src={item.image_url}
									alt={item.item_name}
									class="rounded-xl h-48 w-full object-cover"
									loading="lazy"
								/>
							</figure>
						{:else}
							<figure class="px-4 pt-4">
								<div class="bg-gray-200 rounded-xl h-48 w-full flex items-center justify-center">
									<svg class="w-16 h-16 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
							<h2 class="card-title text-lg font-semibold text-gray-900">
								{item.item_name}
							</h2>

							<!-- 성분 정보 -->
							{#if item.composition}
								<div class="text-sm text-gray-600">
									<div class="font-medium mb-1">포함 금속:</div>
									<div class="text-xs">
										{formatComposition(item.composition)}
									</div>
								</div>
							{/if}

							<!-- 액션 -->
							<div class="card-actions justify-end mt-3">
								<button class="btn btn-primary btn-sm">
									견적 계산하기
								</button>
							</div>
						</div>
					</div>
				{/each}
			</div>

			<!-- 결과 개수 표시 -->
			<div class="mt-8 text-center text-gray-500">
				총 {filteredItems.length}개의 품목
				{#if searchTerm}
					('{searchTerm}' 검색 결과)
				{/if}
			</div>
		{/if}

		<!-- 하단 네비게이션 -->
		<div class="mt-12 text-center">
			<a href="/" class="btn btn-outline">
				← 메인으로 돌아가기
			</a>
		</div>
	</div>
</div>