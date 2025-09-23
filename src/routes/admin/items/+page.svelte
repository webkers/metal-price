<script>
	import { enhance } from '$app/forms';
	import { supabase } from '$lib/supabase.js';
	import { onMount } from 'svelte';
	import PriceCalculator from '$lib/components/PriceCalculator.svelte';

	// 서버에서 전달받은 데이터
	let { data } = $props();
	let items = $state(data.items || []);
	let prices = $state(data.prices || []);
	let categories = $state(data.categories || []);
	let stats = $state(data.stats || {});

	// UI 상태
	let searchQuery = $state('');
	let selectedFilter = $state('all');
	let selectedCategoryId = $state('');
	let isSubmitting = $state(false);
	let actionMessage = $state('');

	// 견적 계산기 관련 상태
	let showCalculator = $state(false);
	let selectedItem = $state(null);

	// 실시간 업데이트 구독
	let subscription = $state(null);

	onMount(() => {
		setupRealtimeSubscription();
		return () => {
			if (subscription) {
				subscription.unsubscribe();
			}
		};
	});

	// 실시간 구독 설정
	function setupRealtimeSubscription() {
		subscription = supabase
			.channel('items_changes')
			.on('postgres_changes', {
				event: '*',
				schema: 'public',
				table: 'items'
			}, handleRealtimeChange)
			.subscribe();
	}

	// 실시간 변경 처리
	function handleRealtimeChange(payload) {
		const { eventType, new: newRecord, old: oldRecord } = payload;

		switch (eventType) {
			case 'INSERT':
				if (newRecord.is_active) {
					items = [newRecord, ...items];
				}
				break;
			case 'UPDATE':
				if (newRecord.is_active) {
					const index = items.findIndex(item => item.id === newRecord.id);
					if (index !== -1) {
						items[index] = newRecord;
					} else {
						items = [newRecord, ...items];
					}
				} else {
					// 비활성화된 경우 제거
					items = items.filter(item => item.id !== newRecord.id);
				}
				break;
			case 'DELETE':
				items = items.filter(item => item.id !== oldRecord.id);
				break;
		}
	}

	// 필터링된 상품 목록
	let filteredItems = $derived(items.filter(item => {
		const matchesSearch = item.item_name.toLowerCase().includes(searchQuery.toLowerCase());
		const matchesCategory = !selectedCategoryId || item.category_id === selectedCategoryId;

		if (selectedFilter === 'all') return matchesSearch && matchesCategory;
		if (selectedFilter === 'recent') {
			const isRecent = new Date(item.created_at) > new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
			return matchesSearch && matchesCategory && isRecent;
		}
		if (selectedFilter === 'high-value') {
			const isHighValue = (item.estimated_value_per_kg || 0) > 3000;
			return matchesSearch && matchesCategory && isHighValue;
		}

		return matchesSearch && matchesCategory;
	}));

	function formatDate(dateString) {
		const date = new Date(dateString);
		return new Intl.DateTimeFormat('ko-KR', {
			year: 'numeric',
			month: 'long',
			day: 'numeric'
		}).format(date);
	}

	function formatPrice(price) {
		return new Intl.NumberFormat('ko-KR', {
			style: 'currency',
			currency: 'KRW',
			minimumFractionDigits: 0
		}).format(price || 0);
	}

	function getMainMetal(composition) {
		if (!composition || typeof composition !== 'object') {
			return { metal: '', ratio: 0 };
		}

		let maxMetal = '';
		let maxRatio = 0;

		for (const [metal, ratio] of Object.entries(composition)) {
			if (ratio > maxRatio) {
				maxRatio = ratio;
				maxMetal = metal;
			}
		}

		return { metal: maxMetal, ratio: maxRatio };
	}

	// 삭제 확인 및 처리
	function handleDeleteItem(id, itemName) {
		if (confirm(`정말로 "${itemName}" 상품을 삭제하시겠습니까?`)) {
			isSubmitting = true;

			const form = document.createElement('form');
			form.method = 'POST';
			form.action = '?/delete';

			const idInput = document.createElement('input');
			idInput.type = 'hidden';
			idInput.name = 'id';
			idInput.value = id;

			form.appendChild(idInput);
			document.body.appendChild(form);
			form.submit();
		}
	}

	// 견적 계산기 관련 함수
	function openCalculator() {
		selectedItem = null;
		showCalculator = true;
	}

	function openCalculatorForItem(item) {
		selectedItem = item;
		showCalculator = true;
	}

	function closeCalculator() {
		showCalculator = false;
		selectedItem = null;
	}
