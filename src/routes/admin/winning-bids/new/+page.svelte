<script>
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';

	let { data } = $props();

	const elevatorBidItemsInfo = data.elevatorBidItemsInfo;

	// URL query params에서 프리필 데이터 읽기
	const searchParams = $page.url.searchParams;
	const prefillTitle = searchParams.get('title') || '';
	const prefillSido = searchParams.get('sido') || '';
	const prefillSigungu = searchParams.get('sigungu') || '';
	const prefillAmount = searchParams.get('amount') || '';
	const prefillElevatorBidId = searchParams.get('elevator_bid_id') || '';

	// 폼 상태 (프리필 적용)
	let announcementTitle = $state(prefillTitle);
	let regionSido = $state(prefillSido);
	let regionSigungu = $state(prefillSigungu);
	let winningAmount = $state(prefillAmount);
	let memo = $state('');

	// 물건 항목 (동적)
	let items = $state([{ item_name: '', quantity: '' }]);

	// UI 상태
	let isSubmitting = $state(false);
	let errorMessage = $state('');

	// 시도 목록
	const sidoList = [
		'서울특별시', '부산광역시', '대구광역시', '인천광역시', '광주광역시',
		'대전광역시', '울산광역시', '세종특별자치시', '경기도', '강원특별자치도',
		'충청북도', '충청남도', '전북특별자치도', '전라남도', '경상북도',
		'경상남도', '제주특별자치도'
	];

	// 항목 추가
	function addItem() {
		items = [...items, { item_name: '', quantity: '' }];
	}

	// 항목 삭제
	function removeItem(index) {
		if (items.length <= 1) return;
		items = items.filter((_, i) => i !== index);
	}

	// 폼 검증
	function validateForm() {
		if (!announcementTitle.trim()) return '공고명을 입력해주세요';
		if (!regionSido) return '시도를 선택해주세요';
		if (!winningAmount || parseFloat(winningAmount) < 0) return '낙찰금액을 입력해주세요';

		for (let i = 0; i < items.length; i++) {
			if (!items[i].item_name.trim()) return `항목 ${i + 1}: 품목명을 입력해주세요`;
			if (!items[i].quantity || parseInt(items[i].quantity) <= 0) return `항목 ${i + 1}: 수량을 1 이상 입력해주세요`;
		}

		return null;
	}

	// 금액 포맷
	let formattedAmount = $derived(() => {
		const num = parseFloat(winningAmount);
		if (isNaN(num)) return '';
		return new Intl.NumberFormat('ko-KR').format(num);
	});
</script>

<svelte:head>
	<title>낙찰 등록 - 나경산업</title>
</svelte:head>

