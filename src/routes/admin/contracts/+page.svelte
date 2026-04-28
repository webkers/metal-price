<script>
	import { goto } from '$app/navigation';
	import { deserialize } from '$app/forms';

	let { data } = $props();
	let contracts = $state(data.contracts || []);
	let estimates = $state(data.estimates || []);
	let stats = $state(data.stats || {});
	let estimateStats = $state(data.estimateStats || {});
	let filters = $state(data.filters || {});

	// UI 상태
	let activeTab = $state(filters.tab || 'contracts');
	let searchQuery = $state(filters.search || '');
	let statusFilter = $state(filters.status || 'all');
	let isSubmitting = $state(false);
	let actionMessage = $state('');
	let deleteConfirmId = $state(null);
	let deleteConfirmType = $state(null); // 'contract' or 'estimate'

	// 서버 데이터 동기화
	$effect(() => {
		contracts = data.contracts || [];
		estimates = data.estimates || [];
		stats = data.stats || {};
		estimateStats = data.estimateStats || {};
		filters = data.filters || {};
	});

	// 탭 전환
	async function switchTab(tab) {
		activeTab = tab;
		const params = new URLSearchParams();
		params.set('tab', tab);
		if (searchQuery) params.set('search', searchQuery);
		if (statusFilter !== 'all') params.set('status', statusFilter);
		await goto(`/admin/contracts?${params.toString()}`, { invalidateAll: true, noScroll: true });
	}

	// 검색 및 필터 적용
	async function applyFilters() {
		const params = new URLSearchParams();
		params.set('tab', activeTab);
		if (searchQuery) params.set('search', searchQuery);
		if (statusFilter !== 'all') params.set('status', statusFilter);
		await goto(`/admin/contracts?${params.toString()}`, { invalidateAll: true });
	}

	let searchTimeout = null;
	function onSearchInput() {
		clearTimeout(searchTimeout);
		searchTimeout = setTimeout(() => applyFilters(), 500);
	}

	async function onStatusChange() {
		await applyFilters();
	}

	function showMessage(message, type = 'success') {
		actionMessage = { text: message, type };
		setTimeout(() => { actionMessage = ''; }, 3000);
	}

	function openDeleteConfirm(id, type = 'contract') {
		deleteConfirmId = id;
		deleteConfirmType = type;
	}

	function closeDeleteConfirm() {
		deleteConfirmId = null;
		deleteConfirmType = null;
	}

	async function handleDelete(id) {
		isSubmitting = true;
		const action = deleteConfirmType === 'estimate' ? '?/deleteEstimate' : '?/delete';

		try {
			const formData = new FormData();
			formData.append('id', id);

			const response = await fetch(action, {
				method: 'POST',
				body: formData,
				headers: { 'x-sveltekit-action': 'true' }
			});

			const result = deserialize(await response.text());

			if (result.type === 'success') {
				if (deleteConfirmType === 'estimate') {
					estimates = estimates.filter(e => e.id !== id);
				} else {
					contracts = contracts.filter(c => c.id !== id);
				}
				showMessage(result.data?.message || '삭제되었습니다.', 'success');
			} else if (result.type === 'failure') {
				showMessage(result.data?.error || '삭제에 실패했습니다.', 'error');
			}
		} catch (error) {
			console.error('삭제 실패:', error);
			showMessage('서버 오류가 발생했습니다.', 'error');
		} finally {
			isSubmitting = false;
			closeDeleteConfirm();
		}
	}

	function formatDate(dateString) {
		if (!dateString) return '-';
		const date = new Date(dateString);
		return new Intl.DateTimeFormat('ko-KR', {
			year: 'numeric',
			month: 'short',
			day: 'numeric'
		}).format(date);
	}

	function formatTextLength(text) {
		if (!text) return '없음';
		const len = text.length;
		if (len < 1000) return `${len}자`;
		return `${(len / 1000).toFixed(1)}K자`;
	}

	function getFileIcon(type) {
		switch (type?.toLowerCase()) {
			case 'pdf': return '📕';
			case 'hwp': return '📘';
			case 'xlsx':
			case 'xls': return '📗';
			default: return '📄';
		}
	}

	function getTextStatusBadge(contract) {
		if (!contract.extracted_text) {
			return { text: '텍스트 없음', class: 'bg-gray-100 text-gray-600' };
		}
		const len = contract.extracted_text.length;
		if (len < 100) {
			return { text: '추출 실패', class: 'bg-yellow-100 text-yellow-700' };
		}
		return { text: formatTextLength(contract.extracted_text), class: 'bg-green-100 text-green-700' };
	}

	function handleKeydown(event) {
		if (event.key === 'Escape' && deleteConfirmId) {
			closeDeleteConfirm();
		}
		if ((event.ctrlKey || event.metaKey) && event.key === 'k') {
			event.preventDefault();
			document.getElementById('searchInput')?.focus();
		}
	}