</script>

<svelte:head>
	<title>상품 관리 - Metal Price Admin</title>
</svelte:head>

<div class="max-w-7xl">
	<!-- Header -->
	<div class="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
		<div>
			<h1 class="text-2xl font-bold notion-text-primary mb-2">상품 관리</h1>
			<p class="notion-text-secondary">고철 상품을 관리하고 조회합니다.</p>
		</div>
		<div class="flex flex-col sm:flex-row gap-2">
			<button
				class="notion-button-secondary flex items-center justify-center gap-2"
				onclick={openCalculator}
				aria-label="견적 계산기 열기"
			>
				<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"/>
				</svg>
				견적 계산
			</button>
			<a href="/admin/items/new">
				<button class="notion-button flex items-center justify-center gap-2">
					<span>+</span>
					새 상품 등록
				</button>
			</a>
		</div>
	</div>

	<!-- Search and Filter Bar -->
	<div class="notion-card mb-6">
		<div class="flex flex-col md:flex-row gap-4">
			<div class="flex-1">
				<input
					type="text"
					bind:value={searchQuery}
					placeholder="상품명으로 검색..."
					class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
				/>
			</div>
			<div>
				<select
					bind:value={selectedFilter}
					class="px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 notion-text-primary"
				>
					<option value="all">전체</option>
					<option value="recent">최근 등록</option>
					<option value="high-value">고가치 상품</option>
				</select>
			</div>
			<div>
				<select
					bind:value={selectedCategoryId}
					class="px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 notion-text-primary"
				>
					<option value="">전체 카테고리</option>
					{#each categories as c}
						<option value={c.id}>{c.name}</option>
					{/each}
				</select>
			</div>
		</div>
	</div>

	<!-- Items Grid -->
	<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
		{#each filteredItems as item}
			<div class="notion-card hover:shadow-md transition-shadow">
				<!-- Image Placeholder -->
				<div class="w-full h-48 bg-gray-100 rounded-md mb-4 flex items-center justify-center overflow-hidden">
					{#if item.image_url}
						<img
							src={item.image_url}
							alt={item.item_name}
							class="max-w-full max-h-full object-contain rounded-md"
						/>
					{:else}
						<div class="text-gray-400 text-center">
							<div class="text-4xl mb-2">📦</div>
							<p class="text-sm">이미지 없음</p>
						</div>
					{/if}
				</div>

				<!-- Item Info -->
				<div class="space-y-3">
					<div>
						<h3 class="font-semibold notion-text-primary mb-1 flex items-center gap-2">
							{item.item_name}
							{#if item.category_id}
								{#each categories as c}
									{#if c.id === item.category_id}
										<span class="px-2 py-0.5 text-[11px] border border-blue-200 text-blue-800 rounded-full">{c.name}</span>
									{/if}
								{/each}
							{/if}
						</h3>
						<p class="notion-text-tertiary text-sm">등록일: {formatDate(item.created_at)}</p>
						{#if item.description}
							<p class="notion-text-tertiary text-xs mt-1">{item.description}</p>
						{/if}
					</div>

					<!-- Composition -->
					<div>
						<h4 class="notion-text-secondary text-sm font-medium mb-2">주요 구성</h4>
						{#if item.composition && Object.keys(item.composition).length > 0}
							{@const mainMetal = getMainMetal(item.composition)}
							{#if mainMetal.metal}
								<div class="flex items-center gap-2">
									<div class="px-2 py-1 bg-blue-50 border border-blue-200 rounded-md text-xs">
										{mainMetal.metal} {Math.round(mainMetal.ratio * 100)}%
									</div>
									{#if Object.keys(item.composition || {}).length > 1}
										<span class="notion-text-tertiary text-xs">
											+{Object.keys(item.composition || {}).length - 1}개 기타
										</span>
									{/if}
								</div>
							{:else}
								<div class="text-xs notion-text-tertiary">구성 정보 없음</div>
							{/if}
						{:else}
							<div class="text-xs notion-text-tertiary">구성 정보 없음</div>
						{/if}
					</div>

					<!-- Estimated Value -->
					<div class="py-3 px-4 bg-gray-50 rounded-md">
						<div class="flex justify-between items-center">
							<span class="notion-text-secondary text-sm">예상 kg당 가치</span>
							<span class="font-semibold notion-text-primary">
								{formatPrice(item.estimated_value_per_kg)}
							</span>
						</div>
					</div>

					<!-- Actions -->
					<div class="flex gap-2 pt-2">
						<a href="/admin/items/{item.id}" class="flex-1">
							<button class="notion-button-secondary w-full text-sm">수정</button>
						</a>
						<button
							class="px-4 py-2 text-sm border border-blue-200 text-blue-600 hover:bg-blue-50 rounded-md transition-colors flex items-center justify-center gap-1"
							onclick={() => openCalculatorForItem(item)}
							aria-label="{item.item_name} 견적 계산"
						>
							<svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"/>
							</svg>
							계산
						</button>
						<button
							class="px-4 py-2 text-sm border border-red-200 text-red-600 hover:bg-red-50 rounded-md transition-colors"
							onclick={() => handleDeleteItem(item.id, item.item_name)}
							disabled={isSubmitting}
						>
							삭제
						</button>
					</div>
				</div>
			</div>
		{/each}
	</div>

	<!-- Empty State -->
	{#if filteredItems.length === 0}
		<div class="notion-card text-center py-12">
			{#if searchQuery}
				<div class="text-gray-400 text-4xl mb-4">🔍</div>
				<p class="notion-text-secondary mb-2">'{searchQuery}'에 대한 검색 결과가 없습니다.</p>
				<p class="notion-text-tertiary text-sm">다른 키워드로 검색해보세요.</p>
			{:else}
				<div class="text-gray-400 text-4xl mb-4">📦</div>
				<p class="notion-text-secondary mb-2">등록된 상품이 없습니다.</p>
				<p class="notion-text-tertiary text-sm mb-4">첫 상품을 등록해보세요.</p>
				<a href="/admin/items/new">
					<button class="notion-button">상품 등록하기</button>
				</a>
			{/if}
		</div>
	{/if}

	<!-- Summary Stats -->
	<div class="grid grid-cols-1 md:grid-cols-4 gap-6">
		<div class="notion-card text-center">
			<div class="text-2xl font-bold notion-text-primary mb-1">{stats.total_items}</div>
			<div class="notion-text-secondary text-sm">총 상품 수</div>
		</div>
		<div class="notion-card text-center">
			<div class="text-2xl font-bold notion-text-primary mb-1">
				{formatPrice(stats.avg_value)}
			</div>
			<div class="notion-text-secondary text-sm">평균 kg당 가치</div>
		</div>
		<div class="notion-card text-center">
			<div class="text-2xl font-bold notion-text-primary mb-1">
				{formatPrice(stats.highest_value)}
			</div>
			<div class="notion-text-secondary text-sm">최고가 상품</div>
		</div>
		<div class="notion-card text-center">
			<div class="text-2xl font-bold notion-text-primary mb-1">
				{stats.total_metals}
			</div>
			<div class="notion-text-secondary text-sm">등록된 금속 종류</div>
		</div>
	</div>

	<!-- 액션 메시지 표시 -->
	{#if actionMessage}
		<div class="mt-4 p-4 bg-green-50 border border-green-200 rounded-md">
			<p class="text-green-800">{actionMessage}</p>
		</div>
	{/if}
</div>

<!-- 견적 계산기 모달 -->
{#if showCalculator}
	<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
		<div class="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
			<!-- 모달 헤더 -->
			<div class="flex justify-between items-center p-6 border-b">
				<div>
					<h2 class="text-2xl font-bold text-gray-900">
						{selectedItem ? selectedItem.item_name : '견적 계산기'}
					</h2>
					<p class="text-gray-600">
						{selectedItem ? '선택된 상품의 견적을 계산합니다' : '등록된 고철 상품의 견적을 계산합니다'}
					</p>
				</div>
				<button
					class="p-2 hover:bg-gray-100 rounded-full transition-colors"
					onclick={closeCalculator}
					aria-label="견적 계산기 닫기"
				>
					<svg class="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
