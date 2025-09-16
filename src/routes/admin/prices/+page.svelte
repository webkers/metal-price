<script>
	import { enhance } from '$app/forms';
	import { onMount, onDestroy } from 'svelte';
	import { browser } from '$app/environment';
	import { supabase } from '$lib/supabase';

	/** @type {{ data: import('./$types').PageData; form: import('./$types').ActionData | null }} */
	let { data, form } = $props();

	// 반응형 데이터
	let prices = $state(data.prices || []);
	let stats = $state(data.stats);
	let history = $state(data.history || []);

	// UI 상태
	let showAddForm = $state(false);
	let editingPrice = $state(null);
	let loading = $state(false);
	let searchTerm = $state('');
	let sortBy = $state('updated_at');
	let sortOrder = $state('desc');
	let selectedPrices = $state([]);
	let showBulkActions = $state(false);

	// 폼 데이터
	let newPrice = $state({
		metal_name: '',
		price_per_kg: 0
	});

	// 수정 폼용 로컬 변수들 (안전한 바인딩을 위해)
	let editMetalName = $state('');
	let editPricePerKg = $state(0);

	// 실시간 구독
	let subscription = null;
	let realtimeConnected = $state(false);
	let connectionRetryCount = $state(0);
	let lastSyncTime = $state(new Date());

	// 필터링된 데이터
	let filteredPrices = $derived(
		prices.filter(price =>
			price.metal_name.toLowerCase().includes(searchTerm.toLowerCase())
		).sort((a, b) => {
			let aVal = a[sortBy];
			let bVal = b[sortBy];

			// 숫자인 경우
			if (typeof aVal === 'number' && typeof bVal === 'number') {
				return sortOrder === 'asc' ? aVal - bVal : bVal - aVal;
			}

			// 문자열인 경우
			if (typeof aVal === 'string' && typeof bVal === 'string') {
				return sortOrder === 'asc'
					? aVal.localeCompare(bVal)
					: bVal.localeCompare(aVal);
			}

			// 날짜인 경우
			if (aVal instanceof Date || bVal instanceof Date) {
				aVal = new Date(aVal);
				bVal = new Date(bVal);
				return sortOrder === 'asc' ? aVal - bVal : bVal - aVal;
			}

			return 0;
		})
	);

	onMount(() => {
		if (browser) {
			setupRealtimeSubscription();
		}
	});

	onDestroy(() => {
		if (subscription) {
			subscription.unsubscribe();
		}
	});

	// 실시간 구독 설정
	function setupRealtimeSubscription() {
		if (subscription) {
			subscription.unsubscribe();
		}

		subscription = supabase
			.channel('prices_changes')
			.on('postgres_changes', {
				event: '*',
				schema: 'public',
				table: 'prices'
			}, handleRealtimeChange)
			.subscribe((status) => {
				console.log('Realtime subscription status:', status);

				if (status === 'SUBSCRIBED') {
					realtimeConnected = true;
					connectionRetryCount = 0;
					lastSyncTime = new Date();
					console.log('✅ 실시간 구독 연결됨');
				} else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
					realtimeConnected = false;
					connectionRetryCount++;
					console.log('❌ 실시간 구독 오류:', status);

					// 자동 재연결 시도 (최대 3회)
					if (connectionRetryCount <= 3) {
						setTimeout(() => {
							console.log(`🔄 재연결 시도 ${connectionRetryCount}/3`);
							setupRealtimeSubscription();
						}, Math.pow(2, connectionRetryCount) * 1000); // 지수 백오프
					}
				} else if (status === 'CLOSED') {
					realtimeConnected = false;
					console.log('🔌 실시간 구독 연결 종료');
				}
			});
	}

	// 실시간 변경 처리
	function handleRealtimeChange(payload) {
		const { eventType, new: newRecord, old: oldRecord } = payload;
		console.log('🔄 실시간 변경 감지:', { eventType, newRecord, oldRecord });

		lastSyncTime = new Date();

		switch (eventType) {
			case 'INSERT':
				if (newRecord && (newRecord.is_active !== false)) {
					// 새로운 가격 추가 (중복 확인)
					const existingIndex = prices.findIndex(p => p.id === newRecord.id);
					if (existingIndex === -1) {
						prices = [...prices, newRecord];
						console.log('✅ 새 항목 추가:', newRecord.metal_name);
					}
				}
				break;

			case 'UPDATE':
				if (newRecord) {
					const index = prices.findIndex(p => p.id === newRecord.id);
					if (index !== -1) {
						if (newRecord.is_active !== false) {
							// 기존 가격 업데이트
							prices[index] = {
								...prices[index],
								...newRecord
							};
							console.log('✅ 항목 업데이트:', newRecord.metal_name);
						} else {
							// 소프트 삭제된 경우 목록에서 제거
							prices = prices.filter(p => p.id !== newRecord.id);
							console.log('🗑️ 항목 삭제:', newRecord.metal_name);
						}
					} else if (newRecord.is_active !== false) {
						// 새로운 항목으로 추가 (UPDATE 이벤트지만 로컬에 없는 경우)
						prices = [...prices, newRecord];
						console.log('✅ 새 항목 추가 (UPDATE):', newRecord.metal_name);
					}
				}
				break;

			case 'DELETE':
				if (oldRecord) {
					prices = prices.filter(p => p.id !== oldRecord.id);
					console.log('🗑️ 항목 삭제 (DELETE):', oldRecord.metal_name);
				}
				break;
		}

		// 통계 업데이트
		updateStats();
	}

	// 통계 업데이트
	function updateStats() {
		if (prices.length === 0) {
			stats = { total_metals: 0, avg_price: 0, highest_price: 0, total_changes_24h: 0 };
			return;
		}

		stats = {
			total_metals: prices.length,
			avg_price: Math.round(prices.reduce((sum, p) => sum + Number(p.price_per_kg), 0) / prices.length),
			highest_price: Math.max(...prices.map(p => Number(p.price_per_kg))),
			total_changes_24h: 0 // 단순화: 나중에 별도 히스토리에서 계산
		};
	}

	// 유틸리티 함수들
	function formatPrice(price) {
		return new Intl.NumberFormat('ko-KR', {
			style: 'currency',
			currency: 'KRW',
			minimumFractionDigits: 0
		}).format(price);
	}

	function formatDate(dateString) {
		const date = new Date(dateString);
		return new Intl.DateTimeFormat('ko-KR', {
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		}).format(date);
	}

	function getChangeColor(change) {
		if (change > 0) return 'text-green-600';
		if (change < 0) return 'text-red-500';
		return 'notion-text-secondary';
	}

	function getChangeIcon(change) {
		if (change > 0) return '↗';
		if (change < 0) return '↘';
		return '→';
	}

	// 낙관적 업데이트 함수들
	function optimisticUpdate(action, data) {
		switch (action) {
			case 'create':
				const tempId = `temp-${Date.now()}`;
				const newPrice = {
					id: tempId,
					metal_name: data.metal_name,
					price_per_kg: data.price_per_kg,
					is_active: true,
					created_at: new Date().toISOString(),
					updated_at: new Date().toISOString(),
					previous_price: null,
					change_percentage: null,
					_isOptimistic: true
				};
				prices = [...prices, newPrice];
				updateStats();
				console.log('🚀 낙관적 추가:', data.metal_name);
				return tempId;

			case 'update':
				const updateIndex = prices.findIndex(p => p.id === data.id);
				if (updateIndex !== -1) {
					const originalPrice = { ...prices[updateIndex] };
					prices[updateIndex] = {
						...prices[updateIndex],
						metal_name: data.metal_name,
						price_per_kg: data.price_per_kg,
						updated_at: new Date().toISOString(),
						_isOptimistic: true,
						_originalData: originalPrice
					};
					updateStats();
					console.log('🚀 낙관적 수정:', data.metal_name);
				}
				break;

			case 'delete':
				const deleteIndex = prices.findIndex(p => p.id === data.id);
				if (deleteIndex !== -1) {
					const originalItem = { ...prices[deleteIndex] };
					prices = prices.filter(p => p.id !== data.id);
					updateStats();
					console.log('🚀 낙관적 삭제:', originalItem.metal_name);
					return originalItem;
				}
				break;
		}
	}

	function rollbackOptimisticUpdate(action, data, originalData) {
		switch (action) {
			case 'create':
				prices = prices.filter(p => p.id !== data.tempId);
				updateStats();
				console.log('↩️ 낙관적 추가 롤백:', data.metal_name);
				break;

			case 'update':
				const updateIndex = prices.findIndex(p => p.id === data.id);
				if (updateIndex !== -1 && originalData) {
					prices[updateIndex] = originalData;
					updateStats();
					console.log('↩️ 낙관적 수정 롤백:', data.metal_name);
				}
				break;

			case 'delete':
				if (originalData) {
					prices = [...prices, originalData];
					updateStats();
					console.log('↩️ 낙관적 삭제 롤백:', originalData.metal_name);
				}
				break;
		}
	}

	// 폼 이벤트 핸들러들
	function handleEditPrice(price) {
		editingPrice = { ...price };
		// 안전한 바인딩을 위한 로컬 변수 설정
		editMetalName = price.metal_name || '';
		editPricePerKg = price.price_per_kg || 0;
	}

	function handleSort(field) {
		if (sortBy === field) {
			sortOrder = sortOrder === 'asc' ? 'desc' : 'asc';
		} else {
			sortBy = field;
			sortOrder = 'desc';
		}
	}

	function handleSelectAll(event) {
		if (event.target.checked) {
			selectedPrices = filteredPrices.map(p => p.id);
		} else {
			selectedPrices = [];
		}
		showBulkActions = selectedPrices.length > 0;
	}

	function handleSelectPrice(id, selected) {
		if (selected) {
			selectedPrices = [...selectedPrices, id];
		} else {
			selectedPrices = selectedPrices.filter(s => s !== id);
		}
		showBulkActions = selectedPrices.length > 0;
	}

	// 폼 제출 후 처리
	$effect(() => {
		if (form?.success) {
			// 성공 메시지 표시는 나중에 토스트로 구현
			console.log(form.message);

			// 폼 상태 리셋
			if (form.message.includes('추가')) {
				showAddForm = false;
				newPrice = { metal_name: '', price_per_kg: 0 };
			} else if (form.message.includes('수정')) {
				editingPrice = null;
			}
		}
	});

	// 키보드 단축키
	function handleKeydown(event) {
		if (event.key === 'Escape') {
			showAddForm = false;
			editingPrice = null;
			editMetalName = '';
			editPricePerKg = 0;
			selectedPrices = [];
			showBulkActions = false;
		} else if (event.ctrlKey || event.metaKey) {
			if (event.key === 'n') {
				event.preventDefault();
				showAddForm = true;
			}
		}
	}
