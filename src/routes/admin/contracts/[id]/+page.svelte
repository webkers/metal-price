<script>
	import { enhance } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';
	import { untrack } from 'svelte';

	let { data, form } = $props();

	// 데이터에서 파생
	let contract = $derived(data.contract);

	// 폼 상태 - 초기값만 설정하고 사용자 입력으로 관리
	let title = $state('');
	let companyName = $state('');
	let businessNumber = $state('');
	let address = $state('');
	let representativeName = $state('');
	let phone = $state('');
	let status = $state('active');
	let notes = $state('');
	let extractedText = $state('');

	// 파일 상태
	let selectedFile = $state(null);
	let filePreview = $state(null);
	let dragOver = $state(false);

	// UI 상태
	let isSubmitting = $state(false);
	let errorMessage = $state(form?.error || '');
	let successMessage = $state(form?.success ? form.message : '');
	let deleteConfirm = $state(false);
	let clearTextConfirm = $state(false);
	let showExtractedText = $state(false);
	let editingText = $state(false);

	// 데이터 변경 감지용
	let lastSyncKey = $state('');

	// 데이터 동기화 - contract가 변경될 때 폼 값 업데이트
	$effect(() => {
		// id와 updated_at 조합으로 변경 감지
		const syncKey = `${contract?.id}-${contract?.updated_at}`;
		if (syncKey && syncKey !== untrack(() => lastSyncKey)) {
			lastSyncKey = syncKey;
			title = contract?.title || '';
			companyName = contract?.company_name || '';
			businessNumber = contract?.business_number || '';
			address = contract?.address || '';
			representativeName = contract?.representative_name || '';
			phone = contract?.phone || '';
			status = contract?.status || 'active';
			notes = contract?.notes || '';
			extractedText = contract?.extracted_text || '';
		}
	});

	$effect(() => {
		if (form?.error) {
			errorMessage = form.error;
			successMessage = '';
		}
		if (form?.success) {
			successMessage = form.message || '저장되었습니다';
			errorMessage = '';
			setTimeout(() => {
				successMessage = '';
			}, 3000);
		}
	});

	// 파일 선택 처리
	function handleFileSelect(event) {
		const file = event.target.files?.[0];
		processFile(file);
	}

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

	function removeNewFile() {
		selectedFile = null;
		filePreview = null;
		const fileInput = document.getElementById('fileInput');
		if (fileInput) fileInput.value = '';
	}

	function formatFileSize(bytes) {
		if (!bytes) return '-';
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
	}

	function formatDate(dateString) {
		if (!dateString) return '-';
		const date = new Date(dateString);
		return new Intl.DateTimeFormat('ko-KR', {
			year: 'numeric',
			month: 'long',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		}).format(date);
	}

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

	function getFileIcon(type) {
		switch (type?.toLowerCase()) {
			case 'pdf': return '📕';
			case 'hwp': return '📘';
			default: return '📄';
		}
	}

	// 폼 제출 핸들러
	function handleSubmit() {
		isSubmitting = true;
		errorMessage = '';
		successMessage = '';
		return async ({ result, update }) => {
			isSubmitting = false;

			if (result.type === 'redirect') {
				await goto(result.location);
			} else if (result.type === 'failure') {
				errorMessage = result.data?.error || '오류가 발생했습니다';
			} else if (result.type === 'success') {
				successMessage = result.data?.message || '저장되었습니다';
				await invalidateAll();
				selectedFile = null;
				filePreview = null;
				editingText = false;
			}
		};
	}

	// 삭제 핸들러
	function handleDelete() {
		isSubmitting = true;
		return async ({ result }) => {
			isSubmitting = false;
			deleteConfirm = false;

			if (result.type === 'redirect') {
				await goto(result.location);
			} else if (result.type === 'failure') {
				errorMessage = result.data?.error || '삭제에 실패했습니다';
			}
		};
	}

	// 텍스트 초기화 핸들러
	function handleClearText() {
		isSubmitting = true;
		return async ({ result, update }) => {
			isSubmitting = false;
			clearTextConfirm = false;

			if (result.type === 'failure') {
				errorMessage = result.data?.error || '텍스트 초기화에 실패했습니다';
			} else if (result.type === 'success') {
				successMessage = result.data?.message || '텍스트가 초기화되었습니다';
				await invalidateAll();
			}
		};
	}

	// 키보드 단축키
	function handleKeydown(event) {
		if (event.key === 'Escape') {
			if (deleteConfirm) deleteConfirm = false;
			if (clearTextConfirm) clearTextConfirm = false;
			if (showExtractedText && !editingText) showExtractedText = false;
		}
	}

	// 텍스트 글자수
	let textLength = $derived(extractedText?.length || 0);
