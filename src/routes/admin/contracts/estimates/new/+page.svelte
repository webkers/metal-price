<script>
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';

	let { form } = $props();

	let title = $state(form?.values?.title || '');
	let companyName = $state(form?.values?.company_name || '');
	let documentDate = $state(form?.values?.document_date || '');
	let notes = $state(form?.values?.notes || '');

	let selectedFile = $state(null);
	let filePreview = $state(null);
	let dragOver = $state(false);

	let isSubmitting = $state(false);
	let errorMessage = $state(form?.error || '');

	$effect(() => {
		if (form?.error) errorMessage = form.error;
	});

	function handleFileSelect(event) {
		processFile(event.target.files?.[0]);
	}

	function handleDrop(event) {
		event.preventDefault();
		dragOver = false;
		processFile(event.dataTransfer?.files?.[0]);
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
		if (!['pdf', 'xlsx', 'xls'].includes(ext)) {
			errorMessage = 'PDF 또는 엑셀(.xlsx, .xls) 파일만 업로드 가능합니다';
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
			type: ext.toUpperCase()
		};
	}

	function removeFile() {
		selectedFile = null;
		filePreview = null;
		const input = document.getElementById('fileInput');
		if (input) input.value = '';
	}

	function formatFileSize(bytes) {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
	}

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

	function getFileIcon(type) {
		switch (type?.toLowerCase()) {
			case 'pdf': return '📕';
			case 'xlsx':
			case 'xls': return '📗';
			default: return '📄';
		}
	}
</script>

<svelte:head>
	<title>산출 내역서 등록 - Metal Price Admin</title>
</svelte:head>

<div class="max-w-3xl mx-auto">
	<div class="mb-8">
		<a href="/admin/contracts?tab=estimates" class="inline-flex items-center gap-2 text-sm notion-text-secondary hover:notion-text-primary mb-4">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
				<path fill-rule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clip-rule="evenodd" />
			</svg>
			목록으로
		</a>
		<h1 class="text-2xl font-bold notion-text-primary mb-2">📊 산출 내역서 등록</h1>
		<p class="notion-text-secondary">
			엑셀(.xlsx, .xls) 또는 PDF 산출 내역서를 업로드하면 AI가 분석해 출력 가능한 HTML 양식으로 저장합니다.
		</p>
	</div>

	<div class="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
		<div class="flex items-start gap-3">
			<span class="text-2xl">🤖</span>
			<div>
				<p class="text-blue-800 font-medium mb-1">AI 분석 안내</p>
				<p class="text-blue-700 text-sm">
					업로드된 파일에서 항목·수량·단가·금액을 자동으로 추출해 HTML 표로 변환합니다.<br/>
					원본 파일은 Storage에 안전하게 보관되며, 추후 재분석/다운로드가 가능합니다.<br/>
					<span class="text-blue-600">분석에 30초~1분 정도 소요될 수 있습니다.</span>
				</p>
			</div>
		</div>
	</div>

	{#if errorMessage}
		<div class="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg flex items-start gap-3">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
				<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
			</svg>
			<p class="text-red-800">{errorMessage}</p>
		</div>
	{/if}

	<form method="POST" enctype="multipart/form-data" use:enhance={handleSubmit}>
		<div class="notion-card">
			<div class="space-y-6">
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
						placeholder="산출 내역서 제목 (예: ○○현장 철거 산출 내역서)"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
					/>
				</div>

				<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
					<div>
						<label for="company_name" class="block text-sm font-medium notion-text-primary mb-2">
							공급 업체명 <span class="text-xs notion-text-tertiary">(선택, 미입력 시 AI 추출)</span>
						</label>
						<input
							type="text"
							id="company_name"
							name="company_name"
							bind:value={companyName}
							maxlength="200"
							placeholder="공급/발급 업체명"
							class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>
					<div>
						<label for="document_date" class="block text-sm font-medium notion-text-primary mb-2">
							문서 작성일 <span class="text-xs notion-text-tertiary">(선택)</span>
						</label>
						<input
							type="date"
							id="document_date"
							name="document_date"
							bind:value={documentDate}
							class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
						/>
					</div>
				</div>

				<div>
					<label class="block text-sm font-medium notion-text-primary mb-2">
						산출 내역서 파일 <span class="text-red-500">*</span>
					</label>

					<input
						type="file"
						id="fileInput"
						name="file"
						accept=".pdf,.xlsx,.xls"
						onchange={handleFileSelect}
						class="hidden"
					/>

					{#if filePreview}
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
							<p class="mt-2 text-sm text-green-600">✓ 등록 시 AI가 자동 분석합니다</p>
						</div>
					{:else}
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
									<span>📗</span>
								</div>
								<div>
									<p class="notion-text-primary font-medium">파일을 드래그하거나 클릭하여 업로드</p>
									<p class="text-sm notion-text-tertiary mt-1">PDF, XLSX, XLS 지원 (최대 10MB)</p>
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

				<div>
					<label for="notes" class="block text-sm font-medium notion-text-primary mb-2">메모</label>
					<textarea
						id="notes"
						name="notes"
						bind:value={notes}
						rows="3"
						maxlength="2000"
						placeholder="산출 내역서에 대한 메모 (선택사항)"
						class="w-full px-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
					></textarea>
					<p class="mt-1 text-xs notion-text-tertiary text-right">{notes.length}/2000</p>
				</div>
			</div>

			<div class="flex justify-end gap-3 mt-8 pt-6 border-t notion-border">
				<a href="/admin/contracts?tab=estimates">
					<button type="button" class="px-4 py-2 border notion-border hover:bg-gray-50 rounded-md transition-colors">
						취소
					</button>
				</a>
				<button
					type="submit"
					disabled={isSubmitting || !title || !selectedFile}
					class="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
				>
					{#if isSubmitting}
						<svg class="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
							<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
							<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
						</svg>
						<span>AI 분석 중... (최대 1분)</span>
					{:else}
						<span>AI 분석 후 등록</span>
					{/if}
				</button>
			</div>
		</div>
	</form>
</div>