</script>

<svelte:head>
	<title>{data.meta.title}</title>
	<meta name="description" content={data.meta.description} />
</svelte:head>

<svelte:window on:keydown={handleKeydown} />

<div class="max-w-7xl">
	<!-- Header -->
	<div class="flex items-center justify-between mb-8">
		<div>
			<h1 class="text-2xl font-bold notion-text-primary mb-2">금속 단가 관리</h1>
			<p class="notion-text-secondary">실시간 금속별 kg당 단가 관리 시스템</p>
		</div>
		<div class="flex gap-3">
			<button
				class="notion-button-secondary flex items-center gap-2"
				onclick={() => showBulkActions = !showBulkActions}
				disabled={prices.length === 0}
			>
				<span>⚙</span>
				대량 작업
			</button>
			<button
				class="notion-button flex items-center gap-2"
				onclick={() => showAddForm = true}
			>
				<span>+</span>
				새 금속 추가 <kbd class="text-xs ml-2 px-1 bg-gray-200 rounded">Ctrl+N</kbd>
			</button>
		</div>
	</div>

	<!-- 에러/성공 메시지 -->
	{#if form?.error}
		<div class="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg">
			⚠ {form.error}
		</div>
	{/if}

	{#if form?.success && form?.message}
		<div class="mb-6 p-4 bg-green-50 border border-green-200 text-green-700 rounded-lg">
			✅ {form.message}
		</div>
	{/if}

	<!-- 검색 및 필터 -->
	<div class="mb-6 flex flex-col sm:flex-row gap-4">
		<div class="flex-1">
			<div class="relative">
				<input
					type="text"
					bind:value={searchTerm}
					placeholder="금속명으로 검색..."
					class="w-full pl-10 pr-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
				/>
				<svg class="absolute left-3 top-2.5 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
				</svg>
			</div>
		</div>
		<div class="flex gap-2">
			<select
				bind:value={sortBy}
				class="px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
			>
				<option value="updated_at">최근 업데이트</option>
				<option value="metal_name">금속명</option>
				<option value="price_per_kg">가격</option>
				<option value="change_percentage">변동률</option>
			</select>
			<button
				class="px-3 py-2 border notion-border rounded-md hover:bg-gray-50"
				onclick={() => sortOrder = sortOrder === 'asc' ? 'desc' : 'asc'}
			>
				{sortOrder === 'asc' ? '↑' : '↓'}
			</button>
		</div>
	</div>

	<!-- 대량 작업 패널 -->
	{#if showBulkActions}
		<div class="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
			<div class="flex items-center justify-between">
				<div class="text-blue-800">
					{selectedPrices.length}개 항목 선택됨
				</div>
				<div class="flex gap-2">
					<button class="text-sm px-3 py-1 bg-blue-600 text-white rounded-md hover:bg-blue-700">
						선택 항목 내보내기
					</button>
					<button class="text-sm px-3 py-1 border border-blue-300 text-blue-700 rounded-md hover:bg-blue-100">
						가격 일괄 업데이트
					</button>
					<button
						class="text-sm px-3 py-1 border border-red-300 text-red-700 rounded-md hover:bg-red-50"
						onclick={() => confirm('선택한 항목들을 삭제하시겠습니까?')}
					>
						선택 항목 삭제
					</button>
				</div>
			</div>
		</div>
	{/if}

	<!-- 통계 카드 -->
	<div class="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
		<div class="notion-card text-center">
			<div class="text-2xl font-bold notion-text-primary mb-1">{stats.total_metals}</div>
			<div class="notion-text-secondary text-sm">등록된 금속</div>
		</div>
		<div class="notion-card text-center">
			<div class="text-2xl font-bold notion-text-primary mb-1">
				{formatPrice(stats.avg_price)}
			</div>
			<div class="notion-text-secondary text-sm">평균 가격</div>
		</div>
		<div class="notion-card text-center">
			<div class="text-2xl font-bold notion-text-primary mb-1">
				{formatPrice(stats.highest_price)}
			</div>
			<div class="notion-text-secondary text-sm">최고가</div>
		</div>
		<div class="notion-card text-center">
			<div class="text-2xl font-bold notion-text-primary mb-1">{stats.total_changes_24h}</div>
			<div class="notion-text-secondary text-sm">24시간 변경</div>
		</div>
	</div>

	<!-- Add Form Modal -->
	{#if showAddForm}
		<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
			<div class="notion-card max-w-md w-full mx-4">
				<form
					method="POST"
					action="?/create"
					use:enhance={({ formData }) => {
						loading = true;

						// 낙관적 업데이트 수행
						const data = {
							metal_name: formData.get('metal_name'),
							price_per_kg: parseFloat(formData.get('price_per_kg'))
						};
						const tempId = optimisticUpdate('create', data);

						return ({ result, update }) => {
							loading = false;

							if (result.type === 'success') {
								// 성공 시 임시 항목을 실제 데이터로 교체
								const tempIndex = prices.findIndex(p => p.id === tempId);
								if (tempIndex !== -1 && result.data?.data) {
									prices[tempIndex] = {
										...result.data.data,
										_isOptimistic: false
									};
								}
								showAddForm = false;
								newPrice = { metal_name: '', price_per_kg: 0 };
								console.log('✅ 추가 성공, 실제 데이터로 교체');
							} else {
								// 실패 시 롤백
								rollbackOptimisticUpdate('create', { tempId, ...data });
								console.log('❌ 추가 실패, 롤백 수행');
							}

							update();
						};
					}}
				>
					<h3 class="text-lg font-semibold notion-text-primary mb-4">새 금속 추가</h3>
					<div class="space-y-4">
						<div>
							<label class="block notion-text-secondary text-sm font-medium mb-2">
								금속명 <span class="text-red-500">*</span>
							</label>
							<input
								type="text"
								name="metal_name"
								bind:value={newPrice.metal_name}
								class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
								class:border-red-500={form?.fieldErrors?.metal_name}
								placeholder="예: 구리, 철, 알루미늄"
								required
							/>
							{#if form?.fieldErrors?.metal_name}
								<p class="text-red-500 text-xs mt-1">{form.fieldErrors.metal_name}</p>
							{/if}
						</div>
						<div>
							<label class="block notion-text-secondary text-sm font-medium mb-2">
								kg당 가격 (원) <span class="text-red-500">*</span>
							</label>
							<input
								type="number"
								name="price_per_kg"
								bind:value={newPrice.price_per_kg}
								class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
								class:border-red-500={form?.fieldErrors?.price_per_kg}
								placeholder="0"
								min="0"
								step="0.01"
								required
							/>
							{#if form?.fieldErrors?.price_per_kg}
								<p class="text-red-500 text-xs mt-1">{form.fieldErrors.price_per_kg}</p>
							{/if}
						</div>
					</div>
					<div class="flex gap-3 mt-6">
						<button type="submit" class="notion-button" disabled={loading}>
							{#if loading}
								<span class="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></span>
							{/if}
							추가
						</button>
						<button type="button" class="notion-button-secondary" onclick={() => showAddForm = false}>
							취소
						</button>
					</div>
				</form>
			</div>
		</div>
	{/if}

	<!-- Edit Form Modal -->
	{#if editingPrice}
		<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
			<div class="notion-card max-w-md w-full mx-4">
				<form
					method="POST"
					action="?/update"
					use:enhance={() => {
						loading = true;

						// 낙관적 업데이트 수행 (로컬 변수 사용)
						const data = {
							id: editingPrice.id,
							metal_name: editMetalName,
							price_per_kg: editPricePerKg
						};
						optimisticUpdate('update', data);

						return ({ result, update }) => {
							loading = false;

							if (result.type === 'success') {
								// 성공 시 실제 데이터로 업데이트
								const updateIndex = prices.findIndex(p => p.id === data.id);
								if (updateIndex !== -1 && result.data?.data) {
									prices[updateIndex] = {
										...result.data.data,
										_isOptimistic: false
									};
								}
								// 안전하게 폼 닫기
								editingPrice = null;
								editMetalName = '';
								editPricePerKg = 0;
								console.log('✅ 수정 성공, 실제 데이터로 교체');
							} else {
								// 실패 시 롤백
								const updateIndex = prices.findIndex(p => p.id === data.id);
								if (updateIndex !== -1 && prices[updateIndex]._originalData) {
									rollbackOptimisticUpdate('update', data, prices[updateIndex]._originalData);
								}
								console.log('❌ 수정 실패, 롤백 수행');
							}

							update();
						};
					}}
				>
					<input type="hidden" name="id" value={editingPrice.id} />
					<input type="hidden" name="metal_name" value={editMetalName} />
					<input type="hidden" name="price_per_kg" value={editPricePerKg} />
					<h3 class="text-lg font-semibold notion-text-primary mb-4">가격 수정</h3>
					<div class="space-y-4">
						<div>
							<label class="block notion-text-secondary text-sm font-medium mb-2">
								금속명 <span class="text-red-500">*</span>
							</label>
							<input
								type="text"
								bind:value={editMetalName}
								class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
								required
							/>
						</div>
						<div>
							<label class="block notion-text-secondary text-sm font-medium mb-2">
								kg당 가격 (원) <span class="text-red-500">*</span>
							</label>
							<input
								type="number"
								bind:value={editPricePerKg}
								class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
								min="0"
								step="0.01"
								required
							/>
						</div>
						{#if editingPrice.previous_price}
							<div class="p-3 bg-gray-50 rounded-md text-sm">
								<div class="notion-text-secondary">이전 가격: {formatPrice(editingPrice.previous_price)}</div>
								<div class="notion-text-secondary">
									변동률:
									<span class={getChangeColor(editingPrice.change_percentage)}>
										{getChangeIcon(editingPrice.change_percentage)} {editingPrice.change_percentage?.toFixed(2)}%
									</span>
								</div>
							</div>
						{/if}
					</div>
					<div class="flex gap-3 mt-6">
						<button type="submit" class="notion-button" disabled={loading}>
							{#if loading}
								<span class="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></span>
							{/if}
							저장
						</button>
						<button type="button" class="notion-button-secondary" onclick={() => {
							editingPrice = null;
							editMetalName = '';
							editPricePerKg = 0;
						}}>
							취소
						</button>
					</div>
				</form>
			</div>
		</div>
	{/if}

	<!-- Prices Table -->
	<div class="notion-card overflow-hidden">
		<div class="overflow-x-auto">
			<table class="w-full">
				<thead>
					<tr class="border-b notion-border">
						{#if showBulkActions}
							<th class="text-left py-4 px-6 w-12">
								<input
									type="checkbox"
									onchange={handleSelectAll}
									class="rounded border-gray-300"
								/>
							</th>
						{/if}
						<th class="text-left py-4 px-6 notion-text-secondary text-sm font-medium cursor-pointer hover:bg-gray-50" onclick={() => handleSort('metal_name')}>
							금속명 {sortBy === 'metal_name' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
						</th>
						<th class="text-left py-4 px-6 notion-text-secondary text-sm font-medium cursor-pointer hover:bg-gray-50" onclick={() => handleSort('price_per_kg')}>
							kg당 가격 {sortBy === 'price_per_kg' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
						</th>
						<th class="text-left py-4 px-6 notion-text-secondary text-sm font-medium cursor-pointer hover:bg-gray-50" onclick={() => handleSort('change_percentage')}>
							변동률 {sortBy === 'change_percentage' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
						</th>
						<th class="text-left py-4 px-6 notion-text-secondary text-sm font-medium cursor-pointer hover:bg-gray-50" onclick={() => handleSort('updated_at')}>
							최종 업데이트 {sortBy === 'updated_at' ? (sortOrder === 'asc' ? '↑' : '↓') : ''}
						</th>
						<th class="text-left py-4 px-6 notion-text-secondary text-sm font-medium">24시간</th>
						<th class="text-left py-4 px-6 notion-text-secondary text-sm font-medium">작업</th>
					</tr>
				</thead>
				<tbody>
					{#each filteredPrices as price}
						<tr
							class="border-b notion-border hover:bg-gray-50 transition-colors"
							class:bg-blue-50={price._isOptimistic}
							class:border-blue-200={price._isOptimistic}
						>
							{#if showBulkActions}
								<td class="py-4 px-6">
									<input
										type="checkbox"
										checked={selectedPrices.includes(price.id)}
										onchange={(e) => handleSelectPrice(price.id, e.target.checked)}
										class="rounded border-gray-300"
									/>
								</td>
							{/if}
							<td class="py-4 px-6">
								<div class="flex items-center gap-3">
									<div class="w-8 h-8 bg-gradient-to-br from-blue-400 to-purple-500 rounded-full flex items-center justify-center">
										<span class="text-sm font-bold text-white">
											{price.metal_name.charAt(0)}
										</span>
									</div>
									<div>
										<span class="font-medium notion-text-primary">{price.metal_name}</span>
									</div>
								</div>
							</td>
							<td class="py-4 px-6">
								<div class="flex items-center gap-2">
									<div>
										<span class="font-medium notion-text-primary text-lg">
											{formatPrice(price.price_per_kg)}
										</span>
										{#if price.previous_price && price.previous_price !== price.price_per_kg}
											<div class="text-xs notion-text-secondary">
												이전: {formatPrice(price.previous_price)}
											</div>
										{/if}
									</div>
									{#if price._isOptimistic}
										<div class="w-3 h-3 border border-blue-500 border-t-transparent rounded-full animate-spin" title="업데이트 중..."></div>
									{/if}
								</div>
							</td>
							<td class="py-4 px-6">
								{#if price.change_percentage !== null && price.change_percentage !== 0}
									<span class="text-sm font-medium flex items-center gap-1 {getChangeColor(price.change_percentage)}">
										{getChangeIcon(price.change_percentage)}
										{Math.abs(price.change_percentage).toFixed(2)}%
									</span>
								{:else}
									<span class="text-sm notion-text-secondary">-</span>
								{/if}
							</td>
							<td class="py-4 px-6">
								<span class="text-sm notion-text-secondary">
									{formatDate(price.updated_at)}
								</span>
							</td>
							<td class="py-4 px-6">
								<span class="text-sm notion-text-secondary">
									-
								</span>
							</td>
							<td class="py-4 px-6">
								<div class="flex gap-2">
									<button
										class="text-sm px-3 py-1 rounded-md notion-button-secondary"
										onclick={() => handleEditPrice(price)}
									>
										수정
									</button>
									<form method="POST" action="?/delete" style="display: inline;">
										<input type="hidden" name="id" value={price.id} />
										<button
											type="submit"
											class="text-sm px-3 py-1 rounded-md border border-red-200 text-red-600 hover:bg-red-50 transition-colors"
											onclick={() => confirm(`${price.metal_name} 가격을 삭제하시겠습니까?`)}
										>
											삭제
										</button>
									</form>
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		{#if filteredPrices.length === 0}
			<div class="text-center py-12">
				<div class="text-gray-400 text-4xl mb-4">💰</div>
				<p class="notion-text-secondary mb-2">
					{searchTerm ? '검색 결과가 없습니다' : '등록된 금속 가격이 없습니다'}
				</p>
				<p class="notion-text-tertiary text-sm">
					{searchTerm ? '다른 검색어를 시도해보세요.' : '새 금속을 추가해보세요.'}
				</p>
				{#if searchTerm}
					<button class="btn btn-primary mt-4" onclick={() => (searchTerm = '')}>
						전체 목록 보기
					</button>
				{/if}
			</div>
		{/if}
	</div>

	<!-- 하단 정보 -->
	<div class="mt-8 flex items-center justify-between text-sm notion-text-secondary">
		<div>
			총 {filteredPrices.length}개 금속
			{#if searchTerm}
				('{searchTerm}' 검색 결과)
			{/if}
		</div>
		<div class="flex items-center gap-4">
			<div class="flex items-center gap-2">
				{#if realtimeConnected}
					<div class="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
					<span class="text-green-600">실시간 연결됨</span>
				{:else if connectionRetryCount > 0}
					<div class="w-2 h-2 bg-yellow-400 rounded-full animate-pulse"></div>
					<span class="text-yellow-600">재연결 시도 중... ({connectionRetryCount}/3)</span>
				{:else}
					<div class="w-2 h-2 bg-red-400 rounded-full"></div>
					<span class="text-red-600">연결 끊김</span>
				{/if}
			</div>
			<div>
				마지막 동기화: {formatDate(lastSyncTime)}
			</div>
			{#if !realtimeConnected && connectionRetryCount === 0}
				<button
					class="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded hover:bg-blue-200"
					onclick={setupRealtimeSubscription}
				>
					다시 연결
				</button>
			{/if}
		</div>
	</div>
</div>