<script>
	/**
	 * 물건정보 다중 입력 에디터
	 *
	 * @typedef {Object} ItemInfo
	 * @property {'passenger'|'kg'} weight_type - 무게 타입 (인승/kg)
	 * @property {number} weight_value - 무게 값
	 * @property {number} floors - 층수
	 * @property {number} quantity - 대수
	 */

	/**
	 * @typedef {Object} Props
	 * @property {ItemInfo[]} items - 물건정보 배열
	 * @property {boolean} [disabled] - 비활성화 여부
	 */

	/** @type {Props} */
	let {
		items = $bindable([{ weight_type: 'passenger', weight_value: 0, floors: 0, quantity: 1 }]),
		disabled = false
	} = $props();

	// 총대수 자동 계산
	let totalQuantity = $derived(
		items.reduce((sum, item) => sum + (parseInt(item.quantity) || 0), 0)
	);

	// 항목 추가
	function addItem() {
		items = [...items, { weight_type: 'passenger', weight_value: 0, floors: 0, quantity: 1 }];
	}

	// 항목 삭제
	function removeItem(index) {
		if (items.length > 1) {
			items = items.filter((_, i) => i !== index);
		}
	}

	// 무게 타입 라벨
	function getWeightTypeLabel(type) {
		return type === 'passenger' ? '인승' : 'kg';
	}
</script>

<div class="space-y-4">
	<!-- 헤더 -->
	<div class="flex items-center justify-between">
		<h3 class="font-semibold text-gray-700">물건정보</h3>
		<div class="flex items-center gap-4">
			<span class="text-sm text-gray-500">
				총대수: <strong class="text-primary">{totalQuantity}</strong> 대
			</span>
			{#if !disabled}
				<button
					type="button"
					class="btn btn-sm btn-outline btn-primary"
					onclick={addItem}
				>
					+ 항목 추가
				</button>
			{/if}
		</div>
	</div>

	<!-- 물건정보 목록 -->
	<div class="space-y-3">
		{#each items as item, index}
			<div class="flex items-end gap-3 p-4 bg-base-200 rounded-lg">
				<!-- 번호 -->
				<div class="flex items-center justify-center w-8 h-10 bg-base-300 rounded text-sm font-medium">
					{index + 1}
				</div>

				<!-- 무게 타입 선택 -->
				<div class="form-control w-28">
					<label class="label py-1" for="weight-type-{index}">
						<span class="label-text text-xs">무게 타입</span>
					</label>
					<select
						id="weight-type-{index}"
						class="select select-bordered select-sm w-full"
						bind:value={item.weight_type}
						{disabled}
					>
						<option value="passenger">인승</option>
						<option value="kg">kg</option>
					</select>
				</div>

				<!-- 무게 값 -->
				<div class="form-control w-32">
					<label class="label py-1" for="weight-value-{index}">
						<span class="label-text text-xs">
							{item.weight_type === 'passenger' ? '인승' : '무게(kg)'}
						</span>
					</label>
					<div class="join">
						<input
							id="weight-value-{index}"
							type="number"
							class="input input-bordered input-sm join-item w-20"
							bind:value={item.weight_value}
							min="0"
							step={item.weight_type === 'passenger' ? '1' : '0.1'}
							placeholder="0"
							{disabled}
						/>
						<span class="btn btn-sm join-item no-animation bg-base-300 border-base-300">
							{getWeightTypeLabel(item.weight_type)}
						</span>
					</div>
				</div>

				<!-- 층수 -->
				<div class="form-control w-24">
					<label class="label py-1" for="floors-{index}">
						<span class="label-text text-xs">층수</span>
					</label>
					<div class="join">
						<input
							id="floors-{index}"
							type="number"
							class="input input-bordered input-sm join-item w-16"
							bind:value={item.floors}
							min="0"
							step="1"
							placeholder="0"
							{disabled}
						/>
						<span class="btn btn-sm join-item no-animation bg-base-300 border-base-300">층</span>
					</div>
				</div>

				<!-- 대수 -->
				<div class="form-control w-24">
					<label class="label py-1" for="quantity-{index}">
						<span class="label-text text-xs">대수</span>
					</label>
					<div class="join">
						<input
							id="quantity-{index}"
							type="number"
							class="input input-bordered input-sm join-item w-16"
							bind:value={item.quantity}
							min="1"
							step="1"
							placeholder="1"
							{disabled}
						/>
						<span class="btn btn-sm join-item no-animation bg-base-300 border-base-300">대</span>
					</div>
				</div>

				<!-- 삭제 버튼 -->
				{#if !disabled && items.length > 1}
					<button
						type="button"
						class="btn btn-sm btn-ghost btn-circle text-error"
						onclick={() => removeItem(index)}
						title="항목 삭제"
					>
						<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
						</svg>
					</button>
				{:else}
					<div class="w-10"></div>
				{/if}
			</div>
		{/each}
	</div>

	<!-- 안내 메시지 -->
	{#if items.length === 0}
		<div class="text-center py-8 text-gray-400">
			물건정보를 추가해주세요.
		</div>
	{/if}
</div>
