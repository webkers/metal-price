<script>
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';

	let { data } = $props();
	let bid = $state(data.bid);

	// 폼 상태
	let announcementTitle = $state(bid.announcement_title);
	let regionSido = $state(bid.region_sido);
	let regionSigungu = $state(bid.region_sigungu || '');
	let winningAmount = $state(bid.winning_amount);
	let status = $state(bid.status);
	let memo = $state(bid.memo || '');

	// 물건 항목 상태
	let items = $state(
		(bid.winning_bid_items || []).map(item => ({
			id: item.id,
			item_name: item.item_name,
			quantity: item.quantity,
			collections: item.winning_bid_collections || []
		}))
	);

	// UI 상태
	let isSubmitting = $state(false);
	let errorMessage = $state('');
	let successMessage = $state('');
	let expandedItems = $state(new Set());
	let showBatchCollectionForm = $state(false);
	let batchCollectionDate = $state(new Date().toISOString().split('T')[0]);
	let batchCollectionMemo = $state('');
	let batchQuantities = $state({}); // { [itemId]: number }
	let deleteConfirmId = $state(null); // 삭제 확인할 수거 기록 id

	// 서버 data 갱신 시 동기화
	$effect(() => {
		const b = data.bid;
		bid = b;
		announcementTitle = b.announcement_title;
		regionSido = b.region_sido;
		regionSigungu = b.region_sigungu || '';
		winningAmount = b.winning_amount;
		status = b.status;
		memo = b.memo || '';
		items = (b.winning_bid_items || []).map(item => ({
			id: item.id,
			item_name: item.item_name,
			quantity: item.quantity,
			collections: item.winning_bid_collections || []
		}));
	});

	const sidoList = [
		'서울특별시', '부산광역시', '대구광역시', '인천광역시', '광주광역시',
		'대전광역시', '울산광역시', '세종특별자치시', '경기도', '강원특별자치도',
		'충청북도', '충청남도', '전북특별자치도', '전라남도', '경상북도',
		'경상남도', '제주특별자치도'
	];

	// 항목 추가/삭제
	function addItem() {
		items = [...items, { id: '', item_name: '', quantity: '', collections: [] }];
	}

	function removeItem(index) {
		if (items.length <= 1) return;
		items = items.filter((_, i) => i !== index);
	}

	// 수거 합계 계산
	function getCollectedTotal(collections) {
		return (collections || []).reduce((sum, c) => sum + c.collected_quantity, 0);
	}

	// 잔여수량 계산
	function getRemaining(item) {
		return item.quantity - getCollectedTotal(item.collections);
	}

	// 전체 진행률
	let totalProgress = $derived(() => {
		let total = 0, collected = 0;
		for (const item of items) {
			total += Number(item.quantity) || 0;
			collected += getCollectedTotal(item.collections);
		}
		return total > 0 ? Math.round((collected / total) * 100) : 0;
	});

	// 상태 뱃지
	function getStatusBadge(s) {
		switch (s) {
			case 'waiting': return { label: '수거 대기', class: 'bg-gray-100 text-gray-700' };
			case 'in_progress': return { label: '수거중', class: 'bg-blue-100 text-blue-700' };
			case 'completed': return { label: '수거 완료', class: 'bg-green-100 text-green-700' };
			default: return { label: s, class: 'bg-gray-100 text-gray-600' };
		}
	}

	// 금액 포맷
	function formatAmount(amount) {
		if (!amount && amount !== 0) return '-';
		return new Intl.NumberFormat('ko-KR').format(amount) + '원';
	}

	// 날짜 포맷
	function formatDate(dateStr) {
		if (!dateStr) return '-';
		return new Date(dateStr).toLocaleDateString('ko-KR');
	}

	// 토글 항목 확장
	function toggleExpand(itemId) {
		const next = new Set(expandedItems);
		if (next.has(itemId)) next.delete(itemId);
		else next.add(itemId);
		expandedItems = next;
	}

	// 일괄 수거 등록 폼 열기
	function openBatchCollectionForm() {
		const quantities = {};
		for (const item of items) {
			const remaining = getRemaining(item);
			quantities[item.id] = remaining > 0 ? remaining : 0;
		}
		batchQuantities = quantities;
		batchCollectionDate = new Date().toISOString().split('T')[0];
		batchCollectionMemo = '';
		showBatchCollectionForm = true;
	}

	let hasItemsToCollect = $derived(items.some(i => getRemaining(i) > 0));

	// 메시지 자동 제거
	function showSuccess(msg) {
		successMessage = msg;
		errorMessage = '';
		setTimeout(() => { successMessage = ''; }, 3000);
	}

	function showError(msg) {
		errorMessage = msg;
		successMessage = '';
	}

	// 수거 기록 삭제
	async function handleDeleteCollection(collectionId) {
		isSubmitting = true;
		try {
			const formData = new FormData();
			formData.append('collection_id', collectionId);
			const response = await fetch('?/deleteCollection', { method: 'POST', body: formData });
			const result = await response.json();

			if (result.type === 'failure') {
				showError(result.data?.error || '삭제에 실패했습니다');
			} else {
				showSuccess('수거 기록이 삭제되었습니다');
				await invalidateAll();
			}
		} catch {
			showError('서버 오류가 발생했습니다');
		} finally {
			isSubmitting = false;
			deleteConfirmId = null;
		}
	}
