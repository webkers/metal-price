<script>
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { supabase } from '$lib/supabase.js';
	import { validateItemName } from '$lib/validation/itemName.js';
	import { onMount } from 'svelte';
	import { enhance } from '$app/forms';
	import RatioCalculator from '$lib/components/RatioCalculator.svelte';

	// 서버에서 전달받은 데이터
	let { data } = $props();
	let item = $state(data.item);
	let prices = $state(data.prices || []);
	let categories = $state(data.categories || []);
	let selectedCategoryId = $state(data.item?.category_id || '');

	// 폼 상태 관리 (기존 데이터로 초기화)
	let itemName = $state(item.item_name || '');
	let description = $state(item.description || '');
	let imageFile = $state(null);
	let imageUrl = $state(item.image_url || '');
	let previewUrl = $state(item.image_url || '');
	let marginRate = $state((item.margin_rate || 0) * 100); // 소수점을 퍼센트로 변환
	let defaultWeight = $state(item.default_weight || 1.0); // 기본중량 (kg)

	// 기존 금속 구성을 배열로 변환
	let metalComposition = $state([]);
	let estimatedValue = $state(item.estimated_value_per_kg || 0);

	// UI 상태
	let isSubmitting = $state(false);
	let isDeleting = $state(false);
	let errors = $state({});
	let availableMetals = $state([]);

	// 비율 계산기 상태
	let isCalculatorOpen = $state(false);
	let currentCalculatorIndex = $state(-1);

	// 금속 가격 데이터
	let metalPrices = $state({});

	// 컴포넌트 마운트 시 초기화
	onMount(() => {
		initializeData();
	});

	// 데이터 초기화
	function initializeData() {
		// 금속 가격 데이터 초기화
		metalPrices = Object.fromEntries(
			prices.map(price => [price.metal_name, price.price_per_kg])
		);
		availableMetals = prices.map(price => price.metal_name);

		// 기존 금속 구성을 배열로 변환
		if (item.composition && typeof item.composition === 'object') {
			metalComposition = Object.entries(item.composition).map(([metalName, ratio]) => ({
				metalName,
				ratio: parseFloat(ratio) || 0
			}));
		}

		// 빈 구성이면 기본 하나 추가
		if (metalComposition.length === 0) {
			metalComposition = [{ metalName: '', ratio: 0 }];
		}

		// 초기 예상 가치 계산
		calculateEstimatedValue();
	}

	// 금속 구성 추가
	function addMetalComposition() {
		metalComposition = [...metalComposition, { metalName: '', ratio: 0 }];
	}

	// 금속 구성 제거
	function removeMetalComposition(index) {
		if (metalComposition.length > 1) {
			metalComposition = metalComposition.filter((_, i) => i !== index);
			calculateEstimatedValue();
		}
	}

	// 예상 가치 계산 (마진율 포함)
	function calculateEstimatedValue() {
		let baseValue = 0;
		const totalRatio = metalComposition.reduce((sum, comp) => sum + (parseFloat(comp.ratio) || 0), 0);

		// 비율 합이 1을 초과하면 경고
		if (totalRatio > 1) {
			errors.composition = '금속 구성 비율의 합이 1을 초과할 수 없습니다.';
		} else {
			delete errors.composition;
		}

		metalComposition.forEach(comp => {
			const price = metalPrices[comp.metalName] || 0;
			const ratio = parseFloat(comp.ratio) || 0;
			baseValue += price * ratio;
		});

		// 마진율 적용 (할인율로 작동): 최종가격 = 기본가격 × (1 - 마진율/100)
		const margin = parseFloat(marginRate) || 0;
		estimatedValue = Math.round(baseValue * (1 - margin / 100));
	}

	// 이미지 파일 선택 처리
	function handleImageChange(event) {
		const file = event.target.files[0];
		if (file) {
			imageFile = file;
			previewUrl = URL.createObjectURL(file);
		}
	}

	// 폼 검증
	function validateForm() {
		const newErrors = {};

		const itemNameValidation = validateItemName(itemName);
		if (!itemNameValidation.success) {
			newErrors.itemName = itemNameValidation.error;
		}

		// 마진율 검증
		const margin = parseFloat(marginRate);
		if (isNaN(margin) || margin < 0 || margin > 100) {
			newErrors.marginRate = '할인율은 0% ~ 100% 사이의 값이어야 합니다.';
		}

		// 기본중량 검증
		const weight = parseFloat(defaultWeight);
		if (isNaN(weight) || weight <= 0) {
			newErrors.defaultWeight = '기본중량은 0보다 큰 값이어야 합니다.';
		} else if (weight > 10000) {
			newErrors.defaultWeight = '기본중량은 10,000kg 이하여야 합니다.';
		}

		if (metalComposition.length === 0) {
			newErrors.composition = '최소 하나의 금속 구성을 입력해주세요.';
		}

		const totalRatio = metalComposition.reduce((sum, comp) => sum + (parseFloat(comp.ratio) || 0), 0);
		if (totalRatio <= 0) {
			newErrors.composition = '금속 구성 비율을 입력해주세요.';
		} else if (totalRatio > 1) {
			newErrors.composition = '금속 구성 비율의 합이 1을 초과할 수 없습니다.';
		}

		metalComposition.forEach((comp, index) => {
			if (!comp.metalName) {
				newErrors[`metal_${index}`] = '금속을 선택해주세요.';
			}
			if (comp.ratio <= 0) {
				newErrors[`ratio_${index}`] = '비율을 입력해주세요.';
			}
		});

		errors = newErrors;
		return Object.keys(newErrors).length === 0;
	}

	// 삭제 확인 및 처리
	function handleDelete() {
		if (confirm(`정말로 "${itemName}" 상품을 삭제하시겠습니까?`)) {
			isDeleting = true;

			// 삭제 폼 제출
			const deleteForm = document.createElement('form');
			deleteForm.method = 'POST';
			deleteForm.action = `?/delete`;
			document.body.appendChild(deleteForm);
			deleteForm.submit();
		}
	}

	// 금속 구성 또는 마진율 변경시 예상 가치 재계산
	$effect(() => {
		calculateEstimatedValue();
	});

	// 마진율 변경시에도 예상 가치 재계산
	$effect(() => {
		if (marginRate !== undefined) {
			calculateEstimatedValue();
		}
	});

	// 비율 계산기 열기
	function openCalculator(index) {
		currentCalculatorIndex = index;
		isCalculatorOpen = true;
	}

	// 계산 결과 적용
	function applyCalculatedRatio(ratio) {
		if (currentCalculatorIndex >= 0 && currentCalculatorIndex < metalComposition.length) {
			metalComposition[currentCalculatorIndex].ratio = ratio;
			calculateEstimatedValue();
		}
	}
