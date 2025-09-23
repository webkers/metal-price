<script>

	// Props - 서버에서 전달받은 데이터 사용
	let {
		selectedItem = null,
		allItems = [],
		allPrices = []
	} = $props();


	// 상태 관리
	let selectedItemId = $state(selectedItem?.id || '');
	let quantity = $state(1);
	let calculationResult = $state(null);
	let error = $state('');

	// 계산된 데이터 - $derived.by() 사용
	let metalPrices = $derived.by(() => {

		const priceMap = {};
		if (allPrices && Array.isArray(allPrices)) {
			allPrices.forEach((price) => {
				if (price && price.metal_name && price.price_per_kg) {
					priceMap[price.metal_name] = price.price_per_kg;
				}
			});
		}

		return priceMap;
	});


	let selectedItemData = $derived.by(() => {
		const found = allItems.find(item => item.id === selectedItemId) || null;
		return found;
	});

	// 초기화 로직
	$effect(() => {
		if (selectedItem) {
			selectedItemId = selectedItem.id;
			calculatePrice();
		}
	});

	// 가격 계산
	function calculatePrice() {

		if (!selectedItemData || !quantity || quantity <= 0) {
			calculationResult = null;
			return;
		}

		try {
			let baseValue = 0;
			const composition = selectedItemData.composition || {};
			const marginRate = selectedItemData.margin_rate || 0;


			// 각 금속의 가치 계산
			const metalBreakdown = [];
			Object.entries(composition).forEach(([metalName, ratio]) => {
				const price = metalPrices[metalName] || 0;
				const value = price * ratio * quantity;
				baseValue += value;


				if (value > 0) {
					metalBreakdown.push({
						metal: metalName,
						ratio: ratio,
						pricePerKg: price,
						value: value
					});
				}
			});

			// 마진율 적용 (할인율로 작동)
			const finalValue = baseValue * (1 - marginRate);
			const marginAmount = baseValue - finalValue; // 할인 금액

			calculationResult = {
				baseValue,
				marginRate: marginRate * 100, // 퍼센트로 변환
				marginAmount,
				finalValue,
				quantity,
				metalBreakdown,
				pricePerKg: finalValue / quantity
			};

		} catch (err) {
			error = '가격 계산에 실패했습니다.';
		}
	}

	// 수량 또는 선택된 상품이 변경될 때 자동 재계산
	$effect(() => {
		if (selectedItemData && quantity > 0) {
			calculatePrice();
		} else {
			calculationResult = null;
		}
	});

	function formatPrice(price) {
		return new Intl.NumberFormat('ko-KR', {
			style: 'currency',
			currency: 'KRW',
			minimumFractionDigits: 0
		}).format(price || 0);
	}

	function formatRatio(ratio) {
		return (ratio * 100).toFixed(1) + '%';
	}
</script>

