<script>
	import { goto, invalidateAll } from '$app/navigation';
	import AnnouncementContentModal from '$lib/components/elevator/AnnouncementContentModal.svelte';

	let { data } = $props();

	// 필터 상태
	let search = $state(data.filters.search);
	let status = $state(data.filters.status);
	let saleType = $state(data.filters.saleType);
	let regionSido = $state(data.filters.regionSido);
	let startDate = $state(data.filters.startDate);
	let endDate = $state(data.filters.endDate);

	// 삭제 확인 모달
	let deleteTargetId = $state(null);
	let showDeleteModal = $state(false);
	let isDeleting = $state(false);

	// 토스트 메시지
	let toastMessage = $state('');
	let toastType = $state('success');

	// 공고문 내용 모달
	let showAnnouncementModal = $state(false);
	let announcementModalContent = $state('');
	let announcementModalContentHtml = $state('');
	let announcementModalTitle = $state('');

	// 관리 메뉴
	let actionMenu = $state(null);

	// 테이블 상/하단 가로 스크롤 동기화
	let topScrollEl = $state(null);
	let tableScrollEl = $state(null);
	let tableEl = $state(null);
	let tableScrollWidth = $state(1);
	let isSyncingScroll = false;
	let deletedBidIds = $state([]);

	let deletedBids = $derived.by(() => {
		if (deletedBidIds.length === 0) return [];
		return (data.bids || []).filter((bid) => deletedBidIds.includes(bid.id));
	});

	let bids = $derived.by(() => {
		if (deletedBidIds.length === 0) return data.bids || [];
		return (data.bids || []).filter((bid) => !deletedBidIds.includes(bid.id));
	});

	let stats = $derived.by(() => {
		const currentStats = data.stats || {};
		const deletedQuantity = deletedBids.reduce((sum, bid) => sum + getTotalQuantity(bid.items_info), 0);
		const deletedOngoing = deletedBids.filter((bid) => bid.status === 'ongoing').length;
		const deletedCompleted = deletedBids.filter((bid) => bid.status === 'completed').length;

		return {
			...currentStats,
			total: Math.max((currentStats.total || 0) - deletedBids.length, 0),
			ongoing: Math.max((currentStats.ongoing || 0) - deletedOngoing, 0),
			completed: Math.max((currentStats.completed || 0) - deletedCompleted, 0),
			totalQuantity: Math.max((currentStats.totalQuantity || 0) - deletedQuantity, 0)
		};
	});

	let pagination = $derived.by(() => {
		const currentPagination = data.pagination || {};
		const totalCount = Math.max((currentPagination.totalCount || 0) - deletedBids.length, 0);
		const pageSize = currentPagination.pageSize || 12;

		return {
			...currentPagination,
			totalCount,
			totalPages: Math.ceil(totalCount / pageSize)
		};
	});

	let regions = $derived(data.regions || []);

	function updateTableScrollWidth() {
		tableScrollWidth = Math.max(tableEl?.scrollWidth || tableScrollEl?.scrollWidth || 1, 1);
	}

	function syncHorizontalScroll(source, target) {
		if (!source || !target || isSyncingScroll) return;

		isSyncingScroll = true;
		target.scrollLeft = source.scrollLeft;
		requestAnimationFrame(() => {
			isSyncingScroll = false;
		});
	}

	$effect(() => {
		if (!tableEl) return;

		updateTableScrollWidth();
		const resizeObserver = new ResizeObserver(updateTableScrollWidth);
		resizeObserver.observe(tableEl);

		return () => resizeObserver.disconnect();
	});

	function openActionMenu(event, bid) {
		const rect = event.currentTarget.getBoundingClientRect();
		const menuWidth = 176;
		const menuHeight = 144;
		const margin = 8;
		const left = Math.min(
			window.innerWidth - menuWidth - margin,
			Math.max(margin, rect.right - menuWidth)
		);
		const top = Math.min(
			window.innerHeight - menuHeight - margin,
			rect.bottom + 6
		);

		actionMenu = { bid, left, top };
	}

	function closeActionMenu() {
		actionMenu = null;
	}

	function showAnnouncement(bid) {
		if (!bid?.announcement_content) return;

		announcementModalContent = bid.announcement_content;
		announcementModalContentHtml = bid.announcement_content_html || '';
		announcementModalTitle = `공고문 - ${bid.complex_name || bid.announcement_title}`;
		showAnnouncementModal = true;
		closeActionMenu();
	}

	function goToEdit(bid) {
		if (!bid?.id) return;
		closeActionMenu();
		goto(`/admin/elevator-bids/${bid.id}`);
	}

	function confirmDeleteFromMenu(bid) {
		if (!bid?.id) return;
		closeActionMenu();
		confirmDelete(bid.id);
	}

	// 현재 필터 파라미터 빌드
	function buildFilterParams() {
		const params = new URLSearchParams();
		if (search) params.set('search', search);
		if (status) params.set('status', status);
		if (saleType) params.set('saleType', saleType);
		if (regionSido) params.set('region', regionSido);
		if (startDate) params.set('start', startDate);
		if (endDate) params.set('end', endDate);
		return params;
	}

	// 필터 적용 (1페이지로 이동)
	function applyFilters() {
		const params = buildFilterParams();
		goto(`/admin/elevator-bids?${params.toString()}`, { invalidateAll: true });
	}

	// 필터 초기화
	function resetFilters() {
		search = '';
		status = '';
		saleType = '';
		regionSido = '';
		startDate = '';
		endDate = '';
		goto('/admin/elevator-bids', { invalidateAll: true });
	}

	// 페이지 이동
	function goToPage(p) {
		const params = buildFilterParams();
		if (p > 1) params.set('page', p.toString());
		return goto(`/admin/elevator-bids?${params.toString()}`, { invalidateAll: true });
	}

	// 페이지 번호 목록 계산
	let pageNumbers = $derived.by(() => {
		const { page: currentPage, totalPages } = pagination;
		if (totalPages <= 7) {
			return Array.from({ length: totalPages }, (_, i) => i + 1);
		}
		const pages = [1, totalPages];
		for (let i = Math.max(2, currentPage - 2); i <= Math.min(totalPages - 1, currentPage + 2); i++) {
			if (!pages.includes(i)) {
				pages.push(i);
			}
		}
		return pages.sort((a, b) => a - b);
	});

	// 삭제 확인
	function confirmDelete(id) {
		deleteTargetId = id;
		showDeleteModal = true;
	}

	// 삭제 실행
	async function executeDelete() {
		if (!deleteTargetId) return;

		isDeleting = true;
		try {
			const formData = new FormData();
			formData.append('id', deleteTargetId);

			const response = await fetch('?/delete', {
				method: 'POST',
				body: formData
			});

			const result = await response.json();

			if (result.type === 'success' || result.data?.success) {
				const shouldMoveToPreviousPage = bids.length <= 1 && (pagination.page || 1) > 1;
				deletedBidIds = [...deletedBidIds, deleteTargetId];

				toastMessage = '삭제되었습니다.';
				toastType = 'success';
				if (shouldMoveToPreviousPage) {
					await goToPage((pagination.page || 1) - 1);
				} else {
					await invalidateAll();
				}
			} else {
				toastMessage = result.data?.error || '삭제에 실패했습니다.';
				toastType = 'error';
			}
		} catch (error) {
			console.error('삭제 오류:', error);
			toastMessage = '삭제 중 오류가 발생했습니다.';
			toastType = 'error';
		} finally {
			isDeleting = false;
			showDeleteModal = false;
			deleteTargetId = null;

			// 토스트 자동 숨김
			setTimeout(() => {
				toastMessage = '';
			}, 3000);
		}
	}

	// 상태 라벨
	function getStatusLabel(s) {
		return s === 'completed' ? '완료' : '진행중';
	}

	// 상태 배지 클래스
	function getStatusBadgeClass(s) {
		return s === 'completed' ? 'badge-success' : 'badge-warning';
	}

	// 날짜 포맷팅
	function formatDate(dateStr) {
		if (!dateStr) return '-';
		return new Date(dateStr).toLocaleDateString('ko-KR');
	}

	// 금액 포맷팅
	function formatCurrency(value) {
		if (!value && value !== 0) return '-';
		return new Intl.NumberFormat('ko-KR').format(value) + '원';
	}

	// 총대수 계산
	function getTotalQuantity(itemsInfo) {
		if (!itemsInfo || !Array.isArray(itemsInfo)) return 0;
		return itemsInfo.reduce((sum, item) => sum + (parseInt(item.quantity) || 0), 0);
	}

	// 1순위 낙찰업체
	function getFirstBidCompany(bidResults) {
		if (!bidResults || bidResults.length === 0) return null;
		const first = bidResults.find((r) => r.rank === 1);
		return first?.company_name;
	}

	// 1순위 낙찰금액
	function getFirstBidAmount(bidResults) {
		if (!bidResults || bidResults.length === 0) return null;
		const first = bidResults.find((r) => r.rank === 1);
		return first?.bid_amount;
	}

	// AI 예측 대당 금액
	function getAiPredictedPerUnit(analysis) {
		if (!analysis) return null;
		// 배열인 경우
		if (Array.isArray(analysis)) {
			return analysis[0]?.predicted_per_unit || null;
		}
		// 단일 객체인 경우
		return analysis.predicted_per_unit || null;
	}

	// 대당 금액 계산 (1순위 금액 / 총대수)
	function getPricePerUnit(bidResults, itemsInfo) {
		const firstAmount = getFirstBidAmount(bidResults);
		const totalQty = getTotalQuantity(itemsInfo);
		if (!firstAmount || !totalQty) return null;
		return Math.round(firstAmount / totalQty);
	}
