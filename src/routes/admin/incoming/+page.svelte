<script>
	import { enhance } from '$app/forms';
	import { supabase } from '$lib/supabase.js';
	import { onMount } from 'svelte';
import { goto } from '$app/navigation';

	// 서버에서 전달받은 데이터
	let { data } = $props();
	let incomingItems = $state(data.incomingItems || []);
	let stats = $state(data.stats || {});
  let range = $state(data.range || {});

	// UI 상태
	let searchQuery = $state('');
	let selectedFilter = $state('all');
	let isSubmitting = $state(false);
	let actionMessage = $state('');
	let deleteConfirmId = $state(null);

  // 날짜 범위 상태 (서버 기본값 반영)
  let startDate = $state(data.range?.start || '');
  let endDate = $state(data.range?.end || '');

  // 서버에서 data가 갱신되면 로컬 상태 동기화 (자기참조 방지)
  $effect(() => {
    const newData = data;
    const newRange = newData.range || {};
    incomingItems = newData.incomingItems || [];
    stats = newData.stats || {};
    range = newRange;
    startDate = newRange.start || '';
    endDate = newRange.end || '';
  });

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
			.channel('incoming_items_changes')
			.on('postgres_changes', {
				event: '*',
				schema: 'public',
				table: 'incoming_items'
			}, handleRealtimeChange)
			.subscribe();
	}

	// 실시간 변경 처리
	function handleRealtimeChange(payload) {
		const { eventType, new: newRecord, old: oldRecord } = payload;
  const withinRange = (d) => {
    if (!range?.start || !range?.end) return true;
    return d >= range.start && d <= range.end;
  };

  switch (eventType) {
			case 'INSERT':
      if (withinRange(newRecord.incoming_date)) {
        incomingItems = [newRecord, ...incomingItems];
      }
				showMessage('새 입고가 등록되었습니다.', 'success');
				break;
			case 'UPDATE':
      if (withinRange(newRecord.incoming_date)) {
        const index = incomingItems.findIndex(item => item.id === newRecord.id);
        if (index !== -1) {
          incomingItems[index] = newRecord;
        } else {
          incomingItems = [newRecord, ...incomingItems];
        }
      } else {
        // 범위 밖으로 이동한 경우 목록에서 제거
        incomingItems = incomingItems.filter(item => item.id !== newRecord.id);
      }
				break;
			case 'DELETE':
				incomingItems = incomingItems.filter(item => item.id !== oldRecord.id);
				showMessage('입고 기록이 삭제되었습니다.', 'info');
				break;
		}

		// 통계 재계산
		updateStats();
	}

	// 통계 업데이트
	function updateStats() {
		stats = {
			total_items: incomingItems.length,
			total_weight: incomingItems.reduce((sum, item) => sum + (Number(item.weight_kg) || 0), 0),
			total_value: incomingItems.reduce((sum, item) => sum + (Number(item.total_price) || 0), 0),
			avg_unit_price: incomingItems.length > 0
				? Math.round(incomingItems.reduce((sum, item) => sum + (Number(item.unit_price) || 0), 0) / incomingItems.length)
				: 0
		};
	}

  // 날짜 유틸
  function fmt(date) {
    const y = date.getFullYear();
    const m = `${date.getMonth() + 1}`.padStart(2, '0');
    const d = `${date.getDate()}`.padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  function addMonths(date, months) {
    const d = new Date(date);
    d.setMonth(d.getMonth() + months);
    return d;
  }
  async function applyRange(s, e) {
    const params = new URLSearchParams({ start: s, end: e });
    await goto(`/admin/incoming?${params.toString()}` , { invalidateAll: true });
  }
  function onDateChange() {
    if (startDate && endDate) {
      const from = startDate > endDate ? endDate : startDate;
      const to = startDate > endDate ? startDate : endDate;
      applyRange(from, to);
    }
  }
  function onDateInput() {
    // 일부 브라우저에서 date picker 선택 직후 change가 늦게 발생할 수 있어 보조로 사용
    if (startDate && endDate) {
      const from = startDate > endDate ? endDate : startDate;
      const to = startDate > endDate ? startDate : endDate;
      applyRange(from, to);
    }
  }
  function applyCurrentRange() {
    if (!startDate || !endDate) return;
    const from = startDate > endDate ? endDate : startDate;
    const to = startDate > endDate ? startDate : endDate;
    applyRange(from, to);
  }
  function resetToDefault() {
    const end = new Date();
    const start = addMonths(end, -1);
    startDate = fmt(start);
    endDate = fmt(end);
    applyRange(startDate, endDate);
  }
  function quickSet(months) {
    const end = new Date();
    const start = addMonths(end, -months);
    startDate = fmt(start);
    endDate = fmt(end);
    applyRange(startDate, endDate);
  }

	// 메시지 표시
	function showMessage(message, type = 'success') {
		actionMessage = { text: message, type };
		setTimeout(() => {
			actionMessage = '';
		}, 3000);
	}

	// 필터링된 입고 목록
	let filteredItems = $derived(incomingItems.filter(item => {
		const matchesSearch = item.item_name.toLowerCase().includes(searchQuery.toLowerCase());

		if (selectedFilter === 'all') return matchesSearch;
		if (selectedFilter === 'recent') {
			const isRecent = new Date(item.incoming_date) > new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
			return matchesSearch && isRecent;
		}
		if (selectedFilter === 'this-month') {
			const now = new Date();
			const itemDate = new Date(item.incoming_date);
			const isThisMonth = itemDate.getMonth() === now.getMonth() && itemDate.getFullYear() === now.getFullYear();
			return matchesSearch && isThisMonth;
		}

		return matchesSearch;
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

	function formatWeight(weight) {
		return new Intl.NumberFormat('ko-KR', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		}).format(weight || 0);
	}

	// 삭제 확인 모달 열기
	function openDeleteConfirm(id) {
		deleteConfirmId = id;
	}

	// 삭제 확인 모달 닫기
	function closeDeleteConfirm() {
		deleteConfirmId = null;
	}

	// 삭제 처리
	function handleDeleteItem(id) {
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

	// 키보드 단축키
	function handleKeydown(event) {
		// ESC로 삭제 모달 닫기
		if (event.key === 'Escape' && deleteConfirmId) {
			closeDeleteConfirm();
		}
		// Ctrl/Cmd + K로 검색 포커스
		if ((event.ctrlKey || event.metaKey) && event.key === 'k') {
			event.preventDefault();
			document.getElementById('searchInput')?.focus();
		}
	}
</script>

<svelte:head>
	<title>입고 관리 - Metal Price Admin</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<div class="max-w-7xl">
	<!-- Header -->
	<div class="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
		<div>
			<h1 class="text-2xl font-bold notion-text-primary mb-2">📦 입고 관리</h1>
			<p class="notion-text-secondary">고철 입고 내역을 관리하고 조회합니다.</p>
		</div>
		<div>
			<a href="/admin/incoming/new" class="block">
				<button class="notion-button flex items-center justify-center gap-2 w-full md:w-auto">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clip-rule="evenodd" />
					</svg>
					<span>새 입고 등록</span>
				</button>
			</a>
		</div>
	</div>

	<!-- Search and Filter Bar -->
    <div class="notion-card mb-6">
		<div class="flex flex-col md:flex-row gap-4">
			<div class="flex-1 relative">
				<div class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clip-rule="evenodd" />
					</svg>
				</div>
				<input
					id="searchInput"
					type="text"
					bind:value={searchQuery}
					placeholder="상품명으로 검색... (Ctrl/Cmd + K)"
					class="w-full pl-10 pr-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 transition-shadow"
					aria-label="상품명 검색"
				/>
				{#if searchQuery}
					<button
						type="button"
						class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
						onclick={() => searchQuery = ''}
						aria-label="검색어 지우기"
					>
						<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
							<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
						</svg>
					</button>
				{/if}
			</div>
			<div class="relative">
				<select
					bind:value={selectedFilter}
					class="w-full md:w-auto pl-4 pr-10 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 notion-text-primary appearance-none cursor-pointer transition-shadow"
					aria-label="필터 선택"
				>
					<option value="all">전체</option>
					<option value="recent">최근 7일</option>
					<option value="this-month">이번 달</option>
				</select>
				<div class="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clip-rule="evenodd" />
					</svg>
				</div>
            </div>
		</div>
	</div>

	<!-- Date Range Bar -->
	<div class="notion-card mb-6">
		<div class="flex flex-col md:flex-row md:items-end gap-4">
			<div>
				<label for="startDate" class="block text-sm font-medium notion-text-secondary mb-1">시작일</label>
				<input
					id="startDate"
					type="date"
					bind:value={startDate}
					onchange={onDateChange}
            oninput={onDateInput}
					class="px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 w-44 md:w-52"
				/>
			</div>
			<div>
				<label for="endDate" class="block text-sm font-medium notion-text-secondary mb-1">종료일</label>
				<input
					id="endDate"
					type="date"
					bind:value={endDate}
					onchange={onDateChange}
            oninput={onDateInput}
					class="px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 w-44 md:w-52"
				/>
			</div>
        <div class="flex-1"></div>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50" onclick={() => quickSet(1)} aria-label="최근 1개월">1개월</button>
          <button type="button" class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50" onclick={() => quickSet(3)} aria-label="최근 3개월">3개월</button>
          <button type="button" class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50" onclick={() => quickSet(6)} aria-label="최근 6개월">6개월</button>
          <button type="button" class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50" onclick={() => quickSet(12)} aria-label="최근 1년">1년</button>
          <button type="button" class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50" onclick={applyCurrentRange} aria-label="기간 적용">적용</button>
          <button type="button" class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50" onclick={resetToDefault} aria-label="기간 초기화">초기화</button>
        </div>
		</div>
	</div>

	<!-- Summary Stats -->
	<div class="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 mb-8">
		<div class="notion-card text-center hover:shadow-md transition-shadow">
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">📊</span>
			</div>
			<div class="text-2xl font-bold notion-text-primary mb-1">{stats.total_items}</div>
			<div class="notion-text-secondary text-sm">총 입고 건수</div>
		</div>
		<div class="notion-card text-center hover:shadow-md transition-shadow">
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">⚖️</span>
			</div>
			<div class="text-2xl font-bold notion-text-primary mb-1">
				{formatWeight(stats.total_weight)} kg
			</div>
			<div class="notion-text-secondary text-sm">총 입고 중량</div>
		</div>
		<div class="notion-card text-center hover:shadow-md transition-shadow">
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">💰</span>
			</div>
			<div class="text-2xl font-bold notion-text-primary mb-1">
				{formatPrice(stats.total_value)}
			</div>
			<div class="notion-text-secondary text-sm">총 입고 금액</div>
		</div>
		<div class="notion-card text-center hover:shadow-md transition-shadow">
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">📈</span>
			</div>
			<div class="text-2xl font-bold notion-text-primary mb-1">
				{formatPrice(stats.avg_unit_price)}
			</div>
			<div class="notion-text-secondary text-sm">평균 단가</div>
		</div>
	</div>

	<!-- Incoming Items Table -->
	<div class="notion-card overflow-hidden">
		<div class="overflow-x-auto">
			<table class="w-full">
				<thead class="bg-gray-50 border-b border-gray-100">
					<tr>
						<th class="px-4 md:px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">
							입고일
						</th>
						<th class="px-4 md:px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">
							상품명
						</th>
						<th class="hidden sm:table-cell px-4 md:px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">
							거래처
						</th>
						<th class="px-4 md:px-6 py-3 text-right text-xs font-medium notion-text-secondary uppercase tracking-wider">
							중량 (kg)
						</th>
						<th class="hidden md:table-cell px-6 py-3 text-right text-xs font-medium notion-text-secondary uppercase tracking-wider">
							단가 (원/kg)
						</th>
						<th class="px-4 md:px-6 py-3 text-right text-xs font-medium notion-text-secondary uppercase tracking-wider">
							총 금액
						</th>
						<th class="hidden lg:table-cell px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">
							기타사항
						</th>
						<th class="px-4 md:px-6 py-3 text-center text-xs font-medium notion-text-secondary uppercase tracking-wider">
							작업
						</th>
					</tr>
				</thead>
				<tbody class="bg-white divide-y divide-gray-100">
					{#each filteredItems as item (item.id)}
						<tr class="hover:bg-gray-50 transition-colors">
							<td class="px-4 md:px-6 py-4 whitespace-nowrap text-sm notion-text-primary">
								{formatDate(item.incoming_date)}
							</td>
							<td class="px-4 md:px-6 py-4">
								<div class="text-sm font-medium notion-text-primary">{item.item_name}</div>
								<!-- 모바일에서 기타사항 표시 -->
								{#if item.notes}
									<div class="lg:hidden text-xs notion-text-tertiary mt-1 truncate max-w-[150px]">
										{item.notes}
									</div>
								{/if}
							</td>
							<td class="hidden sm:table-cell px-4 md:px-6 py-4 whitespace-nowrap text-sm notion-text-tertiary">
								{item.vendor_name || '-'}
							</td>
							<td class="px-4 md:px-6 py-4 whitespace-nowrap text-sm notion-text-primary text-right font-medium">
								{formatWeight(item.weight_kg)}
							</td>
							<td class="hidden md:table-cell px-6 py-4 whitespace-nowrap text-sm notion-text-secondary text-right">
								{formatPrice(item.unit_price)}
							</td>
							<td class="px-4 md:px-6 py-4 whitespace-nowrap text-sm font-semibold notion-text-primary text-right">
								{formatPrice(item.total_price)}
							</td>
							<td class="hidden lg:table-cell px-6 py-4 text-sm notion-text-tertiary max-w-xs truncate">
								{item.notes || '-'}
							</td>
							<td class="px-4 md:px-6 py-4 whitespace-nowrap text-center text-sm">
								<div class="flex justify-center gap-2">
                                    <a href="/admin/incoming/{item.id}" aria-label="입고 기록 수정">
                                        <button
                                            class="p-2 text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                                            aria-label="수정"
                                            title="수정"
                                            type="button"
                                        >
											<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
												<path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" />
											</svg>
										</button>
									</a>
									<button
										class="p-2 text-red-600 hover:bg-red-50 rounded-md transition-colors"
										onclick={() => openDeleteConfirm(item.id)}
										disabled={isSubmitting}
										aria-label="삭제"
										title="삭제"
									>
										<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
											<path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd" />
										</svg>
									</button>
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<!-- Empty State -->
		{#if filteredItems.length === 0}
			<div class="text-center py-16">
				{#if searchQuery}
					<div class="text-6xl mb-4">🔍</div>
					<p class="notion-text-secondary mb-2 text-lg">'{searchQuery}'에 대한 검색 결과가 없습니다.</p>
					<p class="notion-text-tertiary text-sm">다른 키워드로 검색해보세요.</p>
				{:else}
					<div class="text-6xl mb-4">📦</div>
					<p class="notion-text-secondary mb-2 text-lg">등록된 입고 내역이 없습니다.</p>
					<p class="notion-text-tertiary text-sm mb-6">첫 입고를 등록해보세요.</p>
					<a href="/admin/incoming/new">
						<button class="notion-button inline-flex items-center gap-2">
							<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
								<path fill-rule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clip-rule="evenodd" />
							</svg>
							<span>입고 등록하기</span>
						</button>
					</a>
				{/if}
			</div>
		{/if}
	</div>

	<!-- 삭제 확인 모달 -->
	{#if deleteConfirmId}
        <div
            class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50 animate-fade-in"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
            tabindex="-1"
        >
			<div
				class="bg-white rounded-lg shadow-xl max-w-md w-full p-6 animate-slide-up"
                role="document"
			>
				<div class="flex items-start gap-4">
					<div class="flex-shrink-0">
						<div class="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
							<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
							</svg>
            </div>
            <button
                type="button"
                class="absolute inset-0 w-full h-full cursor-default"
                aria-label="닫기"
                onclick={closeDeleteConfirm}
                onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); closeDeleteConfirm(); } }}
            ></button>
					</div>
					<div class="flex-1">
						<h3 id="delete-dialog-title" class="text-lg font-semibold notion-text-primary mb-2">
							입고 기록 삭제
						</h3>
						<p class="notion-text-secondary mb-6">
							정말로 이 입고 기록을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.
						</p>
						<div class="flex justify-end gap-3">
							<button
								type="button"
								class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded-md transition-colors"
								onclick={closeDeleteConfirm}
							>
								취소
							</button>
							<button
								type="button"
								class="px-4 py-2 text-sm bg-red-600 text-white hover:bg-red-700 rounded-md transition-colors"
								onclick={() => {
									handleDeleteItem(deleteConfirmId);
									closeDeleteConfirm();
								}}
								disabled={isSubmitting}
							>
								삭제
							</button>
						</div>
					</div>
				</div>
			</div>
		</div>
	{/if}

	<!-- 액션 메시지 표시 (Toast) -->
	{#if actionMessage}
		<div
			class="fixed bottom-4 right-4 z-50 animate-slide-up"
			role="alert"
		>
			<div
				class="flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg {
					actionMessage.type === 'success' ? 'bg-green-50 border border-green-200' :
					actionMessage.type === 'error' ? 'bg-red-50 border border-red-200' :
					'bg-blue-50 border border-blue-200'
				}"
			>
				{#if actionMessage.type === 'success'}
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-green-600" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
					</svg>
					<p class="text-green-800 font-medium">{actionMessage.text}</p>
				{:else if actionMessage.type === 'error'}
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-red-600" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
					</svg>
					<p class="text-red-800 font-medium">{actionMessage.text}</p>
				{:else}
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-blue-600" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd" />
					</svg>
					<p class="text-blue-800 font-medium">{actionMessage.text}</p>
				{/if}
			</div>
		</div>
	{/if}
</div>

<style>
	@keyframes fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes slide-up {
		from {
			transform: translateY(10px);
			opacity: 0;
		}
		to {
			transform: translateY(0);
			opacity: 1;
		}
	}

	.animate-fade-in {
		animation: fade-in 0.2s ease-out;
	}

	.animate-slide-up {
		animation: slide-up 0.3s ease-out;
	}
</style>