</script>

<svelte:head>
	<title>상품 수정: {item.item_name} - Metal Price Admin</title>
</svelte:head>

<div class="max-w-4xl">
	<!-- Header -->
	<div class="flex items-center justify-between mb-8">
		<div>
			<h1 class="text-2xl font-bold notion-text-primary mb-2">상품 수정</h1>
			<p class="notion-text-secondary">"{item.item_name}" 상품의 정보를 수정합니다.</p>
		</div>
		<div class="flex gap-2">
			<a href="/admin/items">
				<button class="notion-button-secondary">
					← 목록으로
				</button>
			</a>
			<button
				class="px-4 py-2 text-sm border border-red-200 text-red-600 hover:bg-red-50 rounded-md transition-colors"
				onclick={handleDelete}
				disabled={isDeleting}
			>
				{#if isDeleting}
					삭제 중...
				{:else}
					🗑️ 삭제
				{/if}
			</button>
		</div>
	</div>

	<!-- 수정 폼 -->
	<form
		method="POST"
		action="?/update"
		enctype="multipart/form-data"
		use:enhance={({ formData }) => {
			if (!validateForm()) return;
			isSubmitting = true;

			// 금속 구성 데이터를 JSON으로 변환
			const composition = {};
			metalComposition.forEach(comp => {
				if (comp.metalName && comp.ratio > 0) {
					composition[comp.metalName] = parseFloat(comp.ratio);
				}
			});

			// formData에 composition 데이터 추가
			formData.set('composition', JSON.stringify(composition));

			// formData에 마진율 추가 (퍼센트를 소수점으로 변환)
			formData.set('margin_rate', (parseFloat(marginRate) / 100).toString());

			// 카테고리 추가
			formData.set('category_id', selectedCategoryId || '');

			return async ({ result, update }) => {
				await update();
				if (result.type === 'failure') {
					errors.submit = result.data?.error || '상품 수정에 실패했습니다.';
					if (result.data?.fieldErrors?.item_name) {
						errors.itemName = result.data.fieldErrors.item_name;
					}
				}
				isSubmitting = false;
			};
		}}
		class="space-y-8"
	>
		<!-- 기본 정보 섹션 -->
		<div class="notion-card">
			<h2 class="text-lg font-semibold notion-text-primary mb-6">기본 정보</h2>

			<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
				<!-- 카테고리 선택 -->
				<div class="lg:col-span-2">
					<label class="block text-sm font-medium notion-text-secondary mb-2">카테고리</label>
					<select
						name="category_id"
						bind:value={selectedCategoryId}
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					>
						<option value="">카테고리 선택 (선택 사항)</option>
						{#each categories as c}
							<option value={c.id}>{c.name}</option>
						{/each}
					</select>
				</div>
				<!-- 상품명 -->
				<div class="lg:col-span-2">
					<label for="itemName" class="block text-sm font-medium notion-text-secondary mb-2">
						상품명 <span class="text-red-500">*</span>
					</label>
					<input
						type="text"
						id="itemName"
						name="item_name"
						bind:value={itemName}
						placeholder="예: 폐전선 (소형)"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
						class:border-red-500={errors.itemName}
						required
					/>
					{#if errors.itemName}
						<p class="mt-1 text-sm text-red-600">{errors.itemName}</p>
					{/if}
				</div>

				<!-- 설명 -->
				<div class="lg:col-span-2">
					<label for="description" class="block text-sm font-medium notion-text-secondary mb-2">
						상품 설명
					</label>
					<textarea
						id="description"
						name="description"
						bind:value={description}
						placeholder="상품에 대한 상세한 설명을 입력하세요"
						rows="3"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					></textarea>
				</div>

				<!-- 마진율 -->
				<div class="lg:col-span-1">
					<label for="marginRate" class="block text-sm font-medium notion-text-secondary mb-2">
						마진율 (%) <span class="text-red-500">*</span>
					</label>
					<div class="relative">
						<input
							type="number"
							id="marginRate"
							name="margin_rate_percent"
							bind:value={marginRate}
							min="0"
							max="100"
							step="0.1"
							placeholder="10.0"
							class="w-full px-4 py-2 pr-8 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
							class:border-red-500={errors.marginRate}
						/>
						<span class="absolute right-3 top-2 notion-text-tertiary text-sm">%</span>
					</div>
					{#if errors.marginRate}
						<p class="mt-1 text-sm text-red-600">{errors.marginRate}</p>
					{:else}
						<p class="mt-1 text-xs notion-text-tertiary">견적 가격에서 차감될 할인율입니다.</p>
					{/if}
				</div>

				<!-- 기본중량 -->
				<div class="lg:col-span-1">
					<label for="defaultWeight" class="block text-sm font-medium notion-text-secondary mb-2">
						기본중량 (kg) <span class="text-red-500">*</span>
					</label>
					<div class="relative">
						<input
							type="number"
							id="defaultWeight"
							name="default_weight"
							bind:value={defaultWeight}
							min="0.001"
							max="10000"
							step="0.001"
							placeholder="1.000"
							class="w-full px-4 py-2 pr-8 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
							class:border-red-500={errors.defaultWeight}
						/>
						<span class="absolute right-3 top-2 notion-text-tertiary text-sm">kg</span>
					</div>
					{#if errors.defaultWeight}
						<p class="mt-1 text-sm text-red-600">{errors.defaultWeight}</p>
					{:else}
						<p class="mt-1 text-xs notion-text-tertiary">견적 계산시 기본으로 사용될 무게입니다.</p>
					{/if}
				</div>

				<!-- 이미지 업로드 -->
				<div class="lg:col-span-2">
					<label for="image" class="block text-sm font-medium notion-text-secondary mb-2">
						상품 이미지
					</label>
					<div class="space-y-4">
						<input
							type="file"
							id="image"
							name="image"
							accept="image/*"
							onchange={handleImageChange}
							class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>

						{#if previewUrl}
							<div class="mt-4">
								<p class="text-sm notion-text-secondary mb-2">
									{imageFile ? '새 이미지 미리보기:' : '현재 이미지:'}
								</p>
								<div class="w-32 h-32 border notion-border rounded-md overflow-hidden">
									<img src={previewUrl} alt="미리보기" class="w-full h-full object-cover" />
								</div>
							</div>
						{/if}
					</div>
				</div>
			</div>
		</div>

		<!-- 금속 구성 섹션 -->
		<div class="notion-card">
			<div class="flex items-center justify-between mb-6">
				<div>
					<h2 class="text-lg font-semibold notion-text-primary">금속 구성</h2>
					<p class="text-sm notion-text-tertiary mt-1">kg당 포함된 각 금속의 비율을 입력하세요 (총합 ≤ 1.0)</p>
				</div>
				<button
					type="button"
					onclick={addMetalComposition}
					class="notion-button text-sm"
				>
					+ 금속 추가
				</button>
			</div>

			<div class="space-y-4">
				{#each metalComposition as comp, index}
					<div class="flex items-center gap-4 p-4 bg-gray-50 rounded-md">
						<div class="flex-1">
							<label class="block text-sm font-medium notion-text-secondary mb-1">
								금속 종류
							</label>
							<select
								bind:value={comp.metalName}
								class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
								class:border-red-500={errors[`metal_${index}`]}
							>
								<option value="">금속 선택</option>
								{#each availableMetals as metal}
									<option value={metal}>{metal}</option>
								{/each}
							</select>
							{#if errors[`metal_${index}`]}
								<p class="mt-1 text-xs text-red-600">{errors[`metal_${index}`]}</p>
							{/if}
						</div>

						<div class="flex-1">
							<label class="block text-sm font-medium notion-text-secondary mb-1">
								비율 (0.0 ~ 1.0)
							</label>
							<div class="flex gap-2">
								<input
									type="number"
									step="0.001"
									min="0"
									max="1"
									bind:value={comp.ratio}
									placeholder="0.700"
									class="flex-1 px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
									class:border-red-500={errors[`ratio_${index}`]}
								/>
								<button
									type="button"
									onclick={() => openCalculator(index)}
									class="px-3 py-2 text-gray-600 hover:text-blue-600 hover:bg-blue-50 border notion-border rounded-md transition-colors"
									title="비율 계산기 열기"
									aria-label="비율 계산기 열기"
								>
									<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
										<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"></path>
									</svg>
								</button>
							</div>
							{#if errors[`ratio_${index}`]}
								<p class="mt-1 text-xs text-red-600">{errors[`ratio_${index}`]}</p>
							{/if}
						</div>

						<div class="flex-1">
							<label class="block text-sm font-medium notion-text-secondary mb-1">
								현재 단가 (원/kg)
							</label>
							<div class="px-3 py-2 bg-gray-100 border border-gray-200 rounded-md text-sm notion-text-secondary">
								{metalPrices[comp.metalName] ? new Intl.NumberFormat('ko-KR').format(metalPrices[comp.metalName]) : '-'}
							</div>
						</div>

						{#if metalComposition.length > 1}
							<button
								type="button"
								onclick={() => removeMetalComposition(index)}
								class="mt-6 p-2 text-red-600 hover:bg-red-50 rounded-md transition-colors"
								aria-label="금속 구성 삭제"
							>
								<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
								</svg>
							</button>
						{/if}
					</div>
				{/each}

				{#if errors.composition}
					<p class="text-sm text-red-600">{errors.composition}</p>
				{/if}

				<!-- 구성 요약 -->
				<div class="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-md">
					<div class="flex justify-between items-center mb-2">
						<span class="text-sm font-medium text-blue-900">총 비율:</span>
						<span class="text-sm font-bold text-blue-900">
							{(metalComposition.reduce((sum, comp) => sum + (parseFloat(comp.ratio) || 0), 0)).toFixed(3)}
						</span>
					</div>
					<div class="flex justify-between items-center mb-2">
						<span class="text-sm font-medium text-blue-900">기본 kg당 가치:</span>
						<span class="text-sm text-blue-900">
							{new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW' }).format(
								Math.round(metalComposition.reduce((total, comp) => {
									const price = metalPrices[comp.metalName] || 0;
									const ratio = parseFloat(comp.ratio) || 0;
									return total + (price * ratio);
								}, 0))
							)}
						</span>
					</div>
					<div class="flex justify-between items-center mb-2">
						<span class="text-sm font-medium text-blue-900">적용 마진율:</span>
						<span class="text-sm text-blue-900">{parseFloat(marginRate) || 0}%</span>
					</div>
					<hr class="my-2 border-blue-300" />
					<div class="flex justify-between items-center">
						<span class="text-sm font-medium text-blue-900">추천 kg당 매입가:</span>
						<span class="text-lg font-bold text-blue-900">
							{new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW' }).format(estimatedValue)}
						</span>
					</div>
				</div>
			</div>
		</div>

		<!-- 에러 메시지 -->
		{#if errors.submit}
			<div class="notion-card bg-red-50 border-red-200">
				<p class="text-red-600">{errors.submit}</p>
			</div>
		{/if}

		<!-- 액션 버튼 -->
		<div class="flex justify-end gap-4">
			<a href="/admin/items">
				<button type="button" class="notion-button-secondary">취소</button>
			</a>
			<button
				type="submit"
				class="notion-button"
				disabled={isSubmitting}
			>
				{#if isSubmitting}
					<div class="flex items-center gap-2">
						<div class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
						수정 중...
					</div>
				{:else}
					상품 수정
				{/if}
			</button>
		</div>
	</form>
</div>

<!-- 비율 계산기 컴포넌트 -->
<RatioCalculator
	bind:isOpen={isCalculatorOpen}
	onApply={applyCalculatedRatio}
/>