</script>

<svelte:head>
	<title>{data.meta.title}</title>
</svelte:head>

<div class="container mx-auto px-4 py-6 max-w-7xl">
	<!-- 헤더 -->
	<div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
		<div>
			<h1 class="text-2xl font-bold">엘리베이터 입찰 관리</h1>
			<p class="text-gray-500 text-sm mt-1">엘리베이터 매입 입찰 기록을 관리합니다.</p>
		</div>
		<a href="/admin/elevator-bids/new" class="btn btn-primary">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
			</svg>
			신규 등록
		</a>
	</div>

	<!-- 통계 카드 -->
	<div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
		<div class="stat bg-base-100 rounded-lg shadow">
			<div class="stat-title">전체</div>
			<div class="stat-value text-primary">{stats.total}</div>
			<div class="stat-desc">건</div>
		</div>
		<div class="stat bg-base-100 rounded-lg shadow">
			<div class="stat-title">진행중</div>
			<div class="stat-value text-warning">{stats.ongoing}</div>
			<div class="stat-desc">건</div>
		</div>
		<div class="stat bg-base-100 rounded-lg shadow">
			<div class="stat-title">완료</div>
			<div class="stat-value text-success">{stats.completed}</div>
			<div class="stat-desc">건</div>
		</div>
		<div class="stat bg-base-100 rounded-lg shadow">
			<div class="stat-title">총 대수</div>
			<div class="stat-value">{stats.totalQuantity}</div>
			<div class="stat-desc">대</div>
		</div>
	</div>

	<!-- 필터 -->
	<div class="bg-base-100 rounded-lg shadow p-4 mb-6">
		<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
			<!-- 검색어 -->
			<div class="form-control">
				<label class="label" for="search">
					<span class="label-text">단지명 검색</span>
				</label>
				<input
					id="search"
					type="text"
					class="input input-bordered input-sm"
					placeholder="검색어 입력"
					bind:value={search}
					onkeydown={(e) => e.key === 'Enter' && applyFilters()}
				/>
			</div>

			<!-- 상태 -->
			<div class="form-control">
				<label class="label" for="status">
					<span class="label-text">상태</span>
				</label>
				<select id="status" class="select select-bordered select-sm" bind:value={status}>
					<option value="">전체</option>
					<option value="ongoing">진행중</option>
					<option value="completed">완료</option>
				</select>
			</div>

			<!-- 구분 -->
			<div class="form-control">
				<label class="label" for="saleType">
					<span class="label-text">구분</span>
				</label>
				<select id="saleType" class="select select-bordered select-sm" bind:value={saleType}>
					<option value="">전체</option>
					<option value="partial">부분매각</option>
					<option value="full">전체매각</option>
				</select>
			</div>

			<!-- 지역 -->
			<div class="form-control">
				<label class="label" for="region">
					<span class="label-text">지역</span>
				</label>
				<select id="region" class="select select-bordered select-sm" bind:value={regionSido}>
					<option value="">전체</option>
					{#each regions as region (region)}
						<option value={region}>{region}</option>
					{/each}
				</select>
			</div>

			<!-- 시작일 -->
			<div class="form-control">
				<label class="label" for="startDate">
					<span class="label-text">마감 시작일</span>
				</label>
				<input
					id="startDate"
					type="date"
					class="input input-bordered input-sm"
					bind:value={startDate}
				/>
			</div>

			<!-- 종료일 -->
			<div class="form-control">
				<label class="label" for="endDate">
					<span class="label-text">마감 종료일</span>
				</label>
				<input
					id="endDate"
					type="date"
					class="input input-bordered input-sm"
					bind:value={endDate}
				/>
			</div>
		</div>

		<div class="flex justify-end gap-2 mt-4">
			<button class="btn btn-sm btn-ghost" onclick={resetFilters}>초기화</button>
			<button class="btn btn-sm btn-primary" onclick={applyFilters}>검색</button>
		</div>
	</div>

	<!-- 목록 테이블 -->
	<div class="bg-base-100 rounded-lg shadow">
		<div
			class="overflow-x-auto overflow-y-hidden border-b border-base-200"
			bind:this={topScrollEl}
			onscroll={() => syncHorizontalScroll(topScrollEl, tableScrollEl)}
		>
			<div class="h-4" style={`width: ${tableScrollWidth}px;`}></div>
		</div>
		<div
			class="overflow-x-auto"
			bind:this={tableScrollEl}
			onscroll={() => syncHorizontalScroll(tableScrollEl, topScrollEl)}
		>
			<table class="table table-zebra" bind:this={tableEl}>
				<thead>
					<tr>
						<th>공고일</th>
						<th>마감일</th>
						<th>단지명</th>
						<th>지역</th>
						<th>총대수</th>
						<th>상태</th>
						<th>낙찰업체</th>
						<th>1순위 금액</th>
						<th>대당 금액</th>
						<th>관리</th>
					</tr>
				</thead>
				<tbody>
					{#each bids as bid (bid.id)}
						<tr>
							<td class="whitespace-nowrap">{formatDate(bid.announcement_date)}</td>
							<td class="whitespace-nowrap font-medium">{formatDate(bid.bid_deadline_date || bid.announcement_date)}</td>
							<td class="whitespace-nowrap">
								<a href="/admin/elevator-bids/{bid.id}" class="link link-hover font-medium">
									{bid.complex_name || bid.announcement_title || '-'}
								</a>
							</td>
							<td class="text-sm whitespace-nowrap">
								{bid.region_sido} {bid.region_sigungu}
								{#if bid.region_eupmyeondong}
									<br /><span class="text-gray-400">{bid.region_eupmyeondong}</span>
								{/if}
							</td>
							<td class="text-center font-medium whitespace-nowrap">{getTotalQuantity(bid.items_info)}대</td>
							<td class="whitespace-nowrap">
								<span class="badge {getStatusBadgeClass(bid.status)} badge-sm">
									{getStatusLabel(bid.status)}
								</span>
							</td>
							<td class="whitespace-nowrap">
								{#if getFirstBidCompany(bid.bid_results)}
									<span class="font-medium text-sm">{getFirstBidCompany(bid.bid_results)}</span>
								{:else}
									<span class="text-gray-400">-</span>
								{/if}
							</td>
							<td class="text-right whitespace-nowrap">
								{#if getFirstBidAmount(bid.bid_results)}
									{formatCurrency(getFirstBidAmount(bid.bid_results))}
								{:else}
									<span class="text-gray-400">-</span>
								{/if}
							</td>
							<td class="text-right whitespace-nowrap">
								{#if getPricePerUnit(bid.bid_results, bid.items_info)}
									<span class="font-medium text-primary">{formatCurrency(getPricePerUnit(bid.bid_results, bid.items_info))}</span>
								{:else}
									<span class="text-gray-400">-</span>
								{/if}
								{#if getAiPredictedPerUnit(bid.analysis)}
									<div class="text-xs text-gray-400">AI {formatCurrency(Math.round(getAiPredictedPerUnit(bid.analysis)))}</div>
								{/if}
							</td>
							<td class="whitespace-nowrap">
								<button
									type="button"
									class="btn btn-xs btn-ghost btn-square"
									onclick={(event) => openActionMenu(event, bid)}
									aria-haspopup="menu"
									aria-expanded={actionMenu?.bid?.id === bid.id}
									title="관리 메뉴"
								>
									<span class="sr-only">관리 메뉴 열기</span>
									<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 12h.01M12 12h.01M18 12h.01" />
									</svg>
								</button>
							</td>
						</tr>
					{:else}
						<tr>
							<td colspan="10" class="text-center py-8 text-gray-400">
								등록된 입찰 기록이 없습니다.
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</div>

	<!-- 페이지네이션 -->
	{#if pagination.totalPages > 1}
		<div class="flex justify-center items-center gap-1 mt-6">
			<button
				class="btn btn-sm btn-ghost"
				disabled={pagination.page <= 1}
				onclick={() => goToPage(pagination.page - 1)}
			>
				«
			</button>

			{#each pageNumbers as p, i (p)}
				{#if i > 0 && p - pageNumbers[i - 1] > 1}
					<span class="px-1 text-gray-400">…</span>
				{/if}
				<button
					class="btn btn-sm {pagination.page === p ? 'btn-primary' : 'btn-ghost'}"
					onclick={() => goToPage(p)}
				>
					{p}
				</button>
			{/each}

			<button
				class="btn btn-sm btn-ghost"
				disabled={pagination.page >= pagination.totalPages}
				onclick={() => goToPage(pagination.page + 1)}
			>
				»
			</button>

			<span class="text-sm text-gray-500 ml-2">
				{pagination.totalCount}건 중 {(pagination.page - 1) * pagination.pageSize + 1}-{Math.min(pagination.page * pagination.pageSize, pagination.totalCount)}
			</span>
		</div>
	{/if}
</div>

{#if actionMenu}
	<button
		type="button"
		class="fixed inset-0 z-40 cursor-default bg-transparent"
		onclick={closeActionMenu}
		aria-label="관리 메뉴 닫기"
	></button>
	<div
		class="fixed z-50 w-44 rounded-lg border border-base-300 bg-base-100 p-1 shadow-lg"
		style={`top: ${actionMenu.top}px; left: ${actionMenu.left}px;`}
		role="menu"
	>
		<button
			type="button"
			class="btn btn-ghost btn-sm w-full justify-start"
			onclick={() => showAnnouncement(actionMenu.bid)}
			disabled={!actionMenu.bid.announcement_content}
			role="menuitem"
		>
			<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
			</svg>
			공고문
		</button>
		<button
			type="button"
			class="btn btn-ghost btn-sm w-full justify-start"
			onclick={() => goToEdit(actionMenu.bid)}
			role="menuitem"
		>
			<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
			</svg>
			수정
		</button>
		<button
			type="button"
			class="btn btn-ghost btn-sm w-full justify-start text-error hover:bg-error/10"
			onclick={() => confirmDeleteFromMenu(actionMenu.bid)}
			role="menuitem"
		>
			<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M9 7h6m2 0H7m3 0V5a2 2 0 012-2h0a2 2 0 012 2v2" />
			</svg>
			삭제
		</button>
	</div>
{/if}

<!-- 삭제 확인 모달 -->
{#if showDeleteModal}
	<div class="modal modal-open">
		<div class="modal-box">
			<h3 class="font-bold text-lg">삭제 확인</h3>
			<p class="py-4">이 입찰 기록을 삭제하시겠습니까?<br />삭제된 데이터는 복구할 수 없습니다.</p>
			<div class="modal-action">
				<button class="btn btn-ghost" onclick={() => (showDeleteModal = false)} disabled={isDeleting}>
					취소
				</button>
				<button class="btn btn-error" onclick={executeDelete} disabled={isDeleting}>
					{#if isDeleting}
						<span class="loading loading-spinner loading-sm"></span>
					{/if}
					삭제
				</button>
			</div>
		</div>
		<button type="button" class="modal-backdrop" onclick={() => (showDeleteModal = false)} aria-label="삭제 확인 닫기"></button>
	</div>
{/if}

<!-- 토스트 메시지 -->
{#if toastMessage}
	<div class="toast toast-end">
		<div class="alert {toastType === 'success' ? 'alert-success' : 'alert-error'}">
			<span>{toastMessage}</span>
		</div>
	</div>
{/if}

<AnnouncementContentModal
	bind:show={showAnnouncementModal}
	content={announcementModalContent}
	contentHtml={announcementModalContentHtml}
	title={announcementModalTitle}
/>