</script>

<svelte:head>
	<title>계약서 관리 - Metal Price Admin</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<div class="max-w-7xl">
	<!-- Header -->
	<div class="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
		<div>
			<h1 class="text-2xl font-bold notion-text-primary mb-2">
				📄 계약서 / 산출 내역서 관리
			</h1>
			<p class="notion-text-secondary">
				계약서 샘플과 산출 내역서를 한 곳에서 관리합니다.
			</p>
		</div>
		{#if activeTab === 'contracts'}
			<a href="/admin/contracts/new">
				<button class="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clip-rule="evenodd" />
					</svg>
					<span>계약서 등록</span>
				</button>
			</a>
		{:else}
			<a href="/admin/contracts/estimates/new">
				<button class="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md transition-colors">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clip-rule="evenodd" />
					</svg>
					<span>산출 내역서 등록</span>
				</button>
			</a>
		{/if}
	</div>

	<!-- 탭 -->
	<div class="border-b border-gray-200 mb-6">
		<nav class="flex gap-1" role="tablist">
			<button
				type="button"
				role="tab"
				aria-selected={activeTab === 'contracts'}
				onclick={() => switchTab('contracts')}
				class="px-4 py-2 text-sm font-medium border-b-2 transition-colors {activeTab === 'contracts' ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}"
			>
				📄 계약서 <span class="ml-1 text-xs">({stats.total || 0})</span>
			</button>
			<button
				type="button"
				role="tab"
				aria-selected={activeTab === 'estimates'}
				onclick={() => switchTab('estimates')}
				class="px-4 py-2 text-sm font-medium border-b-2 transition-colors {activeTab === 'estimates' ? 'border-emerald-600 text-emerald-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}"
			>
				📊 산출 내역서 <span class="ml-1 text-xs">({estimateStats.total || 0})</span>
			</button>
		</nav>
	</div>

	<!-- 통계 카드 -->
	{#if activeTab === 'contracts'}
		<div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
			<div class="notion-card text-center p-4 hover:shadow-md transition-shadow">
				<div class="text-2xl font-bold text-gray-700">{stats.total || 0}</div>
				<div class="notion-text-secondary text-sm">전체</div>
			</div>
			<div class="notion-card text-center p-4 hover:shadow-md transition-shadow border-l-4 border-green-500">
				<div class="text-2xl font-bold text-green-600">{stats.withText || 0}</div>
				<div class="notion-text-secondary text-sm">텍스트 추출됨</div>
			</div>
			<div class="notion-card text-center p-4 hover:shadow-md transition-shadow">
				<div class="text-2xl font-bold text-red-500">📕 {stats.pdf || 0}</div>
				<div class="notion-text-secondary text-sm">PDF</div>
			</div>
			<div class="notion-card text-center p-4 hover:shadow-md transition-shadow">
				<div class="text-2xl font-bold text-blue-500">📘 {stats.hwp || 0}</div>
				<div class="notion-text-secondary text-sm">HWP</div>
			</div>
		</div>
	{:else}
		<div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
			<div class="notion-card text-center p-4 hover:shadow-md transition-shadow">
				<div class="text-2xl font-bold text-gray-700">{estimateStats.total || 0}</div>
				<div class="notion-text-secondary text-sm">전체</div>
			</div>
			<div class="notion-card text-center p-4 hover:shadow-md transition-shadow border-l-4 border-emerald-500">
				<div class="text-2xl font-bold text-emerald-600">{estimateStats.active || 0}</div>
				<div class="notion-text-secondary text-sm">활성</div>
			</div>
			<div class="notion-card text-center p-4 hover:shadow-md transition-shadow">
				<div class="text-2xl font-bold text-red-500">📕 {estimateStats.pdf || 0}</div>
				<div class="notion-text-secondary text-sm">PDF</div>
			</div>
			<div class="notion-card text-center p-4 hover:shadow-md transition-shadow">
				<div class="text-2xl font-bold text-emerald-500">📗 {estimateStats.excel || 0}</div>
				<div class="notion-text-secondary text-sm">엑셀</div>
			</div>
		</div>
	{/if}

	<!-- 검색/필터 -->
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
					oninput={onSearchInput}
					placeholder={activeTab === 'contracts' ? '제목, 업체명, 계약서 내용 검색... (Ctrl/Cmd + K)' : '제목, 업체명 검색... (Ctrl/Cmd + K)'}
					class="w-full pl-10 pr-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
				/>
				{#if searchQuery}
					<button type="button" class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600" onclick={() => { searchQuery = ''; applyFilters(); }}>
						<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
							<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
						</svg>
					</button>
				{/if}
			</div>
			<div class="relative">
				<select
					bind:value={statusFilter}
					onchange={onStatusChange}
					class="w-full md:w-auto pl-4 pr-10 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none cursor-pointer"
				>
					<option value="all">전체 상태</option>
					<option value="active">활성</option>
					<option value="archived">보관</option>
				</select>
				<div class="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clip-rule="evenodd" />
					</svg>
				</div>
			</div>
		</div>
	</div>

	<!-- 계약서 목록 -->
	{#if activeTab === 'contracts'}
		<div class="notion-card overflow-hidden">
			<div class="overflow-x-auto">
				<table class="w-full">
					<thead class="bg-gray-50 border-b border-gray-100">
						<tr>
							<th class="px-4 md:px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">계약서</th>
							<th class="hidden md:table-cell px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">업체명</th>
							<th class="hidden lg:table-cell px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">사업자번호</th>
							<th class="px-4 md:px-6 py-3 text-center text-xs font-medium notion-text-secondary uppercase tracking-wider">추출 텍스트</th>
							<th class="hidden lg:table-cell px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">등록일</th>
							<th class="px-4 md:px-6 py-3 text-center text-xs font-medium notion-text-secondary uppercase tracking-wider">작업</th>
						</tr>
					</thead>
					<tbody class="bg-white divide-y divide-gray-100">
						{#each contracts as contract (contract.id)}
							{@const textStatus = getTextStatusBadge(contract)}
							<tr class="hover:bg-gray-50 transition-colors">
								<td class="px-4 md:px-6 py-4">
									<div class="flex items-center gap-3">
										<span class="text-2xl">{getFileIcon(contract.source_file_type)}</span>
										<div class="min-w-0">
											<div class="font-medium notion-text-primary truncate max-w-[200px]" title={contract.title}>{contract.title}</div>
											<div class="md:hidden text-xs notion-text-tertiary">{contract.company_name}</div>
											{#if contract.source_file_name}
												<div class="text-xs notion-text-tertiary truncate max-w-[180px]" title={contract.source_file_name}>{contract.source_file_name}</div>
											{/if}
										</div>
									</div>
								</td>
								<td class="hidden md:table-cell px-6 py-4 whitespace-nowrap text-sm notion-text-primary">{contract.company_name}</td>
								<td class="hidden lg:table-cell px-6 py-4 whitespace-nowrap text-sm notion-text-tertiary">{contract.business_number || '-'}</td>
								<td class="px-4 md:px-6 py-4 text-center">
									<span class="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium {textStatus.class}">{textStatus.text}</span>
								</td>
								<td class="hidden lg:table-cell px-6 py-4 whitespace-nowrap text-sm notion-text-tertiary">{formatDate(contract.created_at)}</td>
								<td class="px-4 md:px-6 py-4 text-center">
									<div class="flex justify-center gap-1">
										<a href="/admin/contracts/{contract.id}" title="상세보기">
											<button class="p-2 text-blue-600 hover:bg-blue-50 rounded-md transition-colors">
												<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
													<path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" />
												</svg>
											</button>
										</a>
										<button class="p-2 text-red-600 hover:bg-red-50 rounded-md transition-colors" onclick={() => openDeleteConfirm(contract.id, 'contract')} disabled={isSubmitting} title="삭제">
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

			{#if contracts.length === 0}
				<div class="text-center py-16">
					{#if searchQuery || statusFilter !== 'all'}
						<div class="text-6xl mb-4">🔍</div>
						<p class="notion-text-secondary mb-2 text-lg">검색 조건에 맞는 계약서가 없습니다.</p>
					{:else}
						<div class="text-6xl mb-4">📄</div>
						<p class="notion-text-secondary mb-2 text-lg">등록된 계약서가 없습니다.</p>
						<p class="notion-text-tertiary text-sm mb-6">PDF 또는 HWP 파일을 업로드하면 텍스트가 자동 추출됩니다.</p>
						<a href="/admin/contracts/new">
							<button class="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md">계약서 등록</button>
						</a>
					{/if}
				</div>
			{/if}
		</div>
	{:else}
		<!-- 산출 내역서 목록 -->
		<div class="notion-card overflow-hidden">
			<div class="overflow-x-auto">
				<table class="w-full">
					<thead class="bg-gray-50 border-b border-gray-100">
						<tr>
							<th class="px-4 md:px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">산출 내역서</th>
							<th class="hidden md:table-cell px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">공급 업체</th>
							<th class="hidden lg:table-cell px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">문서 작성일</th>
							<th class="hidden md:table-cell px-6 py-3 text-center text-xs font-medium notion-text-secondary uppercase tracking-wider">AI 모델</th>
							<th class="hidden lg:table-cell px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider">등록일</th>
							<th class="px-4 md:px-6 py-3 text-center text-xs font-medium notion-text-secondary uppercase tracking-wider">작업</th>
						</tr>
					</thead>
					<tbody class="bg-white divide-y divide-gray-100">
						{#each estimates as estimate (estimate.id)}
							<tr class="hover:bg-gray-50 transition-colors">
								<td class="px-4 md:px-6 py-4">
									<div class="flex items-center gap-3">
										<span class="text-2xl">{getFileIcon(estimate.source_file_type)}</span>
										<div class="min-w-0">
											<div class="font-medium notion-text-primary truncate max-w-[240px]" title={estimate.title}>{estimate.title}</div>
											<div class="md:hidden text-xs notion-text-tertiary">{estimate.company_name || '-'}</div>
											{#if estimate.source_file_name}
												<div class="text-xs notion-text-tertiary truncate max-w-[200px]" title={estimate.source_file_name}>{estimate.source_file_name}</div>
											{/if}
										</div>
									</div>
								</td>
								<td class="hidden md:table-cell px-6 py-4 whitespace-nowrap text-sm notion-text-primary">{estimate.company_name || '-'}</td>
								<td class="hidden lg:table-cell px-6 py-4 whitespace-nowrap text-sm notion-text-tertiary">{estimate.document_date || '-'}</td>
								<td class="hidden md:table-cell px-6 py-4 text-center">
									{#if estimate.analysis_model}
										<span class="inline-flex px-2 py-0.5 text-xs bg-amber-50 text-amber-700 rounded-full">{estimate.analysis_model}</span>
									{:else}
										<span class="text-xs notion-text-tertiary">-</span>
									{/if}
								</td>
								<td class="hidden lg:table-cell px-6 py-4 whitespace-nowrap text-sm notion-text-tertiary">{formatDate(estimate.created_at)}</td>
								<td class="px-4 md:px-6 py-4 text-center">
									<div class="flex justify-center gap-1">
										<a href="/admin/contracts/estimates/{estimate.id}" title="상세보기">
											<button class="p-2 text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors">
												<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
													<path d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z" />
												</svg>
											</button>
										</a>
										<button class="p-2 text-red-600 hover:bg-red-50 rounded-md transition-colors" onclick={() => openDeleteConfirm(estimate.id, 'estimate')} disabled={isSubmitting} title="삭제">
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

			{#if estimates.length === 0}
				<div class="text-center py-16">
					{#if searchQuery || statusFilter !== 'all'}
						<div class="text-6xl mb-4">🔍</div>
						<p class="notion-text-secondary mb-2 text-lg">검색 조건에 맞는 산출 내역서가 없습니다.</p>
					{:else}
						<div class="text-6xl mb-4">📊</div>
						<p class="notion-text-secondary mb-2 text-lg">등록된 산출 내역서가 없습니다.</p>
						<p class="notion-text-tertiary text-sm mb-6">엑셀 또는 PDF 파일을 업로드하면 AI가 분석해 HTML로 변환합니다.</p>
						<a href="/admin/contracts/estimates/new">
							<button class="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md">산출 내역서 등록</button>
						</a>
					{/if}
				</div>
			{/if}
		</div>
	{/if}

	<!-- 삭제 확인 모달 -->
	{#if deleteConfirmId}
		<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50 animate-fade-in" role="dialog" aria-modal="true">
			<button type="button" class="absolute inset-0 w-full h-full cursor-default" onclick={closeDeleteConfirm}></button>
			<div class="bg-white rounded-lg shadow-xl max-w-md w-full p-6 animate-slide-up relative z-10">
				<div class="flex items-start gap-4">
					<div class="flex-shrink-0">
						<div class="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
							<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
							</svg>
						</div>
					</div>
					<div class="flex-1">
						<h3 class="text-lg font-semibold notion-text-primary mb-2">
							{deleteConfirmType === 'estimate' ? '산출 내역서 삭제' : '계약서 삭제'}
						</h3>
						<p class="notion-text-secondary mb-6">
							{#if deleteConfirmType === 'estimate'}
								원본 파일과 분석된 HTML/JSON이 모두 삭제됩니다. 정말 삭제하시겠습니까?
							{:else}
								정말로 이 계약서를 삭제하시겠습니까? 추출된 텍스트도 함께 삭제됩니다.
							{/if}
						</p>
						<div class="flex justify-end gap-3">
							<button type="button" class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded-md" onclick={closeDeleteConfirm}>취소</button>
							<button type="button" class="px-4 py-2 text-sm bg-red-600 text-white hover:bg-red-700 rounded-md" onclick={() => handleDelete(deleteConfirmId)} disabled={isSubmitting}>
								{isSubmitting ? '삭제 중...' : '삭제'}
							</button>
						</div>
					</div>
				</div>
			</div>
		</div>
	{/if}

	<!-- Toast -->
	{#if actionMessage}
		<div class="fixed bottom-4 right-4 z-50 animate-slide-up" role="alert">
			<div class="flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg {actionMessage.type === 'success' ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}">
				{#if actionMessage.type === 'success'}
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-green-600" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
					</svg>
					<p class="text-green-800 font-medium">{actionMessage.text}</p>
				{:else}
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-red-600" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
					</svg>
					<p class="text-red-800 font-medium">{actionMessage.text}</p>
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
		from { transform: translateY(10px); opacity: 0; }
		to { transform: translateY(0); opacity: 1; }
	}

	.animate-fade-in { animation: fade-in 0.2s ease-out; }
	.animate-slide-up { animation: slide-up 0.3s ease-out; }
</style>