</script>

<svelte:head>
	<title>{contract?.title || '계약서'} - Metal Price Admin</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<div class="max-w-3xl mx-auto">
	<!-- Header -->
	<div class="mb-8">
		<a href="/admin/contracts" class="inline-flex items-center gap-2 text-sm notion-text-secondary hover:notion-text-primary mb-4">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
				<path fill-rule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clip-rule="evenodd" />
			</svg>
			목록으로
		</a>
		<div class="flex items-start justify-between">
			<div>
				<h1 class="text-2xl font-bold notion-text-primary mb-2">
					{getFileIcon(contract?.source_file_type)} {contract?.title || '계약서 상세'}
				</h1>
				<p class="notion-text-secondary">
					등록일: {formatDate(contract?.created_at)}
					{#if contract?.updated_at !== contract?.created_at}
						<span class="mx-2">|</span>
						수정일: {formatDate(contract?.updated_at)}
					{/if}
				</p>
			</div>
			<span class="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium {contract?.status === 'active' ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}">
				{contract?.status === 'active' ? '활성' : '보관'}
			</span>
		</div>
	</div>

	<!-- Messages -->
	{#if errorMessage}
		<div class="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
				<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
			</svg>
			<p class="text-red-800">{errorMessage}</p>
		</div>
	{/if}

	{#if successMessage}
		<div class="mb-6 p-4 bg-green-50 border border-green-200 rounded-lg flex items-start gap-3 animate-fade-in">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-green-600 flex-shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
				<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
			</svg>
			<p class="text-green-800">{successMessage}</p>
		</div>
	{/if}

	<!-- Form -->
	<form method="POST" action="?/update" enctype="multipart/form-data" use:enhance={handleSubmit}>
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

				<!-- 상태 -->
				<div>
					<label for="status" class="block text-sm font-medium notion-text-primary mb-2">
						상태
					</label>
					<select
						id="status"
						name="status"
						bind:value={status}
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					>
						<option value="active">활성</option>
						<option value="archived">보관</option>
					</select>
				</div>

				<!-- 추출된 텍스트 정보 -->
				{#if contract?.extracted_text || contract?.source_file_name}
					<div class="border notion-border rounded-lg p-4 bg-gray-50">
						<div class="flex items-center justify-between mb-3">
							<div class="flex items-center gap-3">
								{#if contract?.source_file_type}
									<span class="text-2xl">{getFileIcon(contract.source_file_type)}</span>
								{/if}
								<div>
									<p class="font-medium notion-text-primary">
										{contract?.source_file_name || '텍스트 추출 완료'}
									</p>
									{#if contract?.source_file_type}
										<p class="text-sm notion-text-tertiary">
											{contract.source_file_type.toUpperCase()} 파일에서 추출됨
										</p>
									{/if}
								</div>
							</div>
							{#if contract?.extracted_text}
								<button
									type="button"
									onclick={() => clearTextConfirm = true}
									class="p-2 text-red-600 hover:bg-red-50 rounded-md transition-colors"
									title="추출 텍스트 초기화"
								>
									<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
										<path fill-rule="evenodd" d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z" clip-rule="evenodd" />
									</svg>
								</button>
							{/if}
						</div>
						{#if contract?.extracted_text}
							<p class="text-sm text-green-600 mb-2">
								✓ 추출된 텍스트: {contract.extracted_text.length.toLocaleString()}자
							</p>
						{/if}
					</div>
				{/if}

				<!-- 추출된 텍스트 보기/편집 -->
				{#if contract?.extracted_text || editingText}
					<div>
						<div class="flex items-center justify-between mb-2">
							<button
								type="button"
								onclick={() => showExtractedText = !showExtractedText}
								class="flex items-center gap-2 text-sm font-medium notion-text-secondary hover:notion-text-primary"
							>
								<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 transition-transform {showExtractedText ? 'rotate-90' : ''}" viewBox="0 0 20 20" fill="currentColor">
									<path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd" />
								</svg>
								추출된 텍스트 {showExtractedText ? '숨기기' : '보기/편집'}
							</button>
							{#if showExtractedText}
								<button
									type="button"
									onclick={() => editingText = !editingText}
									class="text-sm text-blue-600 hover:text-blue-800"
								>
									{editingText ? '미리보기' : '직접 편집'}
								</button>
							{/if}
						</div>
						{#if showExtractedText}
							<div class="mt-2">
								{#if editingText}
									<textarea
										name="extracted_text"
										bind:value={extractedText}
										rows="15"
										class="w-full px-4 py-3 border notion-border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-sm resize-y"
										placeholder="추출된 텍스트를 직접 편집할 수 있습니다"
									></textarea>
									<p class="mt-1 text-xs notion-text-tertiary text-right">{textLength.toLocaleString()}자</p>
								{:else}
									<div class="p-4 bg-gray-50 border notion-border rounded-lg max-h-96 overflow-y-auto">
										<pre class="text-sm notion-text-secondary whitespace-pre-wrap font-mono">{extractedText || '추출된 텍스트가 없습니다'}</pre>
									</div>
									<!-- 숨겨진 필드로 텍스트 전송 -->
									<input type="hidden" name="extracted_text" value={extractedText} />
								{/if}
							</div>
						{:else}
							<!-- 폼에 포함시키기 위한 숨겨진 필드 -->
							<input type="hidden" name="extracted_text" value={extractedText} />
						{/if}
					</div>
				{/if}

				<!-- 새 파일에서 텍스트 재추출 -->
				<div>
					<label class="block text-sm font-medium notion-text-primary mb-2">
						{contract?.extracted_text ? '새 파일에서 텍스트 재추출' : '파일에서 텍스트 추출'}
					</label>

					<!-- 파일 입력 - 항상 폼에 포함 (조건문 밖에서 유지) -->
					<input type="file" id="fileInput" name="file" accept=".pdf,.hwp" onchange={handleFileSelect} class="hidden" />

					{#if filePreview}
						<div class="border notion-border rounded-lg p-4 bg-blue-50 border-blue-200">
							<div class="flex items-center justify-between">
								<div class="flex items-center gap-3">
									<span class="text-3xl">{getFileIcon(filePreview.type)}</span>
									<div>
										<p class="font-medium notion-text-primary">{filePreview.name}</p>
										<p class="text-sm text-blue-600">(새 파일) {filePreview.type} - {filePreview.size}</p>
									</div>
								</div>
								<button
									type="button"
									onclick={removeNewFile}
									class="p-2 text-red-600 hover:bg-red-50 rounded-md transition-colors"
									title="취소"
								>
									<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
										<path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd" />
									</svg>
								</button>
							</div>
							<p class="mt-2 text-sm text-green-600">✓ 저장 시 이 파일에서 텍스트를 추출합니다</p>
						</div>
					{:else}
						<div
							class="border-2 border-dashed rounded-lg p-6 text-center transition-colors {dragOver ? 'border-blue-500 bg-blue-50' : 'notion-border hover:border-gray-400'}"
							ondrop={handleDrop}
							ondragover={handleDragOver}
							ondragleave={handleDragLeave}
						>
							<div class="flex justify-center gap-2 text-2xl mb-2">
								<span>📕</span><span>📘</span>
							</div>
							<p class="text-sm notion-text-secondary">드래그하거나 클릭하여 파일 업로드</p>
							<p class="text-xs notion-text-tertiary mt-1">PDF, HWP (최대 10MB)</p>
							<p class="text-xs text-blue-600 mt-2">파일에서 텍스트만 추출됩니다 (파일 저장 안함)</p>
							<label for="fileInput" class="inline-block mt-3">
								<span class="inline-flex items-center gap-2 px-3 py-1.5 bg-gray-100 hover:bg-gray-200 rounded-md cursor-pointer text-sm transition-colors">
									<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
										<path fill-rule="evenodd" d="M3 17a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM6.293 6.707a1 1 0 010-1.414l3-3a1 1 0 011.414 0l3 3a1 1 0 01-1.414 1.414L11 5.414V13a1 1 0 11-2 0V5.414L7.707 6.707a1 1 0 01-1.414 0z" clip-rule="evenodd" />
									</svg>
									파일 선택
								</span>
							</label>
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
						placeholder="계약서에 대한 메모"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
					></textarea>
					<p class="mt-1 text-xs notion-text-tertiary text-right">{notes.length}/2000</p>
				</div>
			</div>

			<!-- 버튼 -->
			<div class="flex justify-between mt-8 pt-6 border-t notion-border">
				<button
					type="button"
					onclick={() => deleteConfirm = true}
					class="px-4 py-2 text-red-600 hover:bg-red-50 border border-red-200 rounded-md transition-colors"
				>
					삭제
				</button>
				<div class="flex gap-3">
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
							저장 중...
						{:else}
							저장
						{/if}
					</button>
				</div>
			</div>
		</div>
	</form>

	<!-- 삭제 확인 모달 -->
	{#if deleteConfirm}
		<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50 animate-fade-in">
			<button type="button" class="absolute inset-0 w-full h-full cursor-default" onclick={() => deleteConfirm = false}></button>
			<div class="bg-white rounded-lg shadow-xl max-w-md w-full p-6 animate-slide-up relative z-10">
				<div class="flex items-start gap-4">
					<div class="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center flex-shrink-0">
						<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
						</svg>
					</div>
					<div class="flex-1">
						<h3 class="text-lg font-semibold notion-text-primary mb-2">계약서 삭제</h3>
						<p class="notion-text-secondary mb-6">
							"{contract?.title}"을(를) 삭제하시겠습니까? 추출된 텍스트도 함께 삭제됩니다.
						</p>
						<div class="flex justify-end gap-3">
							<button type="button" class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded-md" onclick={() => deleteConfirm = false}>
								취소
							</button>
							<form method="POST" action="?/delete" use:enhance={handleDelete}>
								<button type="submit" class="px-4 py-2 text-sm bg-red-600 text-white hover:bg-red-700 rounded-md" disabled={isSubmitting}>
									{isSubmitting ? '삭제 중...' : '삭제'}
								</button>
							</form>
						</div>
					</div>
				</div>
			</div>
		</div>
	{/if}

	<!-- 텍스트 초기화 확인 모달 -->
	{#if clearTextConfirm}
		<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50 animate-fade-in">
			<button type="button" class="absolute inset-0 w-full h-full cursor-default" onclick={() => clearTextConfirm = false}></button>
			<div class="bg-white rounded-lg shadow-xl max-w-md w-full p-6 animate-slide-up relative z-10">
				<div class="flex items-start gap-4">
					<div class="w-12 h-12 bg-orange-100 rounded-full flex items-center justify-center flex-shrink-0">
						<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-orange-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 13h6m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
						</svg>
					</div>
					<div class="flex-1">
						<h3 class="text-lg font-semibold notion-text-primary mb-2">추출 텍스트 초기화</h3>
						<p class="notion-text-secondary mb-6">
							추출된 텍스트를 모두 삭제하시겠습니까? 원본 파일 정보도 함께 초기화됩니다.
						</p>
						<div class="flex justify-end gap-3">
							<button type="button" class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded-md" onclick={() => clearTextConfirm = false}>
								취소
							</button>
							<form method="POST" action="?/clearText" use:enhance={handleClearText}>
								<button type="submit" class="px-4 py-2 text-sm bg-orange-600 text-white hover:bg-orange-700 rounded-md" disabled={isSubmitting}>
									{isSubmitting ? '초기화 중...' : '초기화'}
								</button>
							</form>
						</div>
					</div>
				</div>
			</div>
		</div>
	{/if}
</div>

<style>
	@keyframes fade-in {
		from { opacity: 0; }
		to { opacity: 1; }
	}

	@keyframes slide-up {
		from {
			transform: translateY(10px);
			opacity: 0;
		}
		to {
			transform: translateY(0);
			opacity: 1;
		}
	}

	.animate-fade-in {
		animation: fade-in 0.2s ease-out;
	}

	.animate-slide-up {
		animation: slide-up 0.3s ease-out;
	}
</style>
