<script>
	/**
	 * 공고문 내용 확인 모달 컴포넌트
	 */

	let {
		show = $bindable(false),
		content = '',
		contentHtml = '',
		title = '공고문 내용'
	} = $props();

	function escapeHtml(value) {
		return String(value || '')
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#39;');
	}

	// 모달 닫기
	function closeModal() {
		show = false;
	}

	// 인쇄 기능
	function handlePrint() {
		const printWindow = window.open('', '_blank');
		if (printWindow) {
			printWindow.document.write(`
				<!DOCTYPE html>
				<html>
				<head>
					<title>${title}</title>
					<style>
						body {
							font-family: 'Malgun Gothic', sans-serif;
							padding: 20px;
							line-height: 1.6;
							white-space: pre-wrap;
							word-wrap: break-word;
						}
						h1 {
							font-size: 18px;
							margin-bottom: 20px;
							border-bottom: 2px solid #333;
							padding-bottom: 10px;
						}
						@media print {
							body { padding: 0; }
						}
						.bid-form-faithful {
							margin: 0 auto;
							color: #000;
							white-space: normal;
						}
						.bid-form-faithful table {
							border-collapse: collapse;
							table-layout: fixed;
						}
						.bid-form-faithful th,
						.bid-form-faithful td {
							border: 1px solid #000;
							vertical-align: middle;
							white-space: pre-wrap;
							font-weight: 400;
						}
						.bid-form-faithful th {
							font-weight: 700;
						}
					</style>
				</head>
					<body>
					<h1>${escapeHtml(title)}</h1>
					${contentHtml || `<pre>${escapeHtml(content)}</pre>`}
				</body>
				</html>
			`);
			printWindow.document.close();
			printWindow.print();
		}
	}

	// 클립보드 복사
	let copied = $state(false);
	async function handleCopy() {
		try {
			await navigator.clipboard.writeText(content || contentHtml);
			copied = true;
			setTimeout(() => {
				copied = false;
			}, 2000);
		} catch (err) {
			console.error('복사 실패:', err);
		}
	}
</script>

{#if show}
	<div class="modal modal-open">
		<div class="modal-box max-w-5xl max-h-[85vh]">
			<!-- 헤더 -->
			<div class="flex items-center justify-between mb-4 sticky top-0 bg-base-100 z-10 pb-2 border-b">
				<h3 class="font-bold text-lg flex items-center gap-2">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
					</svg>
					{title}
				</h3>
				<div class="flex items-center gap-2">
					<!-- 복사 버튼 -->
					<button
						class="btn btn-sm btn-outline gap-1"
						onclick={handleCopy}
						title="내용 복사"
					>
						{#if copied}
							<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
							</svg>
							복사됨
						{:else}
							<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
							</svg>
							복사
						{/if}
					</button>
					<!-- 인쇄 버튼 -->
					<button
						class="btn btn-sm btn-outline gap-1"
						onclick={handlePrint}
						title="인쇄"
					>
						<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
						</svg>
						인쇄
					</button>
					<!-- 닫기 버튼 -->
					<button class="btn btn-sm btn-circle btn-ghost" onclick={closeModal}>✕</button>
				</div>
			</div>

			<!-- 내용 영역 -->
			<div class="overflow-y-auto max-h-[60vh]">
				{#if contentHtml}
					<div class="bid-form-preview-shell overflow-x-auto bg-base-100 p-2">
						{@html contentHtml}
					</div>
				{:else if content}
					<pre class="whitespace-pre-wrap break-words text-sm leading-relaxed bg-base-200 p-4 rounded-lg font-mono">{content}</pre>
				{:else}
					<div class="text-center py-8 text-gray-400">
						공고문 내용이 없습니다.
					</div>
				{/if}
			</div>

			<!-- 하단 버튼 -->
			<div class="modal-action">
				<button class="btn" onclick={closeModal}>닫기</button>
			</div>
		</div>
		<button type="button" class="modal-backdrop" onclick={closeModal} aria-label="공고문 모달 닫기"></button>
	</div>
{/if}

<style>
	:global(.bid-form-faithful) {
		color: #000;
		white-space: normal;
	}

	:global(.bid-form-faithful table) {
		border-collapse: collapse;
		table-layout: fixed;
	}

	:global(.bid-form-faithful th),
	:global(.bid-form-faithful td) {
		border: 1px solid #000;
		vertical-align: middle;
		white-space: pre-wrap;
		font-weight: 400;
	}

	:global(.bid-form-faithful th) {
		font-weight: 700;
	}
</style>
