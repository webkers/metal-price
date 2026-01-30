<script>
	import { goto } from '$app/navigation';

	// 서버에서 전달받은 데이터
	let { data } = $props();
	const { prefill } = data;

	// 폼 상태 관리 (prefill 값이 있으면 적용)
	let transactionDate = $state(new Date().toISOString().split('T')[0]); // 오늘 날짜
	let amount = $state(prefill?.amount || '');
	let type = $state(prefill?.type || 'income'); // 기본값: 입금
	let method = $state('safe'); // 기본값: 금고
	let category = $state(prefill?.category || '');
	let notes = $state(prefill?.notes || '');

	// UI 상태
	let isSubmitting = $state(false);
	let errors = $state({});
	let focusedField = $state('');

	// 거래 유형 옵션
	const typeOptions = [
		{ value: 'income', label: '입금', icon: '💰', color: 'text-green-600' },
		{ value: 'expense', label: '출금', icon: '💸', color: 'text-red-600' }
	];

	// 거래 종류 옵션
	const methodOptions = [
		{ value: 'safe', label: '금고', description: '현금 금고' },
		{ value: 'transfer', label: '이체', description: '계좌 이체' },
		{ value: 'other', label: '기타', description: '기타 방법' }
	];

	// 폼 검증
	function validateForm() {
		const newErrors = {};

		if (!transactionDate) {
			newErrors.transactionDate = '거래일을 선택해주세요.';
		}

		const amountNum = parseFloat(amount);
		if (!amount || isNaN(amountNum) || amountNum <= 0) {
			newErrors.amount = '금액은 0보다 큰 값이어야 합니다.';
		} else if (amountNum > 999999999999) {
			newErrors.amount = '금액은 1조 미만이어야 합니다.';
		}

		if (!type) {
			newErrors.type = '입금/출금을 선택해주세요.';
		}

		if (!method) {
			newErrors.method = '거래 종류를 선택해주세요.';
		}

		if (category && category.length > 100) {
			newErrors.category = '카테고리는 100자 이하여야 합니다.';
		}

		if (notes && notes.length > 500) {
			newErrors.notes = '비고는 500자 이하여야 합니다.';
		}

		errors = newErrors;
		return Object.keys(newErrors).length === 0;
	}

	// 실시간 검증
	function validateField(fieldName) {
		const newErrors = { ...errors };
		delete newErrors[fieldName];

		switch (fieldName) {
			case 'amount':
				const amountNum = parseFloat(amount);
				if (amount && (isNaN(amountNum) || amountNum <= 0)) {
					newErrors.amount = '금액은 0보다 큰 값이어야 합니다.';
				} else if (amountNum > 999999999999) {
					newErrors.amount = '금액은 1조 미만이어야 합니다.';
				}
				break;
			case 'category':
				if (category && category.length > 100) {
					newErrors.category = '카테고리는 100자 이하여야 합니다.';
				}
				break;
			case 'notes':
				if (notes && notes.length > 500) {
					newErrors.notes = '비고는 500자 이하여야 합니다.';
				}
				break;
		}

		errors = newErrors;
	}

	// 폼 제출
	async function handleSubmit() {
		console.log('[SUBMIT] 거래 등록 시작');

		if (!validateForm()) {
			console.error('[SUBMIT] 폼 검증 실패:', errors);
			const firstError = Object.keys(errors)[0];
			if (firstError) {
				document.getElementById(firstError)?.focus();
			}
			errors.submit = '입력 정보를 확인해주세요.';
			return;
		}

		isSubmitting = true;
		delete errors.submit;

		try {
			const formData = new FormData();
			formData.append('transaction_date', transactionDate);
			formData.append('amount', amount);
			formData.append('type', type);
			formData.append('method', method);
			if (category.trim()) {
				formData.append('category', category.trim());
			}
			if (notes.trim()) {
				formData.append('notes', notes.trim());
			}

			const response = await fetch('?/create', {
				method: 'POST',
				body: formData
			});

			if (response.ok) {
				console.log('[SUBMIT] 등록 성공');
				await new Promise((r) => setTimeout(r, 300));
				const ts = Date.now();
				await goto(`/admin/cashbook?ts=${ts}`);
			} else {
				console.error('[SUBMIT] 서버 응답 오류:', response.status);
				try {
					const result = await response.json();
					const errorMsg = result?.data?.error || result?.error || result?.message;
					errors.submit = typeof errorMsg === 'string' ? errorMsg : '거래 등록에 실패했습니다.';

					if (response.status === 401) {
						errors.submit = errorMsg || '세션이 만료되었습니다. 다시 로그인해주세요.';
						setTimeout(() => {
							window.location.href = '/login?redirectTo=' + encodeURIComponent(window.location.pathname);
						}, 3000);
					}
				} catch (parseError) {
					errors.submit = response.status === 401
						? '세션이 만료되었습니다. 다시 로그인해주세요.'
						: `서버 오류 (HTTP ${response.status})`;
				}
			}
		} catch (error) {
			console.error('[SUBMIT] 예외 발생:', error);
			errors.submit = '서버 오류가 발생했습니다.';
		} finally {
			isSubmitting = false;
		}
	}

	function formatPrice(price) {
		return new Intl.NumberFormat('ko-KR', {
			style: 'currency',
			currency: 'KRW',
			minimumFractionDigits: 0
		}).format(price || 0);
	}

	// 키보드 단축키
	function handleKeydown(event) {
		if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
			event.preventDefault();
			handleSubmit();
		}
	}
