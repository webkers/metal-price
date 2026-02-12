<script>
	/**
	 * 낙찰정보 다중 입력 에디터
	 *
	 * @typedef {Object} BidResult
	 * @property {number} rank - 순위 (자동 부여)
	 * @property {string} company_name - 업체명
	 * @property {number} bid_amount - 낙찰 금액
	 */

	/**
	 * @typedef {Object} Props
	 * @property {BidResult[]} results - 낙찰정보 배열
	 * @property {boolean} [disabled] - 비활성화 여부
	 * @property {boolean} [canGenerateContract] - 계약서 생성 가능 여부
	 * @property {(result: BidResult) => void} [onGenerateContract] - 계약서 생성 콜백
	 * @property {number} [totalQuantity] - 총 대수 (1대당 단가 계산용)
	 * @property {(result: BidResult) => void} [onRegisterWinningBid] - 낙찰 수거관리 등록 콜백
	 */

	/** @type {Props} */
	let {
		results = $bindable([]),
		disabled = false,
		canGenerateContract = false,
		onGenerateContract = () => {},
		totalQuantity = 0,
		onRegisterWinningBid
	} = $props();

	// 항목 추가 (순위 자동 부여)
	function addResult() {
		const nextRank = results.length + 1;
		results = [...results, { rank: nextRank, company_name: '', bid_amount: 0 }];
	}

	// 항목 삭제 및 순위 재정렬
	function removeResult(index) {
		results = results
			.filter((_, i) => i !== index)
			.map((item, i) => ({ ...item, rank: i + 1 }));
	}

	// 금액 포맷팅 (원화)
	function formatCurrency(value) {
		if (!value && value !== 0) return '';
		return new Intl.NumberFormat('ko-KR').format(value);
	}

	// 금액 입력 처리 (콤마 제거)
	function handleAmountInput(event, index) {
		const value = event.target.value.replace(/,/g, '');
		const numValue = parseInt(value) || 0;
		results[index].bid_amount = numValue;
	}
</script>

<div class="space-y-4">
	<!-- 헤더 -->
	<div class="flex items-center justify-between">
		<h3 class="font-semibold text-gray-700">낙찰정보</h3>
		{#if !disabled}
			<button
				type="button"
				class="btn btn-sm btn-outline btn-primary"
				onclick={addResult}
			>
				+ 업체 추가
			</button>
		{/if}
	</div>

	<!-- 비활성화 상태 안내 -->
	{#if disabled}
		<div class="alert alert-info">
			<svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-5 w-5" fill="none" viewBox="0 0 24 24">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
			</svg>
			<span>상태를 '완료'로 변경하면 낙찰정보를 입력할 수 있습니다.</span>
		</div>
	{/if}

	<!-- 낙찰정보 목록 -->
	{#if !disabled || results.length > 0}
		<div class="space-y-3">
			{#each results as result, index}
				<div class="flex items-end gap-3 p-4 bg-base-200 rounded-lg">
					<!-- 순위 (자동) -->
					<div class="form-control w-20">
						<label class="label py-1">
							<span class="label-text text-xs">순위</span>
						</label>
						<div class="flex items-center justify-center h-10 bg-primary text-primary-content rounded font-bold">
							{result.rank}위
						</div>
					</div>

					<!-- 업체명 -->
					<div class="form-control flex-1">
						<label class="label py-1" for="company-name-{index}">
							<span class="label-text text-xs">업체명 *</span>
						</label>
						<input
							id="company-name-{index}"
							type="text"
							class="input input-bordered input-sm w-full"
							bind:value={result.company_name}
							placeholder="업체명 입력"
							maxlength="200"
							disabled={disabled}
							required
						/>
					</div>

					<!-- 낙찰 금액 -->
					<div class="form-control w-48">
						<label class="label py-1" for="bid-amount-{index}">
							<span class="label-text text-xs">낙찰 금액 *</span>
						</label>
						<div class="join">
							<input
								id="bid-amount-{index}"
								type="text"
								class="input input-bordered input-sm join-item w-36 text-right"
								value={formatCurrency(result.bid_amount)}
								oninput={(e) => handleAmountInput(e, index)}
								placeholder="0"
								disabled={disabled}
								required
							/>
							<span class="btn btn-sm join-item no-animation bg-base-300 border-base-300">원</span>
						</div>
					</div>

					<!-- 1대당 단가 -->
					<div class="form-control w-40">
						<label class="label py-1">
							<span class="label-text text-xs">1대당 단가</span>
						</label>
						<div class="flex items-center h-8 px-2 text-right justify-end">
							{#if totalQuantity > 0 && result.bid_amount > 0}
								<span class="text-sm font-semibold text-primary">{formatCurrency(Math.round(result.bid_amount / totalQuantity))}원</span>
							{:else}
								<span class="text-sm text-gray-400">-</span>
							{/if}
						</div>
					</div>

					<!-- 액션 버튼들 -->
					<div class="flex items-center gap-1">
						<!-- 계약서 출력 버튼 -->
						{#if canGenerateContract && result.company_name}
							<button
								type="button"
								class="btn btn-sm btn-ghost btn-circle text-primary"
								onclick={() => onGenerateContract(result)}
								title="계약서 출력"
							>
								<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
								</svg>
							</button>
						{/if}

						<!-- 낙찰 수거관리 등록 버튼 -->
						{#if onRegisterWinningBid && result.company_name && result.bid_amount > 0}
							<button
								type="button"
								class="btn btn-sm btn-ghost btn-circle text-success"
								onclick={() => onRegisterWinningBid(result)}
								title="낙찰 수거관리 등록"
							>
								<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
								</svg>
							</button>
						{/if}

						<!-- 삭제 버튼 -->
						{#if !disabled}
							<button
								type="button"
								class="btn btn-sm btn-ghost btn-circle text-error"
								onclick={() => removeResult(index)}
								title="항목 삭제"
							>
								<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
								</svg>
							</button>
						{:else if !canGenerateContract && !onRegisterWinningBid}
							<div class="w-10"></div>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	{/if}

	<!-- 빈 상태 안내 -->
	{#if !disabled && results.length === 0}
		<div class="text-center py-8 text-gray-400 border-2 border-dashed border-gray-200 rounded-lg">
			<p class="mb-2">낙찰 업체 정보를 추가해주세요.</p>
			<button
				type="button"
				class="btn btn-sm btn-primary"
				onclick={addResult}
			>
				+ 첫 번째 업체 추가
			</button>
		</div>
	{/if}
</div>
