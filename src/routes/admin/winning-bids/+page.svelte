<script>
	import { goto } from '$app/navigation';

	let { data } = $props();
	let bids = $state(data.bids || []);
	let stats = $state(data.stats || {});
	let filters = $state(data.filters || {});
	let pagination = $state(data.pagination || {});

	// UI 상태
	let isSubmitting = $state(false);
	let actionMessage = $state('');
	let deleteConfirmId = $state(null);

	// 필터 상태
	let statusFilter = $state(filters.status || 'all');
	let sidoFilter = $state(filters.sido || '');
	let searchQuery = $state(filters.search || '');

	// 서버 data 갱신 시 동기화
	$effect(() => {
		bids = data.bids || [];
		stats = data.stats || {};
		filters = data.filters || {};
		pagination = data.pagination || {};
	});

	// 상태별 뱃지
	function getStatusBadge(status) {
		switch (status) {
			case 'waiting': return { label: '수거 대기', class: 'bg-gray-100 text-gray-700' };
			case 'in_progress': return { label: '수거중', class: 'bg-blue-100 text-blue-700' };
			case 'completed': return { label: '수거 완료', class: 'bg-green-100 text-green-700' };
			default: return { label: status, class: 'bg-gray-100 text-gray-600' };
		}
	}

	// 수거 진행률 계산
	function getCollectionProgress(items) {
		if (!items || items.length === 0) return { total: 0, collected: 0, percent: 0 };
		let total = 0;
		let collected = 0;
		for (const item of items) {
			total += item.quantity;
			if (item.winning_bid_collections) {
				for (const c of item.winning_bid_collections) {
					collected += c.collected_quantity;
				}
			}
		}
		const percent = total > 0 ? Math.round((collected / total) * 100) : 0;
		return { total, collected, percent };
	}

	// 금액 포맷
	function formatAmount(amount) {
		if (!amount && amount !== 0) return '-';
		return new Intl.NumberFormat('ko-KR').format(amount) + '원';
	}

	// 날짜 포맷
	function formatDate(dateStr) {
		if (!dateStr) return '-';
		return new Date(dateStr).toLocaleDateString('ko-KR', { year: 'numeric', month: '2-digit', day: '2-digit' });
	}

	// 필터 적용
	function applyFilters() {
		const params = new URLSearchParams();
		if (statusFilter !== 'all') params.set('status', statusFilter);
		if (sidoFilter) params.set('sido', sidoFilter);
		if (searchQuery) params.set('q', searchQuery);
		goto(`/admin/winning-bids?${params.toString()}`, { invalidateAll: true });
	}

	// 페이지 이동
	function goToPage(p) {
		const params = new URLSearchParams();
		if (statusFilter !== 'all') params.set('status', statusFilter);
		if (sidoFilter) params.set('sido', sidoFilter);
		if (searchQuery) params.set('q', searchQuery);
		if (p > 1) params.set('page', p.toString());
		goto(`/admin/winning-bids?${params.toString()}`, { invalidateAll: true });
	}

	// 삭제 처리
	async function handleDelete(id) {
		isSubmitting = true;
		actionMessage = '';

		try {
			const formData = new FormData();
			formData.append('id', id);

			const response = await fetch('?/delete', { method: 'POST', body: formData });
			const result = await response.json();

			if (result.type === 'failure') {
				actionMessage = result.data?.error || '삭제에 실패했습니다';
			} else {
				bids = bids.filter(b => b.id !== id);
				actionMessage = '';
				// 통계 갱신을 위해 페이지 새로고침
				goto('/admin/winning-bids', { invalidateAll: true });
			}
		} catch {
			actionMessage = '서버 오류가 발생했습니다';
		} finally {
			isSubmitting = false;
			deleteConfirmId = null;
		}
	}

	// 메시지 표시 후 자동 제거
	function showMessage(msg) {
		actionMessage = msg;
		setTimeout(() => { actionMessage = ''; }, 3000);
	}
</script>

<svelte:head>
	<title>낙찰 수거관리 - 나경산업</title>
</svelte:head>

