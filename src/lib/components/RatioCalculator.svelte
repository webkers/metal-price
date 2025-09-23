<script>
	// Props
	let { isOpen = $bindable(false), onApply } = $props();

	// 계산기 상태
	let totalWeight = $state('');
	let metalWeight = $state('');
	let calculatedRatio = $state(0);
	let errors = $state({});

	// 입력값 검증
	function validateInputs() {
		const newErrors = {};

		const total = parseFloat(totalWeight);
		const metal = parseFloat(metalWeight);

		if (!totalWeight || isNaN(total) || total <= 0) {
			newErrors.totalWeight = '전체 중량을 올바르게 입력해주세요.';
		}

		if (!metalWeight || isNaN(metal) || metal <= 0) {
			newErrors.metalWeight = '금속 중량을 올바르게 입력해주세요.';
		}

		if (total > 0 && metal > 0 && metal > total) {
			newErrors.metalWeight = '금속 중량이 전체 중량보다 클 수 없습니다.';
		}

		errors = newErrors;
		return Object.keys(newErrors).length === 0;
	}

	// 실시간 비율 계산
	$effect(() => {
		const total = parseFloat(totalWeight);
		const metal = parseFloat(metalWeight);

		if (total > 0 && metal > 0 && metal <= total) {
			calculatedRatio = (metal / total);
		} else {
			calculatedRatio = 0;
		}
	});

	// 적용 버튼 처리
	function handleApply() {
		if (validateInputs() && calculatedRatio > 0) {
			onApply?.(parseFloat(calculatedRatio.toFixed(3)));
			handleClose();
		}
	}

	// 다이얼로그 닫기
	function handleClose() {
		isOpen = false;
		totalWeight = '';
		metalWeight = '';
		calculatedRatio = 0;
		errors = {};
	}

	// 키보드 이벤트 처리
	function handleKeydown(event) {
		if (event.key === 'Escape') {
			handleClose();
		} else if (event.key === 'Enter' && event.ctrlKey) {
			handleApply();
		}
	}

	// 숫자만 입력 허용 (소수점 포함)
	function handleNumberInput(event) {
		const value = event.target.value;
		const regex = /^[0-9]*\.?[0-9]*$/;
		if (!regex.test(value)) {
			event.target.value = value.slice(0, -1);
		}
	}
</script>

<svelte:window on:keydown={handleKeydown} />

{#if isOpen}
	<!-- 다이얼로그 배경 -->
	<div
		class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
		role="dialog"
		aria-modal="true"
		aria-labelledby="calculator-title"
		onclick={(e) => e.target === e.currentTarget && handleClose()}
	>
		<!-- 다이얼로그 콘텐츠 -->
		<div
			class="bg-white rounded-lg shadow-lg max-w-md w-full mx-auto"
			onclick={(e) => e.stopPropagation()}
		>
			<!-- 헤더 -->
			<div class="flex items-center justify-between p-6 border-b">
				<h3 id="calculator-title" class="text-lg font-semibold text-gray-900">
					비율 계산기
				</h3>
				<button
					onclick={handleClose}
					class="text-gray-400 hover:text-gray-600 transition-colors"
					aria-label="닫기"
				>
					<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
					</svg>
				</button>
			</div>

			<!-- 본문 -->
			<div class="p-6 space-y-4">
				<p class="text-sm text-gray-600 mb-4">
					전체 중량과 해당 금속의 중량을 입력하면 비율을 자동으로 계산합니다.
				</p>

				<!-- 전체 중량 입력 -->
				<div>
					<label for="total-weight" class="block text-sm font-medium text-gray-700 mb-2">
						전체 중량 (kg) <span class="text-red-500">*</span>
					</label>
					<input
						id="total-weight"
						type="text"
						bind:value={totalWeight}
						placeholder="예: 1000"
						oninput={handleNumberInput}
						class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
						class:border-red-500={errors.totalWeight}
						autocomplete="off"
					/>
					{#if errors.totalWeight}
						<p class="mt-1 text-sm text-red-600">{errors.totalWeight}</p>
					{/if}
				</div>

				<!-- 금속 중량 입력 -->
				<div>
					<label for="metal-weight" class="block text-sm font-medium text-gray-700 mb-2">
						금속 중량 (kg) <span class="text-red-500">*</span>
					</label>
					<input
						id="metal-weight"
						type="text"
						bind:value={metalWeight}
						placeholder="예: 700"
						oninput={handleNumberInput}
						class="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
						class:border-red-500={errors.metalWeight}
						autocomplete="off"
					/>
					{#if errors.metalWeight}
						<p class="mt-1 text-sm text-red-600">{errors.metalWeight}</p>
					{/if}
				</div>

				<!-- 계산 결과 -->
				<div class="bg-blue-50 border border-blue-200 rounded-md p-4">
					<div class="flex justify-between items-center">
						<span class="text-sm font-medium text-blue-900">계산된 비율:</span>
						<span class="text-lg font-bold text-blue-900">
							{calculatedRatio > 0 ? calculatedRatio.toFixed(3) : '0.000'}
						</span>
					</div>
					{#if calculatedRatio > 0}
						<div class="mt-2 text-xs text-blue-700">
							{metalWeight}kg ÷ {totalWeight}kg = {calculatedRatio.toFixed(3)}
						</div>
					{/if}
					{#if calculatedRatio > 1}
						<div class="mt-2 text-xs text-red-600">
							⚠️ 비율이 1을 초과합니다. 입력값을 확인해주세요.
						</div>
					{/if}
				</div>

				<!-- 도움말 -->
				<div class="bg-gray-50 border border-gray-200 rounded-md p-3">
					<p class="text-xs text-gray-600">
						<strong>예시:</strong> 1000kg의 폐전선에서 구리가 700kg 포함되어 있다면<br>
						비율은 700 ÷ 1000 = 0.700 입니다.
					</p>
				</div>
			</div>

			<!-- 액션 버튼 -->
			<div class="flex justify-end gap-3 p-6 border-t bg-gray-50">
				<button
					onclick={handleClose}
					class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
				>
					취소
				</button>
				<button
					onclick={handleApply}
					disabled={calculatedRatio <= 0 || calculatedRatio > 1}
					class="px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-transparent rounded-md hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors"
				>
					적용 (Ctrl+Enter)
				</button>
			</div>
		</div>
	</div>
{/if}