</script>

<svelte:head>
	<title>{bid.announcement_title} - 낙찰 수거관리</title>
</svelte:head>

<div class="max-w-4xl mx-auto">
	<!-- 헤더 -->
	<div class="flex items-center gap-3 mb-6">
		<a href="/admin/winning-bids" class="btn btn-sm btn-ghost">← 목록</a>
		<div class="flex-1">
			<h1 class="text-2xl font-bold notion-text-primary">낙찰 정보 수정</h1>
			<p class="notion-text-secondary text-sm mt-1">{bid.announcement_title}</p>
		</div>
		<span class="inline-block px-3 py-1 rounded-full text-sm font-medium {getStatusBadge(bid.status).class}">
			{getStatusBadge(bid.status).label}
		</span>
	</div>

	<!-- 메시지 -->
	{#if successMessage}
		<div class="mb-4 p-3 rounded-lg bg-green-50 text-green-700 text-sm">{successMessage}</div>
	{/if}
	{#if errorMessage}
		<div class="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">{errorMessage}</div>
	{/if}

	<!-- 낙찰 정보 수정 폼 -->
	<form
		method="POST"
		action="?/update"
		use:enhance={() => {
			isSubmitting = true;
			errorMessage = '';
			successMessage = '';

			return async ({ result, update }) => {
				isSubmitting = false;
				if (result.type === 'failure') {
					showError(result.data?.error || '수정에 실패했습니다');
					update({ reset: false });
				} else if (result.type === 'success') {
					showSuccess(result.data?.message || '수정되었습니다');
					await invalidateAll();
				}
			};
		}}
	>
		<div class="notion-card p-6 mb-6">
			<h2 class="text-lg font-semibold notion-text-primary mb-4">기본 정보</h2>

			<div class="space-y-4">
				<!-- 공고명 -->
				<div>
					<label for="announcement_title" class="block text-sm font-medium notion-text-secondary mb-1">
						공고명 <span class="text-red-500">*</span>
					</label>
					<input
						type="text"
						id="announcement_title"
						name="announcement_title"
						bind:value={announcementTitle}
						required
						class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
					/>
				</div>

				<!-- 지역 + 상태 -->
				<div class="grid grid-cols-3 gap-4">
					<div>
						<label for="region_sido" class="block text-sm font-medium notion-text-secondary mb-1">
							시도 <span class="text-red-500">*</span>
						</label>
						<select
							id="region_sido"
							name="region_sido"
							bind:value={regionSido}
							required
							class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
						>
							<option value="">선택</option>
							{#each sidoList as sido}
								<option value={sido}>{sido}</option>
							{/each}
						</select>
					</div>
					<div>
						<label for="region_sigungu" class="block text-sm font-medium notion-text-secondary mb-1">시군구</label>
						<input
							type="text"
							id="region_sigungu"
							name="region_sigungu"
							bind:value={regionSigungu}
							class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
						/>
					</div>
					<div>
						<label for="status" class="block text-sm font-medium notion-text-secondary mb-1">수거현황</label>
						<select
							id="status"
							name="status"
							bind:value={status}
							class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
						>
							<option value="waiting">수거 대기</option>
							<option value="in_progress">수거중</option>
							<option value="completed">수거 완료</option>
						</select>
					</div>
				</div>

				<!-- 낙찰금액 -->
				<div>
					<label for="winning_amount" class="block text-sm font-medium notion-text-secondary mb-1">
						낙찰금액 (원) <span class="text-red-500">*</span>
					</label>
					<input
						type="number"
						id="winning_amount"
						name="winning_amount"
						bind:value={winningAmount}
						min="0"
						step="1"
						required
						class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
					/>
					{#if winningAmount}
						<p class="text-xs notion-text-tertiary mt-1">{formatAmount(winningAmount)}</p>
					{/if}
				</div>

				<!-- 메모 -->
				<div>
					<label for="memo" class="block text-sm font-medium notion-text-secondary mb-1">메모</label>
					<textarea
						id="memo"
						name="memo"
						bind:value={memo}
						rows="2"
						class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 resize-none"
					></textarea>
				</div>
			</div>

			<!-- 물건 항목 편집 -->
			<div class="mt-6 pt-6 border-t border-gray-100">
				<div class="flex items-center justify-between mb-4">
					<h3 class="text-base font-semibold notion-text-primary">물건 항목</h3>
					<button type="button" onclick={addItem} class="btn btn-xs bg-gray-100 hover:bg-gray-200 border-gray-200">
						+ 추가
					</button>
				</div>

				<div class="space-y-2">
					{#each items as item, index (item.id || index)}
						<div class="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
							<input type="hidden" name="item_id[]" value={item.id || ''} />
							<span class="text-xs font-medium notion-text-tertiary w-6 text-center">{index + 1}</span>
							<div class="flex-[3]">
								<input
									type="text"
									name="item_name[]"
									bind:value={item.item_name}
									placeholder="품목명"
									required
									class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
								/>
							</div>
							<div class="flex-1">
								<input
									type="number"
									name="item_quantity[]"
									bind:value={item.quantity}
									placeholder="수량"
									min="1"
									required
									class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
								/>
							</div>
							<button
								type="button"
								onclick={() => removeItem(index)}
								disabled={items.length <= 1}
								class="btn btn-sm btn-circle btn-ghost text-red-400 hover:text-red-600 disabled:opacity-30"
								title="삭제"
							>
								✕
							</button>
						</div>
					{/each}
				</div>
			</div>

			<div class="flex justify-end mt-6">
				<button
					type="submit"
					disabled={isSubmitting}
					class="btn btn-sm bg-blue-600 text-white hover:bg-blue-700 border-0 min-w-[120px]"
				>
					{isSubmitting ? '저장 중...' : '변경사항 저장'}
				</button>
			</div>
		</div>
	</form>

	<!-- 수거 기록 관리 -->
	<div class="notion-card p-6">
		<div class="flex items-center justify-between mb-4">
			<h2 class="text-lg font-semibold notion-text-primary">수거 기록</h2>
			<div class="flex items-center gap-3">
				<div class="flex items-center gap-2">
					<div class="w-24 h-2 bg-gray-100 rounded-full overflow-hidden">
						<div
							class="h-full rounded-full transition-all {totalProgress() >= 100 ? 'bg-green-500' : 'bg-blue-500'}"
							style="width: {totalProgress()}%"
						></div>
					</div>
					<span class="text-sm font-medium notion-text-secondary">{totalProgress()}%</span>
				</div>
				{#if hasItemsToCollect}
					<button
						type="button"
						onclick={openBatchCollectionForm}
						class="btn btn-sm bg-blue-600 text-white hover:bg-blue-700 border-0"
					>
						수거 등록
					</button>
				{/if}
			</div>
		</div>

		<!-- 일괄 수거 등록 폼 -->
		{#if showBatchCollectionForm}
			<div class="mb-4 border border-blue-200 rounded-lg overflow-hidden bg-blue-50/50">
				<form
					method="POST"
					action="?/addCollection"
					use:enhance={({ formData }) => {
						const collectionItems = items
							.filter(item => getRemaining(item) > 0)
							.map(item => ({
								winning_bid_item_id: item.id,
								collected_quantity: Number(batchQuantities[item.id]) || 0
							}))
							.filter(ci => ci.collected_quantity > 0);
						formData.set('collection_items', JSON.stringify(collectionItems));
						isSubmitting = true;
						return async ({ result }) => {
							isSubmitting = false;
							if (result.type === 'failure') {
								showError(result.data?.error || '등록에 실패했습니다');
							} else if (result.type === 'success') {
								showSuccess(result.data?.message || '수거 기록이 등록되었습니다');
								showBatchCollectionForm = false;
								await invalidateAll();
							}
						};
					}}
				>
					<!-- 공통 필드 -->
					<div class="flex items-end gap-3 p-4 border-b border-blue-100">
						<div class="flex-1">
							<label class="text-xs notion-text-tertiary block mb-1">수거 날짜</label>
							<input
								type="date"
								name="collection_date"
								bind:value={batchCollectionDate}
								required
								class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 bg-white"
							/>
						</div>
						<div class="flex-[2]">
							<label class="text-xs notion-text-tertiary block mb-1">메모 (선택)</label>
							<input
								type="text"
								name="collection_memo"
								bind:value={batchCollectionMemo}
								placeholder="메모"
								class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 bg-white"
							/>
						</div>
					</div>

					<!-- 항목별 수거 수량 테이블 -->
					<div class="overflow-x-auto">
						<table class="w-full">
							<thead>
								<tr class="bg-blue-50">
									<th class="text-left px-4 py-2 text-xs font-medium notion-text-tertiary">품목명</th>
									<th class="text-right px-4 py-2 text-xs font-medium notion-text-tertiary">등록량</th>
									<th class="text-right px-4 py-2 text-xs font-medium notion-text-tertiary">수거완료</th>
									<th class="text-right px-4 py-2 text-xs font-medium notion-text-tertiary">잔여</th>
									<th class="text-right px-4 py-2 text-xs font-medium notion-text-tertiary w-32">수거수량</th>
								</tr>
							</thead>
							<tbody>
								{#each items as item (item.id)}
									{@const collectedTotal = getCollectedTotal(item.collections)}
									{@const remaining = item.quantity - collectedTotal}
									{@const isComplete = remaining <= 0}
									<tr class="border-t border-blue-100/50">
										<td class="px-4 py-2 text-sm font-medium notion-text-primary">{item.item_name}</td>
										<td class="px-4 py-2 text-sm text-right notion-text-secondary">{item.quantity}</td>
										<td class="px-4 py-2 text-sm text-right text-blue-600 font-medium">{collectedTotal}</td>
										<td class="px-4 py-2 text-sm text-right {isComplete ? 'text-green-600' : 'text-orange-600'} font-medium">{remaining}</td>
										<td class="px-4 py-2 text-right">
											{#if isComplete}
												<span class="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">완료</span>
											{:else}
												<input
													type="number"
													bind:value={batchQuantities[item.id]}
													min="0"
													max={remaining}
													class="w-24 text-sm text-right border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 bg-white"
												/>
											{/if}
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>

					<!-- 버튼 -->
					<div class="flex justify-end gap-2 p-4 border-t border-blue-100">
						<button
							type="button"
							onclick={() => { showBatchCollectionForm = false; }}
							class="btn btn-sm btn-ghost"
						>
							취소
						</button>
						<button
							type="submit"
							disabled={isSubmitting}
							class="btn btn-sm bg-blue-600 text-white hover:bg-blue-700 border-0"
						>
							{isSubmitting ? '등록 중...' : '일괄 등록'}
						</button>
					</div>
				</form>
			</div>
		{/if}

		{#if items.length === 0}
			<p class="text-sm notion-text-tertiary text-center py-6">등록된 물건 항목이 없습니다</p>
		{:else}
			<div class="space-y-3">
				{#each items as item (item.id)}
					{@const collectedTotal = getCollectedTotal(item.collections)}
					{@const remaining = item.quantity - collectedTotal}
					{@const isComplete = remaining <= 0}
					{@const isExpanded = expandedItems.has(item.id)}

					<div class="border border-gray-100 rounded-lg overflow-hidden">
						<!-- 항목 헤더 -->
						<div class="flex items-center gap-4 p-4 bg-white hover:bg-gray-50/50 transition-colors">
							<button
								type="button"
								onclick={() => toggleExpand(item.id)}
								class="text-xs notion-text-tertiary hover:text-gray-700"
							>
								{isExpanded ? '▼' : '▶'}
							</button>
							<div class="flex-1">
								<span class="text-sm font-medium notion-text-primary">{item.item_name}</span>
							</div>
							<div class="text-sm notion-text-secondary">
								등록: <span class="font-medium">{item.quantity}</span>
							</div>
							<div class="text-sm notion-text-secondary">
								수거: <span class="font-medium text-blue-600">{collectedTotal}</span>
							</div>
							<div class="text-sm">
								{#if isComplete}
									<span class="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">완료</span>
								{:else}
									<span class="notion-text-secondary">잔여: <span class="font-medium text-orange-600">{remaining}</span></span>
								{/if}
							</div>
						</div>

						<!-- 수거 기록 목록 (펼치기) -->
						{#if isExpanded && item.collections && item.collections.length > 0}
							<div class="border-t border-gray-100">
								<table class="w-full">
									<thead>
										<tr class="bg-gray-50">
											<th class="text-left px-4 py-2 text-xs font-medium notion-text-tertiary">날짜</th>
											<th class="text-right px-4 py-2 text-xs font-medium notion-text-tertiary">수량</th>
											<th class="text-left px-4 py-2 text-xs font-medium notion-text-tertiary">메모</th>
											<th class="text-center px-4 py-2 text-xs font-medium notion-text-tertiary w-16"></th>
										</tr>
									</thead>
									<tbody>
										{#each item.collections as collection (collection.id)}
											<tr class="border-t border-gray-50 hover:bg-gray-50/50">
												<td class="px-4 py-2 text-sm notion-text-secondary">{formatDate(collection.collection_date)}</td>
												<td class="px-4 py-2 text-sm text-right font-medium notion-text-primary">{collection.collected_quantity}</td>
												<td class="px-4 py-2 text-sm notion-text-tertiary">{collection.memo || '-'}</td>
												<td class="px-4 py-2 text-center">
													<button
														onclick={() => { deleteConfirmId = collection.id; }}
														class="btn btn-xs btn-ghost text-red-400 hover:text-red-600"
														title="삭제"
													>
														🗑️
													</button>
												</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{:else if isExpanded}
							<div class="px-4 py-4 text-sm notion-text-tertiary text-center border-t border-gray-100">
								수거 기록이 없습니다
							</div>
						{/if}
					</div>
				{/each}
			</div>
		{/if}
	</div>
</div>

<!-- 수거 기록 삭제 확인 모달 -->
{#if deleteConfirmId}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/40" role="dialog" aria-modal="true">
		<div class="bg-white rounded-xl shadow-xl max-w-sm w-full mx-4 p-6">
			<h3 class="text-lg font-bold notion-text-primary mb-2">수거 기록 삭제</h3>
			<p class="text-sm notion-text-secondary mb-6">이 수거 기록을 삭제하시겠습니까?</p>
			<div class="flex justify-end gap-2">
				<button onclick={() => { deleteConfirmId = null; }} class="btn btn-sm btn-ghost">취소</button>
				<button
					onclick={() => handleDeleteCollection(deleteConfirmId)}
					disabled={isSubmitting}
					class="btn btn-sm bg-red-600 text-white hover:bg-red-700 border-0"
				>
					{isSubmitting ? '삭제 중...' : '삭제'}
				</button>
			</div>
		</div>
	</div>
{/if}