<div class="notion-card max-w-2xl">
	<h2 class="text-xl font-bold notion-text-primary mb-6">고철 견적 계산기</h2>

	{#if error}
		<div class="bg-red-50 border border-red-200 rounded-md p-4 mb-6">
			<div class="flex items-start gap-3">
				<div class="flex-shrink-0">
					<svg class="w-5 h-5 text-red-400" fill="currentColor" viewBox="0 0 20 20">
						<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
					</svg>
				</div>
				<div class="flex-1">
					<h3 class="text-sm font-medium text-red-800 mb-1">계산 오류</h3>
					<p class="text-red-600 text-sm">{error}</p>
				</div>
			</div>
		</div>
	{/if}

	<!-- 상품 선택 -->
	<div class="mb-6">
		<label for="itemSelect" class="block text-sm font-medium notion-text-secondary mb-2">
			고철 품목 선택
		</label>
		<select
			id="itemSelect"
			bind:value={selectedItemId}
			class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
		>
			<option value="">품목을 선택하세요</option>
			{#each allItems as item}
				<option value={item.id}>{item.item_name}</option>
			{/each}
		</select>
	</div>

	<!-- 수량 입력 -->
	<div class="mb-6">
		<label for="quantity" class="block text-sm font-medium notion-text-secondary mb-2">
			수량 (kg)
		</label>
		<input
			type="number"
			id="quantity"
			bind:value={quantity}
			min="0.1"
			step="0.1"
			placeholder="1.0"
			class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
		/>
	</div>

	<!-- 계산 결과 -->
	{#if calculationResult}
		<div class="space-y-6">
			<!-- 선택된 상품 정보 -->
			<div class="bg-gray-50 border border-gray-200 rounded-md p-4">
				<h3 class="font-semibold notion-text-primary mb-3">선택된 상품</h3>
				<div class="space-y-2">
					<div class="flex justify-between">
						<span class="notion-text-secondary">상품명:</span>
						<span class="notion-text-primary">{selectedItemData.item_name}</span>
					</div>
					<div class="flex justify-between">
						<span class="notion-text-secondary">수량:</span>
						<span class="notion-text-primary">{calculationResult.quantity} kg</span>
					</div>
				</div>
			</div>

			<!-- 금속 구성 상세 -->
			<div class="bg-blue-50 border border-blue-200 rounded-md p-4">
				<h3 class="font-semibold text-blue-900 mb-3">금속 구성 및 가치</h3>
				<div class="space-y-2">
					{#each calculationResult.metalBreakdown as metal}
						<div class="flex justify-between items-center text-sm">
							<div class="flex items-center gap-2">
								<span class="text-blue-900">{metal.metal}</span>
								<span class="text-blue-700">({formatRatio(metal.ratio)})</span>
							</div>
							<div class="text-right">
								<div class="text-blue-900">{formatPrice(metal.value)}</div>
								<div class="text-xs text-blue-700">{formatPrice(metal.pricePerKg)}/kg</div>
							</div>
						</div>
					{/each}
				</div>
			</div>

			<!-- 가격 계산 결과 -->
			<div class="bg-green-50 border border-green-200 rounded-md p-4">
				<h3 class="font-semibold text-green-900 mb-4">견적 결과</h3>
				<div class="space-y-3">
					<div class="flex justify-between items-center">
						<span class="text-green-800">기본 가치:</span>
						<span class="text-green-900">{formatPrice(calculationResult.baseValue)}</span>
					</div>

					<div class="flex justify-between items-center">
						<span class="text-green-800">마진율:</span>
						<span class="text-green-900">{calculationResult.marginRate.toFixed(1)}%</span>
					</div>

					<div class="flex justify-between items-center">
						<span class="text-green-800">마진 금액:</span>
						<span class="text-orange-600">{formatPrice(calculationResult.marginAmount)}</span>
					</div>

					<hr class="border-green-300" />

					<div class="flex justify-between items-center">
						<span class="font-semibold text-green-900">최종 견적:</span>
						<span class="text-xl font-bold text-green-900">{formatPrice(calculationResult.finalValue)}</span>
					</div>

					<div class="text-center text-sm text-green-700 mt-2">
						kg당 {formatPrice(calculationResult.pricePerKg)}
					</div>
				</div>
			</div>

			<!-- 참고 사항 -->
			<div class="bg-yellow-50 border border-yellow-200 rounded-md p-4">
				<h4 class="font-medium text-yellow-900 mb-2">⚠️ 참고사항</h4>
				<ul class="text-sm text-yellow-800 space-y-1">
					<li>• 실제 거래 가격은 상품 상태, 시장 상황에 따라 달라질 수 있습니다.</li>
					<li>• 위 견적은 참고용이며, 정확한 가격은 현장 확인 후 결정됩니다.</li>
					<li>• 금속 가격은 실시간으로 변동될 수 있습니다.</li>
				</ul>
			</div>

			<!-- 디버그 정보 (개발 환경에서만 표시) -->
			{#if import.meta.env.DEV}
				<div class="bg-gray-50 border border-gray-200 rounded-md p-3 text-xs">
					<details>
						<summary class="cursor-pointer text-gray-600 hover:text-gray-800">🔧 디버그 정보</summary>
						<div class="mt-2 space-y-2 text-gray-700">
							<div class="grid grid-cols-2 gap-2">
								<div>• 서버 데이터 로드: {new Date().toLocaleString()}</div>
								<div>• 상품 수: {allItems.length}개</div>
								<div>• 가격 정보: {allPrices.length}개</div>
								<div>• 선택된 상품: {selectedItemData?.item_name || '없음'}</div>
								<div>• 금속 가격 매핑: {Object.keys(metalPrices).length}개</div>
							</div>
						</div>
					</details>
				</div>
			{/if}
		</div>
	{:else if selectedItemId && quantity > 0}
		<div class="text-center py-8 notion-text-secondary">
			견적을 계산하고 있습니다...
		</div>
	{:else}
		<div class="text-center py-8 notion-text-secondary">
			상품과 수량을 선택하면 견적이 표시됩니다.
		</div>
	{/if}
</div>