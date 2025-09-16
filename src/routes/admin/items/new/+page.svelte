<script>
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { supabase } from '$lib/supabase.js';
	import { onMount } from 'svelte';

	// 폼 상태 관리
	let itemName = $state('');
	let description = $state('');
	let imageFile = $state(null);
	let imageUrl = $state('');
	let metalComposition = $state([{ metalName: '', ratio: 0 }]);
	let estimatedValue = $state(0);

	// UI 상태
	let isSubmitting = $state(false);
	let errors = $state({});
	let availableMetals = $state([]);
	let previewUrl = $state('');

	// 금속 가격 데이터
	let metalPrices = $state({});

	onMount(async () => {
		await loadMetalPrices();
	});

	// 금속 가격 로드
	async function loadMetalPrices() {
		try {
			const { data, error } = await supabase
				.from('prices')
				.select('metal_name, price_per_kg')
				.eq('is_active', true);

			if (error) throw error;

			metalPrices = Object.fromEntries(
				data.map(item => [item.metal_name, item.price_per_kg])
			);
			availableMetals = data.map(item => item.metal_name);
		} catch (error) {
			console.error('금속 가격 로드 실패:', error);
		}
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

	// 예상 가치 계산
	function calculateEstimatedValue() {
		let total = 0;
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
			total += price * ratio;
		});

		estimatedValue = Math.round(total);
	}

	// 이미지 파일 선택 처리
	function handleImageChange(event) {
		const file = event.target.files[0];
		if (file) {
			imageFile = file;
			previewUrl = URL.createObjectURL(file);
		}
	}

	// 이미지 업로드
	async function uploadImage() {
		if (!imageFile) return null;

		try {
			const fileExt = imageFile.name.split('.').pop();
			const fileName = `${Date.now()}.${fileExt}`;
			const filePath = `items/${fileName}`;

			const { error: uploadError } = await supabase.storage
				.from('product-images')
				.upload(filePath, imageFile);

			if (uploadError) throw uploadError;

			const { data } = supabase.storage
				.from('product-images')
				.getPublicUrl(filePath);

			return data.publicUrl;
		} catch (error) {
			console.error('이미지 업로드 실패:', error);
			throw error;
		}
	}

	// 폼 검증
	function validateForm() {
		const newErrors = {};

		if (!itemName.trim()) {
			newErrors.itemName = '상품명을 입력해주세요.';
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

	// 폼 제출
	async function handleSubmit() {
		if (!validateForm()) return;

		isSubmitting = true;

		try {
			// 이미지 업로드
			let uploadedImageUrl = '';
			if (imageFile) {
				uploadedImageUrl = await uploadImage();
			}

			// 구성 데이터 변환
			const composition = {};
			metalComposition.forEach(comp => {
				if (comp.metalName && comp.ratio > 0) {
					composition[comp.metalName] = parseFloat(comp.ratio);
				}
			});

			// 상품 데이터 생성
			const { data, error } = await supabase
				.from('items')
				.insert({
					item_name: itemName.trim(),
					description: description.trim() || null,
					image_url: uploadedImageUrl || null,
					composition
				})
				.select()
				.single();

			if (error) throw error;

			// 성공 시 목록 페이지로 이동
			await goto('/admin/items');

		} catch (error) {
			console.error('상품 등록 실패:', error);
			errors.submit = '상품 등록에 실패했습니다. 다시 시도해주세요.';
		} finally {
			isSubmitting = false;
		}
	}

	// 금속 구성 변경시 예상 가치 재계산
	$effect(() => {
		calculateEstimatedValue();
	});
</script>

<svelte:head>
	<title>신규 상품 등록 - Metal Price Admin</title>
</svelte:head>

<div class="max-w-4xl">
	<!-- Header -->
	<div class="flex items-center justify-between mb-8">
		<div>
			<h1 class="text-2xl font-bold notion-text-primary mb-2">신규 상품 등록</h1>
			<p class="notion-text-secondary">고철 상품의 세부 정보와 금속 구성을 입력하세요.</p>
		</div>
		<a href="/admin/items">
			<button class="notion-button-secondary">
				← 목록으로
			</button>
		</a>
	</div>

	<!-- 등록 폼 -->
	<form on:submit|preventDefault={handleSubmit} class="space-y-8">

		<!-- 기본 정보 섹션 -->
		<div class="notion-card">
			<h2 class="text-lg font-semibold notion-text-primary mb-6">기본 정보</h2>

			<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
				<!-- 상품명 -->
				<div class="lg:col-span-2">
					<label for="itemName" class="block text-sm font-medium notion-text-secondary mb-2">
						상품명 <span class="text-red-500">*</span>
					</label>
					<input
						type="text"
						id="itemName"
						bind:value={itemName}
						placeholder="예: 폐전선 (소형)"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
						class:border-red-500={errors.itemName}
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
						bind:value={description}
						placeholder="상품에 대한 상세한 설명을 입력하세요"
						rows="3"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					></textarea>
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
							accept="image/*"
							on:change={handleImageChange}
							class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>

						{#if previewUrl}
							<div class="mt-4">
								<p class="text-sm notion-text-secondary mb-2">미리보기:</p>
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
					on:click={addMetalComposition}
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
							<input
								type="number"
								step="0.001"
								min="0"
								max="1"
								bind:value={comp.ratio}
								placeholder="0.700"
								class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
								class:border-red-500={errors[`ratio_${index}`]}
							/>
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
								on:click={() => removeMetalComposition(index)}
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
					<div class="flex justify-between items-center">
						<span class="text-sm font-medium text-blue-900">예상 kg당 가치:</span>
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
						등록 중...
					</div>
				{:else}
					상품 등록
				{/if}
			</button>
		</div>
	</form>
</div>