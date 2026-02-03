<script>
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';

	let { form } = $props();

	// 폼 상태
	let title = $state(form?.values?.title || '');
	let companyName = $state(form?.values?.company_name || '');
	let businessNumber = $state(form?.values?.business_number || '');
	let address = $state(form?.values?.address || '');
	let representativeName = $state(form?.values?.representative_name || '');
	let phone = $state(form?.values?.phone || '');
	let notes = $state(form?.values?.notes || '');

	// 파일 상태
	let selectedFile = $state(null);
	let filePreview = $state(null);
	let dragOver = $state(false);

	// UI 상태
	let isSubmitting = $state(false);
	let errorMessage = $state(form?.error || '');

	// form 변경 시 에러 메시지 업데이트
	$effect(() => {
		if (form?.error) {
			errorMessage = form.error;
		}
	});

	// 파일 선택 처리
	function handleFileSelect(event) {
		const file = event.target.files?.[0];
		processFile(file);
	}

	// 드래그 앤 드롭 처리
	function handleDrop(event) {
		event.preventDefault();
		dragOver = false;
		const file = event.dataTransfer?.files?.[0];
		processFile(file);
	}

	function handleDragOver(event) {
		event.preventDefault();
		dragOver = true;
	}

	function handleDragLeave() {
		dragOver = false;
	}

	// 파일 처리
	function processFile(file) {
		if (!file) return;

		const ext = file.name.split('.').pop()?.toLowerCase();
		if (!['pdf', 'hwp'].includes(ext)) {
			errorMessage = 'PDF 또는 HWP 파일만 업로드 가능합니다';
			return;
		}

		if (file.size > 10 * 1024 * 1024) {
			errorMessage = '파일 크기는 10MB 이하여야 합니다';
			return;
		}

		selectedFile = file;
		errorMessage = '';

		filePreview = {
			name: file.name,
			size: formatFileSize(file.size),
			type: ext?.toUpperCase()
		};
	}

	// 파일 제거
	function removeFile() {
		selectedFile = null;
		filePreview = null;
		const fileInput = document.getElementById('fileInput');
		if (fileInput) fileInput.value = '';
	}

	// 파일 크기 포맷
	function formatFileSize(bytes) {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
	}

	// 사업자번호 자동 포맷
	function formatBusinessNumber(value) {
		const nums = value.replace(/\D/g, '');
		if (nums.length <= 3) return nums;
		if (nums.length <= 5) return `${nums.slice(0, 3)}-${nums.slice(3)}`;
		return `${nums.slice(0, 3)}-${nums.slice(3, 5)}-${nums.slice(5, 10)}`;
	}

	function onBusinessNumberInput(event) {
		businessNumber = formatBusinessNumber(event.target.value);
	}

	function formatPhone(value) {
		const nums = value.replace(/\D/g, '');
		if (nums.length <= 2) return nums;
		if (nums.length <= 3) return nums;

		// 02 지역번호인 경우 (2-3-4 또는 2-4-4)
		if (nums.startsWith('02')) {
			if (nums.length <= 6) return `${nums.slice(0, 2)}-${nums.slice(2)}`;
			if (nums.length <= 9) return `${nums.slice(0, 2)}-${nums.slice(2, 5)}-${nums.slice(5, 9)}`;
			return `${nums.slice(0, 2)}-${nums.slice(2, 6)}-${nums.slice(6, 10)}`;
		}
		// 대표번호 (1588, 1577 등: 4-4)
		if (nums.startsWith('15') || nums.startsWith('16') || nums.startsWith('18')) {
			if (nums.length <= 4) return nums;
			return `${nums.slice(0, 4)}-${nums.slice(4, 8)}`;
		}
		// 일반 전화번호 (010, 031 등)
		if (nums.length <= 6) return `${nums.slice(0, 3)}-${nums.slice(3)}`;
		// 10자리: 3-3-4 (지역번호), 11자리: 3-4-4 (휴대폰)
		if (nums.length <= 10) return `${nums.slice(0, 3)}-${nums.slice(3, 6)}-${nums.slice(6, 10)}`;
		return `${nums.slice(0, 3)}-${nums.slice(3, 7)}-${nums.slice(7, 11)}`;
	}

	function onPhoneInput(event) {
		phone = formatPhone(event.target.value);
	}

	// 폼 제출 핸들러
	function handleSubmit() {
		isSubmitting = true;
		errorMessage = '';
		return async ({ result, update }) => {
			isSubmitting = false;

			if (result.type === 'redirect') {
				await goto(result.location);
			} else if (result.type === 'failure') {
				errorMessage = result.data?.error || '오류가 발생했습니다';
			} else {
				await update();
			}
		};
	}

	// 파일 아이콘
	function getFileIcon(type) {
		switch (type?.toLowerCase()) {
			case 'pdf': return '📕';
			case 'hwp': return '📘';
			default: return '📄';
		}
	}