<div class="max-w-7xl mx-auto">
	<!-- 헤더 -->
	<div class="flex items-center justify-between mb-6">
		<div>
			<h1 class="text-2xl font-bold notion-text-primary">낙찰 수거관리</h1>
			<p class="notion-text-secondary text-sm mt-1">낙찰 정보 등록 및 수거 현황을 관리합니다</p>
		</div>
		<a href="/admin/winning-bids/new" class="btn btn-sm bg-blue-600 text-white hover:bg-blue-700 border-0">
			+ 낙찰 등록
		</a>
	</div>

	<!-- 통계 카드 -->
	<div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
		<div class="notion-card p-4">
			<p class="text-xs notion-text-tertiary mb-1">전체</p>
			<p class="text-2xl font-bold notion-text-primary">{stats.total || 0}</p>
		</div>
		<div class="notion-card p-4">
			<p class="text-xs notion-text-tertiary mb-1">수거 대기</p>
			<p class="text-2xl font-bold text-gray-600">{stats.waiting || 0}</p>
		</div>
		<div class="notion-card p-4">
			<p class="text-xs notion-text-tertiary mb-1">수거중</p>
			<p class="text-2xl font-bold text-blue-600">{stats.in_progress || 0}</p>
		</div>
		<div class="notion-card p-4">
			<p class="text-xs notion-text-tertiary mb-1">수거 완료</p>
			<p class="text-2xl font-bold text-green-600">{stats.completed || 0}</p>
		</div>
	</div>

	<!-- 필터 영역 -->
	<div class="notion-card p-4 mb-6">
		<div class="flex flex-wrap items-end gap-3">
			<!-- 상태 필터 -->
			<div class="flex-1 min-w-[120px]">
				<label class="text-xs notion-text-tertiary block mb-1">상태</label>
				<select
					bind:value={statusFilter}
					onchange={applyFilters}
					class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
				>
					<option value="all">전체</option>
					<option value="waiting">수거 대기</option>
					<option value="in_progress">수거중</option>
					<option value="completed">수거 완료</option>
				</select>
			</div>

			<!-- 지역 필터 -->
			<div class="flex-1 min-w-[120px]">
				<label class="text-xs notion-text-tertiary block mb-1">지역</label>
				<select
					bind:value={sidoFilter}
					onchange={applyFilters}
					class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
				>
					<option value="">전체 지역</option>
					<option value="서울특별시">서울특별시</option>
					<option value="부산광역시">부산광역시</option>
					<option value="대구광역시">대구광역시</option>
					<option value="인천광역시">인천광역시</option>
					<option value="광주광역시">광주광역시</option>
					<option value="대전광역시">대전광역시</option>
					<option value="울산광역시">울산광역시</option>
					<option value="세종특별자치시">세종특별자치시</option>
					<option value="경기도">경기도</option>
					<option value="강원특별자치도">강원특별자치도</option>
					<option value="충청북도">충청북도</option>
					<option value="충청남도">충청남도</option>
					<option value="전북특별자치도">전북특별자치도</option>
					<option value="전라남도">전라남도</option>
					<option value="경상북도">경상북도</option>
					<option value="경상남도">경상남도</option>
					<option value="제주특별자치도">제주특별자치도</option>
				</select>
			</div>

			<!-- 검색 -->
			<div class="flex-[2] min-w-[200px]">
				<label class="text-xs notion-text-tertiary block mb-1">공고명 검색</label>
				<div class="flex gap-2">
					<input
						type="text"
						bind:value={searchQuery}
						onkeydown={(e) => { if (e.key === 'Enter') applyFilters(); }}
						placeholder="공고명을 입력하세요"
						class="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
					/>
					<button onclick={applyFilters} class="btn btn-sm bg-gray-100 hover:bg-gray-200 border-gray-200">
						검색
					</button>
				</div>
			</div>
		</div>
	</div>

	<!-- 메시지 -->
	{#if actionMessage}
		<div class="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">
			{actionMessage}
		</div>
	{/if}

	<!-- 테이블 -->
	<div class="notion-card overflow-hidden">
		{#if bids.length === 0}
			<div class="p-12 text-center">
				<p class="text-4xl mb-3">📭</p>
				<p class="notion-text-secondary">등록된 낙찰 정보가 없습니다</p>
				<a href="/admin/winning-bids/new" class="inline-block mt-4 text-sm text-blue-600 hover:underline">
					첫 낙찰 정보를 등록하세요
				</a>
			</div>
		{:else}
			<div class="overflow-x-auto">
				<table class="w-full">
					<thead>
						<tr class="border-b border-gray-100">
							<th class="text-left px-4 py-3 text-xs font-medium notion-text-tertiary">공고명</th>
							<th class="text-left px-4 py-3 text-xs font-medium notion-text-tertiary">지역</th>
							<th class="text-right px-4 py-3 text-xs font-medium notion-text-tertiary">낙찰금액</th>
							<th class="text-center px-4 py-3 text-xs font-medium notion-text-tertiary">물건수</th>
							<th class="text-center px-4 py-3 text-xs font-medium notion-text-tertiary">수거현황</th>
							<th class="text-center px-4 py-3 text-xs font-medium notion-text-tertiary">수거진행률</th>
							<th class="text-center px-4 py-3 text-xs font-medium notion-text-tertiary">등록일</th>
							<th class="text-center px-4 py-3 text-xs font-medium notion-text-tertiary">액션</th>
						</tr>
					</thead>
					<tbody>
						{#each bids as bid (bid.id)}
							{@const progress = getCollectionProgress(bid.winning_bid_items)}
							{@const badge = getStatusBadge(bid.status)}
							<tr class="border-b border-gray-50 hover:bg-gray-50/50 transition-colors">
								<td class="px-4 py-3">
									<a href="/admin/winning-bids/{bid.id}" class="text-sm font-medium notion-text-primary hover:text-blue-600 transition-colors">
										{bid.announcement_title}
									</a>
								</td>
								<td class="px-4 py-3 text-sm notion-text-secondary">
									{bid.region_sido}{bid.region_sigungu ? ` ${bid.region_sigungu}` : ''}
								</td>
								<td class="px-4 py-3 text-sm text-right font-medium notion-text-primary">
									{formatAmount(bid.winning_amount)}
								</td>
								<td class="px-4 py-3 text-sm text-center notion-text-secondary">
									{bid.winning_bid_items?.length || 0}건
								</td>
								<td class="px-4 py-3 text-center">
									<span class="inline-block px-2 py-0.5 rounded-full text-xs font-medium {badge.class}">
										{badge.label}
									</span>
								</td>
								<td class="px-4 py-3">
									<div class="flex items-center gap-2">
										<div class="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
											<div
												class="h-full rounded-full transition-all duration-300 {progress.percent >= 100 ? 'bg-green-500' : progress.percent > 0 ? 'bg-blue-500' : 'bg-gray-200'}"
												style="width: {progress.percent}%"
											></div>
										</div>
										<span class="text-xs notion-text-tertiary whitespace-nowrap">{progress.collected}/{progress.total}</span>
									</div>
								</td>
								<td class="px-4 py-3 text-xs text-center notion-text-tertiary">
									{formatDate(bid.created_at)}
								</td>
								<td class="px-4 py-3 text-center">
									<div class="flex items-center justify-center gap-1">
										<a href="/admin/winning-bids/{bid.id}" class="btn btn-xs btn-ghost" title="상세보기">
											📝
										</a>
										<button
											onclick={() => { deleteConfirmId = bid.id; }}
											class="btn btn-xs btn-ghost text-red-500"
											title="삭제"
										>
											🗑️
										</button>
									</div>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			<!-- 페이징 -->
			{#if pagination.totalPages > 1}
				<div class="flex items-center justify-center gap-1 p-4 border-t border-gray-100">
					<button
						onclick={() => goToPage(pagination.page - 1)}
						disabled={pagination.page <= 1}
						class="btn btn-xs btn-ghost"
					>
						◀
					</button>
					{#each Array(pagination.totalPages) as _, i}
						<button
							onclick={() => goToPage(i + 1)}
							class="btn btn-xs {pagination.page === i + 1 ? 'bg-blue-600 text-white border-0' : 'btn-ghost'}"
						>
							{i + 1}
						</button>
					{/each}
					<button
						onclick={() => goToPage(pagination.page + 1)}
						disabled={pagination.page >= pagination.totalPages}
						class="btn btn-xs btn-ghost"
					>
						▶
					</button>
				</div>
			{/if}
		{/if}
	</div>
</div>

<!-- 삭제 확인 모달 -->
{#if deleteConfirmId}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/40" role="dialog" aria-modal="true">
		<div class="bg-white rounded-xl shadow-xl max-w-sm w-full mx-4 p-6">
			<h3 class="text-lg font-bold notion-text-primary mb-2">삭제 확인</h3>
			<p class="text-sm notion-text-secondary mb-6">
				이 낙찰 정보와 관련된 모든 물건 항목 및 수거 기록이 함께 삭제됩니다. 삭제하시겠습니까?
			</p>
			<div class="flex justify-end gap-2">
				<button onclick={() => { deleteConfirmId = null; }} class="btn btn-sm btn-ghost">
					취소
				</button>
				<button
					onclick={() => handleDelete(deleteConfirmId)}
					disabled={isSubmitting}
					class="btn btn-sm bg-red-600 text-white hover:bg-red-700 border-0"
				>
					{isSubmitting ? '삭제 중...' : '삭제'}
				</button>
			</div>
		</div>
	</div>
{/if}
