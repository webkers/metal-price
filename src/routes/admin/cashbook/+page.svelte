<script>
	import { enhance } from '$app/forms';
	import { supabase } from '$lib/supabase.js';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';

	// 서버에서 전달받은 데이터
	let { data } = $props();
	let transactions = $state(data.transactions || []);
	let stats = $state(data.stats || {});
	let safeBalance = $state(data.safeBalance || 0);
	let lastReset = $state(data.lastReset || null);
	let categories = $state(data.categories || []);
	let range = $state(data.range || {});

	// UI 상태
	let searchQuery = $state('');
	let typeFilter = $state('all');
	let methodFilter = $state('all');
	let isSubmitting = $state(false);
	let actionMessage = $state('');
	let deleteConfirmId = $state(null);
	let showResetModal = $state(false);
	let resetAmount = $state('');
	let resetNotes = $state('');

	// 날짜 범위 상태
	let startDate = $state(data.range?.start || '');
	let endDate = $state(data.range?.end || '');

	// 서버에서 data가 갱신되면 로컬 상태 동기화
	$effect(() => {
		const newData = data;
		const newRange = newData.range || {};
		transactions = newData.transactions || [];
		stats = newData.stats || {};
		safeBalance = newData.safeBalance || 0;
		lastReset = newData.lastReset || null;
		categories = newData.categories || [];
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
		if (!supabase) return;
		subscription = supabase
			.channel('transactions_changes')
			.on('postgres_changes', {
				event: '*',
				schema: 'public',
				table: 'transactions'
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
				if (withinRange(newRecord.transaction_date)) {
					transactions = [newRecord, ...transactions];
				}
				showMessage('새 거래가 등록되었습니다.', 'success');
				break;
			case 'UPDATE':
				if (withinRange(newRecord.transaction_date)) {
					const index = transactions.findIndex(item => item.id === newRecord.id);
					if (index !== -1) {
						transactions[index] = newRecord;
					} else {
						transactions = [newRecord, ...transactions];
					}
				} else {
					transactions = transactions.filter(item => item.id !== newRecord.id);
				}
				break;
			case 'DELETE':
				transactions = transactions.filter(item => item.id !== oldRecord.id);
				showMessage('거래 기록이 삭제되었습니다.', 'info');
				break;
		}
		updateStats();
	}

	// 통계 업데이트
	function updateStats() {
		stats = {
			total_count: transactions.length,
			total_income: transactions.reduce((sum, t) =>
				t.type === 'income' ? sum + Number(t.amount) : sum, 0),
			total_expense: transactions.reduce((sum, t) =>
				t.type === 'expense' ? sum + Number(t.amount) : sum, 0),
			net_amount: transactions.reduce((sum, t) =>
				t.type === 'income' ? sum + Number(t.amount) : sum - Number(t.amount), 0)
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
		await goto(`/admin/cashbook?${params.toString()}`, { invalidateAll: true });
	}
	function onDateChange() {
		if (startDate && endDate) {
			const from = startDate > endDate ? endDate : startDate;
			const to = startDate > endDate ? startDate : endDate;
			applyRange(from, to);
		}
	}
	function quickSet(months) {
		const end = new Date();
		const start = addMonths(end, -months);
		startDate = fmt(start);
		endDate = fmt(end);
		applyRange(startDate, endDate);
	}
	function resetToDefault() {
		const end = new Date();
		const start = addMonths(end, -1);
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

	// 필터링된 거래 목록
	let filteredItems = $derived(transactions.filter(item => {
		const matchesSearch = !searchQuery ||
			(item.category?.toLowerCase().includes(searchQuery.toLowerCase())) ||
			(item.notes?.toLowerCase().includes(searchQuery.toLowerCase()));

		const matchesType = typeFilter === 'all' || item.type === typeFilter;
		const matchesMethod = methodFilter === 'all' || item.method === methodFilter;

		return matchesSearch && matchesType && matchesMethod;
	}));

	// 필터링된 결과 기준 통계 (검색/필터 결과 반영)
	let filteredStats = $derived({
		total_count: filteredItems.length,
		total_income: filteredItems.reduce((sum, t) =>
			t.type === 'income' ? sum + Number(t.amount) : sum, 0),
		total_expense: filteredItems.reduce((sum, t) =>
			t.type === 'expense' ? sum + Number(t.amount) : sum, 0),
		net_amount: filteredItems.reduce((sum, t) =>
			t.type === 'income' ? sum + Number(t.amount) : sum - Number(t.amount), 0)
	});

	function formatDate(dateString) {
		const date = new Date(dateString);
		return new Intl.DateTimeFormat('ko-KR', {
			year: 'numeric',
			month: 'long',
			day: 'numeric'
		}).format(date);
	}

	function formatDateTime(dateString) {
		const date = new Date(dateString);
		return new Intl.DateTimeFormat('ko-KR', {
			year: 'numeric',
			month: 'long',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		}).format(date);
	}

	function formatPrice(price) {
		return new Intl.NumberFormat('ko-KR', {
			style: 'currency',
			currency: 'KRW',
			minimumFractionDigits: 0
		}).format(price || 0);
	}

	function getTypeLabel(type) {
		return type === 'income' ? '입금' : '출금';
	}

	function getTypeClass(type) {
		return type === 'income' ? 'text-green-600' : 'text-red-600';
	}

	function getMethodLabel(method) {
		switch (method) {
			case 'safe': return '금고';
			case 'transfer': return '이체';
			case 'other': return '기타';
			default: return method;
		}
	}

	// 삭제 확인 모달
	function openDeleteConfirm(id) {
		deleteConfirmId = id;
	}
	function closeDeleteConfirm() {
		deleteConfirmId = null;
	}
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

	// 금고 재설정 모달
	function openResetModal() {
		resetAmount = safeBalance.toString();
		resetNotes = '';
		showResetModal = true;
	}
	function closeResetModal() {
		showResetModal = false;
		resetAmount = '';
		resetNotes = '';
	}
	async function handleResetSafeBalance() {
		isSubmitting = true;
		try {
			const formData = new FormData();
			formData.append('reset_amount', resetAmount);
			formData.append('notes', resetNotes);

			const response = await fetch('?/resetSafeBalance', {
				method: 'POST',
				body: formData
			});

			const result = await response.json();
			if (response.ok && result.type !== 'failure') {
				showMessage('금고금액이 재설정되었습니다.', 'success');
				closeResetModal();
				// 페이지 새로고침
				await goto('/admin/cashbook', { invalidateAll: true });
			} else {
				showMessage(result?.data?.error || '재설정에 실패했습니다.', 'error');
			}
		} catch (err) {
			showMessage('오류가 발생했습니다.', 'error');
		} finally {
			isSubmitting = false;
		}
	}

	// 키보드 단축키
	function handleKeydown(event) {
		if (event.key === 'Escape') {
			if (deleteConfirmId) closeDeleteConfirm();
			if (showResetModal) closeResetModal();
		}
		if ((event.ctrlKey || event.metaKey) && event.key === 'k') {
			event.preventDefault();
			document.getElementById('searchInput')?.focus();
		}
	}
</script>

<svelte:head>
	<title>입출금 관리 - Metal Price Admin</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<div class="max-w-7xl">
	<!-- Header -->
	<div class="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
		<div>
			<h1 class="text-2xl font-bold notion-text-primary mb-2">💵 입출금 관리</h1>
			<p class="notion-text-secondary">입출금 내역을 관리하고 금고금액을 추적합니다.</p>
		</div>
		<div>
			<a href="/admin/cashbook/new" class="block">
				<button class="notion-button flex items-center justify-center gap-2 w-full md:w-auto">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clip-rule="evenodd" />
					</svg>
					<span>새 거래 등록</span>
				</button>
			</a>
		</div>
	</div>

	<!-- 금고금액 카드 -->
	<div class="notion-card mb-6 bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-200">
		<div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
			<div class="flex items-center gap-4">
				<div class="w-14 h-14 bg-blue-100 rounded-xl flex items-center justify-center">
					<span class="text-3xl">🏦</span>
				</div>
				<div>
					<div class="text-sm notion-text-secondary mb-1">현재 금고금액</div>
					<div class="text-3xl font-bold {safeBalance >= 0 ? 'text-blue-700' : 'text-red-600'}">
						{formatPrice(safeBalance)}
					</div>
					{#if lastReset}
						<div class="text-xs notion-text-tertiary mt-1">
							최근 재설정: {formatDateTime(lastReset.reset_at)}
						</div>
					{:else}
						<div class="text-xs notion-text-tertiary mt-1">
							재설정 기록 없음 (전체 금고 거래 합산)
						</div>
					{/if}
				</div>
			</div>
			<button
				type="button"
				class="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors flex items-center gap-2"
				onclick={openResetModal}
			>
				<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
					<path fill-rule="evenodd" d="M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.601 2.566 1 1 0 11-1.885.666A5.002 5.002 0 005.999 7H9a1 1 0 010 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm.008 9.057a1 1 0 011.276.61A5.002 5.002 0 0014.001 13H11a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0v-2.101a7.002 7.002 0 01-11.601-2.566 1 1 0 01.61-1.276z" clip-rule="evenodd" />
				</svg>
				<span>금고금액 재설정</span>
			</button>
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
					placeholder="카테고리, 비고로 검색... (Ctrl/Cmd + K)"
					class="w-full pl-10 pr-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
					aria-label="검색"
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
					bind:value={typeFilter}
					class="w-full md:w-auto pl-4 pr-10 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 notion-text-primary appearance-none cursor-pointer"
					aria-label="입금/출금 필터"
				>
					<option value="all">전체</option>
					<option value="income">입금</option>
					<option value="expense">출금</option>
				</select>
				<div class="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clip-rule="evenodd" />
					</svg>
				</div>
			</div>
			<div class="relative">
				<select
					bind:value={methodFilter}
					class="w-full md:w-auto pl-4 pr-10 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 notion-text-primary appearance-none cursor-pointer"
					aria-label="종류 필터"
				>
					<option value="all">전체 종류</option>
					<option value="safe">금고</option>
					<option value="transfer">이체</option>
					<option value="other">기타</option>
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
					class="px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 w-44"
				/>
			</div>
			<div>
				<label for="endDate" class="block text-sm font-medium notion-text-secondary mb-1">종료일</label>
				<input
					id="endDate"
					type="date"
					bind:value={endDate}
					onchange={onDateChange}
					class="px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 w-44"
				/>
			</div>
			<div class="flex-1"></div>
			<div class="flex flex-wrap gap-2">
				<button type="button" class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50" onclick={() => quickSet(1)}>1개월</button>
				<button type="button" class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50" onclick={() => quickSet(3)}>3개월</button>
				<button type="button" class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50" onclick={() => quickSet(6)}>6개월</button>
				<button type="button" class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50" onclick={resetToDefault}>초기화</button>
			</div>
		</div>
	</div>

	<!-- Summary Stats -->
	<div class="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 mb-8">
		<div class="notion-card text-center hover:shadow-md transition-shadow">
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">📊</span>
			</div>
			<div class="text-2xl font-bold notion-text-primary mb-1">{filteredStats.total_count}</div>
			<div class="notion-text-secondary text-sm">총 거래 건수</div>
		</div>
		<div class="notion-card text-center hover:shadow-md transition-shadow">
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">💰</span>
			</div>
			<div class="text-2xl font-bold text-green-600 mb-1">
				{formatPrice(filteredStats.total_income)}
			</div>
			<div class="notion-text-secondary text-sm">총 입금</div>
		</div>
		<div class="notion-card text-center hover:shadow-md transition-shadow">
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">💸</span>
			</div>
			<div class="text-2xl font-bold text-red-600 mb-1">
				{formatPrice(filteredStats.total_expense)}
			</div>
			<div class="notion-text-secondary text-sm">총 출금</div>
		</div>
		<div class="notion-card text-center hover:shadow-md transition-shadow">
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">📈</span>
			</div>
			<div class="text-2xl font-bold {filteredStats.net_amount >= 0 ? 'text-blue-600' : 'text-red-600'} mb-1">
				{formatPrice(filteredStats.net_amount)}
			</div>
			<div class="notion-text-secondary text-sm">순이익</div>
		</div>
	</div>

	<!-- Transactions Table -->
	<div class="notion-card overflow-hidden">
		<div class="overflow-x-auto">
			<table class="w-full">
				<thead class="bg-gray-50 border-b border-gray-100">
					<tr>
						<th class="px-4 md:px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">
							거래일
						</th>
						<th class="px-4 md:px-6 py-3 text-center text-xs font-medium notion-text-secondary uppercase tracking-wider">
							구분
						</th>
						<th class="px-4 md:px-6 py-3 text-center text-xs font-medium notion-text-secondary uppercase tracking-wider">
							종류
						</th>
						<th class="hidden sm:table-cell px-4 md:px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">
							카테고리
						</th>
						<th class="px-4 md:px-6 py-3 text-right text-xs font-medium notion-text-secondary uppercase tracking-wider">
							금액
						</th>
						<th class="hidden lg:table-cell px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">
							비고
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
								{formatDate(item.transaction_date)}
							</td>
							<td class="px-4 md:px-6 py-4 whitespace-nowrap text-center">
								<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium {item.type === 'income' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}">
									{getTypeLabel(item.type)}
								</span>
							</td>
							<td class="px-4 md:px-6 py-4 whitespace-nowrap text-center">
								<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">
									{getMethodLabel(item.method)}
								</span>
							</td>
							<td class="hidden sm:table-cell px-4 md:px-6 py-4 whitespace-nowrap text-sm notion-text-secondary">
								{item.category || '-'}
							</td>
							<td class="px-4 md:px-6 py-4 whitespace-nowrap text-sm font-semibold text-right {getTypeClass(item.type)}">
								{item.type === 'income' ? '+' : '-'}{formatPrice(item.amount)}
							</td>
							<td class="hidden lg:table-cell px-6 py-4 text-sm notion-text-tertiary max-w-xs truncate">
								{item.notes || '-'}
							</td>
							<td class="px-4 md:px-6 py-4 whitespace-nowrap text-center text-sm">
								<div class="flex justify-center gap-2">
									<a href="/admin/cashbook/{item.id}" aria-label="거래 기록 수정">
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
				{#if searchQuery || typeFilter !== 'all' || methodFilter !== 'all'}
					<div class="text-6xl mb-4">🔍</div>
					<p class="notion-text-secondary mb-2 text-lg">검색 결과가 없습니다.</p>
					<p class="notion-text-tertiary text-sm">다른 조건으로 검색해보세요.</p>
				{:else}
					<div class="text-6xl mb-4">💵</div>
					<p class="notion-text-secondary mb-2 text-lg">등록된 거래 내역이 없습니다.</p>
					<p class="notion-text-tertiary text-sm mb-6">첫 거래를 등록해보세요.</p>
					<a href="/admin/cashbook/new">
						<button class="notion-button inline-flex items-center gap-2">
							<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
								<path fill-rule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clip-rule="evenodd" />
							</svg>
							<span>거래 등록하기</span>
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
		>
			<div class="bg-white rounded-lg shadow-xl max-w-md w-full p-6 animate-slide-up">
				<div class="flex items-start gap-4">
					<div class="flex-shrink-0">
						<div class="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
							<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
							</svg>
						</div>
					</div>
					<div class="flex-1">
						<h3 id="delete-dialog-title" class="text-lg font-semibold notion-text-primary mb-2">
							거래 기록 삭제
						</h3>
						<p class="notion-text-secondary mb-6">
							정말로 이 거래 기록을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.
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

	<!-- 금고 재설정 모달 -->
	{#if showResetModal}
		<div
			class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50 animate-fade-in"
			role="dialog"
			aria-modal="true"
			aria-labelledby="reset-dialog-title"
		>
			<div class="bg-white rounded-lg shadow-xl max-w-md w-full p-6 animate-slide-up">
				<div class="flex items-center gap-3 mb-4">
					<div class="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center">
						<span class="text-xl">🏦</span>
					</div>
					<h3 id="reset-dialog-title" class="text-lg font-semibold notion-text-primary">
						금고금액 재설정
					</h3>
				</div>

				<p class="notion-text-secondary mb-4 text-sm">
					현재 금고금액: <span class="font-semibold">{formatPrice(safeBalance)}</span>
				</p>

				<div class="space-y-4">
					<div>
						<label for="resetAmount" class="block text-sm font-medium notion-text-secondary mb-1">
							새 금고금액 <span class="text-red-500">*</span>
						</label>
						<input
							id="resetAmount"
							type="number"
							bind:value={resetAmount}
							placeholder="금액 입력"
							class="w-full px-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>
					<div>
						<label for="resetNotes" class="block text-sm font-medium notion-text-secondary mb-1">
							재설정 사유
						</label>
						<textarea
							id="resetNotes"
							bind:value={resetNotes}
							placeholder="재설정 사유를 입력하세요 (선택사항)"
							rows="3"
							class="w-full px-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
						></textarea>
					</div>
				</div>

				<div class="flex justify-end gap-3 mt-6">
					<button
						type="button"
						class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded-md transition-colors"
						onclick={closeResetModal}
					>
						취소
					</button>
					<button
						type="button"
						class="px-4 py-2 text-sm bg-blue-600 text-white hover:bg-blue-700 rounded-md transition-colors"
						onclick={handleResetSafeBalance}
						disabled={isSubmitting || !resetAmount}
					>
						{isSubmitting ? '처리 중...' : '재설정'}
					</button>
				</div>
			</div>
		</div>
	{/if}

	<!-- 액션 메시지 표시 (Toast) -->
	{#if actionMessage}
		<div class="fixed bottom-4 right-4 z-50 animate-slide-up" role="alert">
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
		from { opacity: 0; }
		to { opacity: 1; }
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