</script>

<svelte:head>
	<title>계약서 등록 - Metal Price Admin</title>
</svelte:head>

<div class="max-w-3xl mx-auto">
	<!-- Header -->
	<div class="mb-8">
		<a href="/admin/contracts" class="inline-flex items-center gap-2 text-sm notion-text-secondary hover:notion-text-primary mb-4">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
				<path fill-rule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clip-rule="evenodd" />
			</svg>
			목록으로
		</a>
		<h1 class="text-2xl font-bold notion-text-primary mb-2">
			📄 계약서 등록
		</h1>
		<p class="notion-text-secondary">
			PDF 또는 HWP 파일을 업로드하면 텍스트가 자동으로 추출됩니다.
		</p>
	</div>

	<!-- 안내 박스 -->
	<div class="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
		<div class="flex items-start gap-3">
			<span class="text-2xl">💡</span>
			<div>
				<p class="text-blue-800 font-medium mb-1">텍스트 추출 안내</p>
				<p class="text-blue-700 text-sm">
					업로드된 파일에서 계약서 내용을 자동으로 추출하여 저장합니다.<br/>
					추출된 텍스트는 나중에 낙찰 계약서 작성 시 활용됩니다.<br/>
					<span class="text-blue-600">(파일 자체는 저장되지 않고, 텍스트만 추출됩니다)</span>
				</p>
			</div>
		</div>
	</div>

	<!-- Error Message -->
	{#if errorMessage}
		<div class="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
				<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
			</svg>
			<p class="text-red-800">{errorMessage}</p>
		</div>
	{/if}

	<!-- Form -->
	<form method="POST" enctype="multipart/form-data" use:enhance={handleSubmit}>
		<div class="notion-card">
			<div class="space-y-6">
				<!-- 제목 -->
				<div>
					<label for="title" class="block text-sm font-medium notion-text-primary mb-2">
						제목 <span class="text-red-500">*</span>
					</label>
					<input
						type="text"
						id="title"
						name="title"
						bind:value={title}
						required
						maxlength="200"
						placeholder="계약서 제목 (예: ○○아파트 고철 매매계약서)"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					/>
				</div>

				<!-- 업체명 -->
				<div>
					<label for="company_name" class="block text-sm font-medium notion-text-primary mb-2">
						업체명 <span class="text-red-500">*</span>
					</label>
					<input
						type="text"
						id="company_name"
						name="company_name"
						bind:value={companyName}
						required
						maxlength="200"
						placeholder="을(乙) 업체명"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					/>
				</div>

				<!-- 사업자번호 -->
				<div>
					<label for="business_number" class="block text-sm font-medium notion-text-primary mb-2">
						사업자번호
					</label>
					<input
						type="text"
						id="business_number"
						name="business_number"
						bind:value={businessNumber}
						oninput={onBusinessNumberInput}
						maxlength="12"
						placeholder="000-00-00000"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					/>
					<p class="mt-1 text-xs notion-text-tertiary">숫자를 입력하면 자동으로 형식이 적용됩니다</p>
				</div>

				<!-- 사업장 주소 -->
				<div>
					<label for="address" class="block text-sm font-medium notion-text-primary mb-2">
						사업장 주소
					</label>
					<input
						type="text"
						id="address"
						name="address"
						bind:value={address}
						maxlength="500"
						placeholder="사업장 주소를 입력하세요"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					/>
				</div>

				<!-- 대표자명 & 전화번호 -->
				<div class="grid grid-cols-2 gap-4">
					<div>
						<label for="representative_name" class="block text-sm font-medium notion-text-primary mb-2">
							대표자명
						</label>
						<input
							type="text"
							id="representative_name"
							name="representative_name"
							bind:value={representativeName}
							maxlength="100"
							placeholder="대표자명"
							class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>
					<div>
						<label for="phone" class="block text-sm font-medium notion-text-primary mb-2">
							전화번호
						</label>
						<input
							type="text"
							id="phone"
							name="phone"
							bind:value={phone}
							oninput={onPhoneInput}
							maxlength="13"
							placeholder="02-1234-5678"
							class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>
				</div>

				<!-- 파일 업로드 -->
				<div>
					<label class="block text-sm font-medium notion-text-primary mb-2">
						계약서 파일 (텍스트 추출용)
					</label>

					<!-- 파일 입력 - 항상 폼에 포함 (조건문 밖에서 유지) -->
					<input type="file" id="fileInput" name="file" accept=".pdf,.hwp" onchange={handleFileSelect} class="hidden" />

					{#if filePreview}
						<!-- 파일 미리보기 -->
						<div class="border notion-border rounded-lg p-4 bg-gray-50">
							<div class="flex items-center justify-between">
								<div class="flex items-center gap-3">
									<span class="text-3xl">{getFileIcon(filePreview.type)}</span>
									<div>
										<p class="font-medium notion-text-primary">{filePreview.name}</p>
										<p class="text-sm notion-text-tertiary">{filePreview.type} - {filePreview.size}</p>
									</div>
								</div>
								<button
									type="button"
									onclick={removeFile}
									class="p-2 text-red-600 hover:bg-red-50 rounded-md transition-colors"
									title="파일 제거"
								>
									<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
										<path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd" />
									</svg>
								</button>
							</div>
							<p class="mt-2 text-sm text-green-600">✓ 등록 시 텍스트가 자동 추출됩니다</p>
						</div>
					{:else}
						<!-- 드래그 앤 드롭 영역 -->
						<div
							class="border-2 border-dashed rounded-lg p-8 text-center transition-colors {dragOver ? 'border-blue-500 bg-blue-50' : 'notion-border hover:border-gray-400'}"
							ondrop={handleDrop}
							ondragover={handleDragOver}
							ondragleave={handleDragLeave}
							role="button"
							tabindex="0"
						>
							<div class="space-y-4">
								<div class="flex justify-center gap-2 text-4xl">
									<span>📕</span>
									<span>📘</span>
								</div>
								<div>
									<p class="notion-text-primary font-medium">파일을 드래그하거나 클릭하여 업로드</p>
									<p class="text-sm notion-text-tertiary mt-1">PDF, HWP 파일 지원 (최대 10MB)</p>
									<p class="text-xs text-blue-600 mt-2">파일에서 텍스트만 추출되며, 파일 자체는 저장되지 않습니다</p>
								</div>
								<label for="fileInput" class="inline-block">
									<span class="inline-flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-md cursor-pointer transition-colors">
										<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
											<path fill-rule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM6.293 6.707a1 1 0 010-1.414l3-3a1 1 0 011.414 0l3 3a1 1 0 01-1.414 1.414L11 5.414V13a1 1 0 11-2 0V5.414L7.707 6.707a1 1 0 01-1.414 0z" clip-rule="evenodd" />
										</svg>
										<span>파일 선택</span>
									</span>
								</label>
							</div>
						</div>
					{/if}
				</div>

				<!-- 메모 -->
				<div>
					<label for="notes" class="block text-sm font-medium notion-text-primary mb-2">
						메모
					</label>
					<textarea
						id="notes"
						name="notes"
						bind:value={notes}
						rows="4"
						maxlength="2000"
						placeholder="계약서에 대한 메모 (선택사항)"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
					></textarea>
					<p class="mt-1 text-xs notion-text-tertiary text-right">{notes.length}/2000</p>
				</div>
			</div>

			<!-- 버튼 -->
			<div class="flex justify-end gap-3 mt-8 pt-6 border-t notion-border">
				<a href="/admin/contracts">
					<button type="button" class="px-4 py-2 border notion-border hover:bg-gray-50 rounded-md transition-colors">
						취소
					</button>
				</a>
				<button
					type="submit"
					disabled={isSubmitting || !title || !companyName}
					class="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
				>
					{#if isSubmitting}
						<svg class="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
							<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
							<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
						</svg>
						<span>텍스트 추출 중...</span>
					{:else}
						<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
							<path fill-rule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clip-rule="evenodd" />
						</svg>
						<span>등록</span>
					{/if}
				</button>
			</div>
		</div>
	</form>
</div>