<div class="max-w-3xl mx-auto">
	<!-- 헤더 -->
	<div class="flex items-center gap-3 mb-6">
		<a href="/admin/winning-bids" class="btn btn-sm btn-ghost">← 목록</a>
		<div>
			<h1 class="text-2xl font-bold notion-text-primary">낙찰 등록</h1>
			<p class="notion-text-secondary text-sm mt-1">새로운 낙찰 정보를 등록합니다</p>
		</div>
	</div>

	<!-- 에러 메시지 -->
	{#if errorMessage}
		<div class="mb-4 p-3 rounded-lg bg-red-50 text-red-700 text-sm">
			{errorMessage}
		</div>
	{/if}

	<!-- 입찰정보에서 연동된 경우 안내 -->
	{#if prefillElevatorBidId}
		<div class="mb-4 p-3 rounded-lg bg-blue-50 text-blue-700 text-sm flex items-center gap-2">
			<span>📋</span>
			<span>입찰정보에서 연동된 데이터가 자동으로 입력되었습니다.</span>
		</div>
	{/if}

	<form
		method="POST"
		action="?/create"
		use:enhance={() => {
			// 클라이언트 검증
			const validationError = validateForm();
			if (validationError) {
				errorMessage = validationError;
				return ({ update }) => { update({ reset: false }); };
			}

			isSubmitting = true;
			errorMessage = '';

			return async ({ result, update }) => {
				isSubmitting = false;
				if (result.type === 'failure') {
					errorMessage = result.data?.error || '등록에 실패했습니다';
					update({ reset: false });
				} else if (result.type === 'redirect') {
					goto(result.location);
				}
			};
		}}
	>
		{#if prefillElevatorBidId}
			<input type="hidden" name="elevator_bid_id" value={prefillElevatorBidId} />
		{/if}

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
						placeholder="공고명을 입력하세요"
						required
						class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
					/>
				</div>

				<!-- 지역 -->
				<div class="grid grid-cols-2 gap-4">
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
							<option value="">선택하세요</option>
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
							placeholder="시군구 입력 (선택)"
							class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
						/>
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
						placeholder="0"
						min="0"
						step="1"
						required
						class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
					/>
					{#if winningAmount && !isNaN(parseFloat(winningAmount))}
						<p class="text-xs notion-text-tertiary mt-1">{formattedAmount()}원</p>
					{/if}
				</div>

				<!-- 메모 -->
				<div>
					<label for="memo" class="block text-sm font-medium notion-text-secondary mb-1">메모</label>
					<textarea
						id="memo"
						name="memo"
						bind:value={memo}
						rows="3"
						placeholder="메모 (선택)"
						class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 resize-none"
					></textarea>
				</div>
			</div>
		</div>

		<!-- 입찰 물건 참조 (읽기 전용) -->
		{#if elevatorBidItemsInfo?.length > 0}
			<div class="mb-6 border-l-4 border-blue-400 bg-blue-50/50 rounded-r-lg p-5">
				<div class="flex items-center gap-2 mb-3">
					<span class="text-base">🏗️</span>
					<h2 class="text-lg font-semibold notion-text-primary">입찰 물건 참조</h2>
					<span class="badge badge-sm bg-blue-100 text-blue-600 border-blue-200">읽기 전용</span>
				</div>
				<div class="overflow-x-auto">
					<table class="table table-sm w-full">
						<thead>
							<tr class="text-xs notion-text-tertiary">
								<th class="w-10 text-center">#</th>
								<th>무게타입</th>
								<th class="text-right">무게값</th>
								<th class="text-right">층수</th>
								<th class="text-right">대수</th>
							</tr>
						</thead>
						<tbody>
							{#each elevatorBidItemsInfo as item, i}
								<tr>
									<td class="text-center text-xs notion-text-tertiary">{i + 1}</td>
									<td>
										{#if item.weight_type === 'passenger'}
											<span class="badge badge-xs bg-green-100 text-green-700 border-green-200">인승</span>
										{:else if item.weight_type === 'freight'}
											<span class="badge badge-xs bg-orange-100 text-orange-700 border-orange-200">화물</span>
										{:else}
											<span class="badge badge-xs bg-gray-100 text-gray-700 border-gray-200">kg</span>
										{/if}
									</td>
									<td class="text-right">{item.weight_value ?? '-'}</td>
									<td class="text-right">{item.floors ?? '-'}층</td>
									<td class="text-right font-medium">{item.quantity ?? '-'}대</td>
								</tr>
							{/each}
						</tbody>
						<tfoot>
							<tr class="border-t font-semibold text-sm">
								<td colspan="4" class="text-right notion-text-secondary">총 대수</td>
								<td class="text-right">{elevatorBidItemsInfo.reduce((sum, item) => sum + (parseInt(item.quantity) || 0), 0)}대</td>
							</tr>
						</tfoot>
					</table>
				</div>
			</div>
		{/if}

		<!-- 물건 항목 -->
		<div class="notion-card p-6 mb-6">
			<div class="flex items-center justify-between mb-4">
				<h2 class="text-lg font-semibold notion-text-primary">물건 항목</h2>
				<button type="button" onclick={addItem} class="btn btn-sm bg-gray-100 hover:bg-gray-200 border-gray-200">
					+ 항목 추가
				</button>
			</div>

			<div class="space-y-3">
				{#each items as item, index (index)}
					<div class="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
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
							class="btn btn-sm btn-circle btn-ghost text-red-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30"
							title="삭제"
						>
							✕
						</button>
					</div>
				{/each}
			</div>
			<p class="text-xs notion-text-tertiary mt-3">최소 1개의 물건 항목이 필요합니다</p>
		</div>

		<!-- 제출 버튼 -->
		<div class="flex justify-end gap-3">
			<a href="/admin/winning-bids" class="btn btn-sm btn-ghost">취소</a>
			<button
				type="submit"
				disabled={isSubmitting}
				class="btn btn-sm bg-blue-600 text-white hover:bg-blue-700 border-0 min-w-[100px]"
			>
				{isSubmitting ? '등록 중...' : '등록하기'}
			</button>
		</div>
	</form>
</div>