</script>

<svelte:head>
	<title>신규 거래 등록 - Metal Price Admin</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<div class="max-w-2xl">
	<!-- Header -->
	<div class="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
		<div>
			<h1 class="text-2xl font-bold notion-text-primary mb-2">💵 신규 거래 등록</h1>
			<p class="notion-text-secondary">입출금 거래 내역을 입력하세요.</p>
		</div>
		<a href="/admin/cashbook">
			<button class="notion-button-secondary flex items-center gap-2">
				<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
					<path fill-rule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clip-rule="evenodd" />
				</svg>
				<span>목록으로</span>
			</button>
		</a>
	</div>

	<!-- 등록 폼 -->
	<form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }} class="space-y-6">

		<!-- 기본 정보 섹션 -->
		<div class="notion-card">
			<div class="flex items-center gap-2 mb-6">
				<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-blue-600" viewBox="0 0 20 20" fill="currentColor">
					<path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" />
					<path fill-rule="evenodd" d="M4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3zm-3 4a1 1 0 100 2h.01a1 1 0 100-2H7zm3 0a1 1 0 100 2h3a1 1 0 100-2h-3z" clip-rule="evenodd" />
				</svg>
				<h2 class="text-lg font-semibold notion-text-primary">거래 정보</h2>
			</div>

			<div class="space-y-6">
				<!-- 거래일 -->
				<div>
					<label for="transactionDate" class="block text-sm font-medium notion-text-secondary mb-2">
						거래일 <span class="text-red-500" aria-label="필수">*</span>
					</label>
					<div class="relative">
						<div class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
							<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
								<path fill-rule="evenodd" d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z" clip-rule="evenodd" />
							</svg>
						</div>
						<input
							type="date"
							id="transactionDate"
							bind:value={transactionDate}
							onfocus={() => focusedField = 'transactionDate'}
							onblur={() => focusedField = ''}
							class="w-full pl-10 pr-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
							class:border-red-500={errors.transactionDate}
							required
						/>
					</div>
					{#if errors.transactionDate}
						<p class="mt-1.5 text-sm text-red-600 flex items-center gap-1" role="alert">
							<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
								<path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
							</svg>
							{errors.transactionDate}
						</p>
					{/if}
				</div>

				<!-- 입금/출금 선택 -->
				<div>
					<label class="block text-sm font-medium notion-text-secondary mb-2">
						구분 <span class="text-red-500" aria-label="필수">*</span>
					</label>
					<div class="grid grid-cols-2 gap-3">
						{#each typeOptions as option}
							<button
								type="button"
								onclick={() => type = option.value}
								class="p-4 border-2 rounded-lg transition-all duration-200 flex items-center justify-center gap-2 {type === option.value
									? (option.value === 'income' ? 'border-green-500 bg-green-50' : 'border-red-500 bg-red-50')
									: 'border-gray-200 hover:border-gray-300'}"
							>
								<span class="text-xl">{option.icon}</span>
								<span class="font-medium {type === option.value ? option.color : 'notion-text-primary'}">{option.label}</span>
							</button>
						{/each}
					</div>
					{#if errors.type}
						<p class="mt-1.5 text-sm text-red-600">{errors.type}</p>
					{/if}
				</div>

				<!-- 금액 -->
				<div>
					<label for="amount" class="block text-sm font-medium notion-text-secondary mb-2">
						금액 <span class="text-red-500" aria-label="필수">*</span>
					</label>
					<div class="relative">
						<div class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
							<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
								<path d="M8.433 7.418c.155-.103.346-.196.567-.267v1.698a2.305 2.305 0 01-.567-.267C8.07 8.34 8 8.114 8 8c0-.114.07-.34.433-.582zM11 12.849v-1.698c.22.071.412.164.567.267.364.243.433.468.433.582 0 .114-.07.34-.433.582a2.305 2.305 0 01-.567.267z" />
								<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-13a1 1 0 10-2 0v.092a4.535 4.535 0 00-1.676.662C6.602 6.234 6 7.009 6 8c0 .99.602 1.765 1.324 2.246.48.32 1.054.545 1.676.662v1.941c-.391-.127-.68-.317-.843-.504a1 1 0 10-1.51 1.31c.562.649 1.413 1.076 2.353 1.253V15a1 1 0 102 0v-.092a4.535 4.535 0 001.676-.662C13.398 13.766 14 12.991 14 12c0-.99-.602-1.765-1.324-2.246A4.535 4.535 0 0011 9.092V7.151c.391.127.68.317.843.504a1 1 0 101.511-1.31c-.563-.649-1.413-1.076-2.354-1.253V5z" clip-rule="evenodd" />
							</svg>
						</div>
						<input
							type="number"
							id="amount"
							bind:value={amount}
							oninput={() => validateField('amount')}
							onfocus={() => focusedField = 'amount'}
							onblur={() => focusedField = ''}
							min="1"
							step="1"
							placeholder="0"
							class="w-full pl-10 pr-14 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
							class:border-red-500={errors.amount}
							required
						/>
						<span class="absolute right-3 top-1/2 -translate-y-1/2 notion-text-tertiary text-sm font-medium pointer-events-none">원</span>
					</div>
					{#if errors.amount}
						<p class="mt-1.5 text-sm text-red-600 flex items-center gap-1" role="alert">
							<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
								<path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
							</svg>
							{errors.amount}
						</p>
					{:else if amount}
						<p class="mt-1.5 text-sm notion-text-tertiary">
							{formatPrice(parseFloat(amount) || 0)}
						</p>
					{/if}
				</div>

				<!-- 거래 종류 -->
				<div>
					<label class="block text-sm font-medium notion-text-secondary mb-2">
						종류 <span class="text-red-500" aria-label="필수">*</span>
					</label>
					<div class="grid grid-cols-3 gap-3">
						{#each methodOptions as option}
							<button
								type="button"
								onclick={() => method = option.value}
								class="p-3 border-2 rounded-lg transition-all duration-200 text-center {method === option.value
									? 'border-blue-500 bg-blue-50'
									: 'border-gray-200 hover:border-gray-300'}"
							>
								<span class="block font-medium {method === option.value ? 'text-blue-700' : 'notion-text-primary'}">{option.label}</span>
								<span class="block text-xs {method === option.value ? 'text-blue-600' : 'notion-text-tertiary'}">{option.description}</span>
							</button>
						{/each}
					</div>
					{#if errors.method}
						<p class="mt-1.5 text-sm text-red-600">{errors.method}</p>
					{/if}
				</div>

				<!-- 카테고리 -->
				<div>
					<label for="category" class="block text-sm font-medium notion-text-secondary mb-2">
						카테고리
					</label>
					<div class="relative">
						<div class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
							<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
								<path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
							</svg>
						</div>
						<input
							type="text"
							id="category"
							list="category-options"
							bind:value={category}
							oninput={() => validateField('category')}
							onfocus={() => focusedField = 'category'}
							onblur={() => focusedField = ''}
							placeholder="예: 매출, 급여, 경비"
							class="w-full pl-10 pr-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
							class:border-red-500={errors.category}
						/>
					</div>
					<datalist id="category-options">
						{#if data.categories}
							{#each data.categories as cat}
								<option value={cat}></option>
							{/each}
						{/if}
					</datalist>
					{#if errors.category}
						<p class="mt-1.5 text-sm text-red-600">{errors.category}</p>
					{:else}
						<p class="mt-1.5 text-sm notion-text-tertiary">
							기존에 사용한 카테고리를 선택하거나 새로 입력하세요.
						</p>
					{/if}
				</div>

				<!-- 비고 -->
				<div>
					<label for="notes" class="block text-sm font-medium notion-text-secondary mb-2">
						비고
					</label>
					<textarea
						id="notes"
						bind:value={notes}
						oninput={() => validateField('notes')}
						onfocus={() => focusedField = 'notes'}
						onblur={() => focusedField = ''}
						placeholder="추가 메모나 특이사항을 입력하세요 (선택사항)"
						rows="3"
						class="w-full px-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none transition-all"
						class:border-red-500={errors.notes}
					></textarea>
					{#if errors.notes}
						<p class="mt-1.5 text-sm text-red-600">{errors.notes}</p>
					{:else}
						<p class="mt-1.5 text-sm notion-text-tertiary flex items-center justify-between">
							<span>특이사항이나 참고할 내용을 자유롭게 작성하세요.</span>
							<span class="{notes.length > 450 ? 'text-orange-500' : ''}">{notes.length}/500</span>
						</p>
					{/if}
				</div>
			</div>
		</div>

		<!-- 미리보기 -->
		{#if amount && parseFloat(amount) > 0}
			<div class="notion-card {type === 'income' ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}">
				<div class="flex items-center justify-between">
					<div class="flex items-center gap-3">
						<span class="text-3xl">{type === 'income' ? '💰' : '💸'}</span>
						<div>
							<p class="text-sm {type === 'income' ? 'text-green-700' : 'text-red-700'}">
								{type === 'income' ? '입금' : '출금'} 예정
							</p>
							<p class="font-semibold {type === 'income' ? 'text-green-900' : 'text-red-900'}">
								{methodOptions.find(m => m.value === method)?.label || method}
								{#if category}
									<span class="mx-1">-</span>
									<span>{category}</span>
								{/if}
							</p>
						</div>
					</div>
					<div class="text-right">
						<p class="text-2xl font-bold {type === 'income' ? 'text-green-700' : 'text-red-700'}">
							{type === 'income' ? '+' : '-'}{formatPrice(parseFloat(amount) || 0)}
						</p>
						<p class="text-sm {type === 'income' ? 'text-green-600' : 'text-red-600'}">
							{transactionDate}
						</p>
					</div>
				</div>
			</div>
		{/if}

		<!-- 에러 메시지 -->
		{#if errors.submit}
			<div class="notion-card bg-red-50 border-red-200" role="alert">
				<div class="flex items-start gap-3">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-red-600 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
						<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
					</svg>
					<div>
						<p class="text-red-800 font-medium">{errors.submit}</p>
						<p class="text-red-600 text-sm mt-1">다시 시도하거나 관리자에게 문의하세요.</p>
					</div>
				</div>
			</div>
		{/if}

		<!-- 액션 버튼 -->
		<div class="flex flex-col-reverse md:flex-row justify-end gap-3">
			<a href="/admin/cashbook" class="block">
				<button type="button" class="w-full md:w-auto notion-button-secondary">
					취소
				</button>
			</a>
			<button
				type="submit"
				class="w-full md:w-auto notion-button"
				disabled={isSubmitting}
			>
				{#if isSubmitting}
					<div class="flex items-center justify-center gap-2">
						<div class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
						<span>등록 중...</span>
					</div>
				{:else}
					<div class="flex items-center justify-center gap-2">
						<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
							<path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd" />
						</svg>
						<span>거래 등록</span>
					</div>
				{/if}
			</button>
		</div>

		<!-- 키보드 단축키 힌트 -->
		<div class="notion-card bg-gray-50 border-gray-200">
			<div class="flex items-start gap-3">
				<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-gray-400 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
					<path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd" />
				</svg>
				<div class="text-sm notion-text-tertiary">
					<p class="font-medium mb-1">단축키 안내</p>
					<p><kbd class="px-2 py-1 bg-white border border-gray-300 rounded text-xs">Ctrl/Cmd + Enter</kbd> : 폼 제출</p>
				</div>
			</div>
		</div>
	</form>
</div>
