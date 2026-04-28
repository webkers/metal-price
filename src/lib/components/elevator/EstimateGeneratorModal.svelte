<script>
	import { printEstimateInNewWindow } from '$lib/utils/printEstimate.js';

	let { bidId, templates = [], onClose, onGenerated } = $props();

	let step = $state(1); // 1: 템플릿 선택, 2: 생성중, 3: 결과
	let selectedTemplateId = $state(null);
	let isGenerating = $state(false);
	let errorMsg = $state('');
	let generated = $state(null); // { id, title, generated_html, variables_used, warnings, ... }

	function selectTemplate(id) {
		selectedTemplateId = id;
	}

	async function startGenerate() {
		if (!selectedTemplateId) {
			errorMsg = '템플릿을 선택해주세요';
			return;
		}
		errorMsg = '';
		step = 2;
		isGenerating = true;
		try {
			const res = await fetch('/api/elevator-bids/generate-estimate', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ bid_id: bidId, template_id: selectedTemplateId })
			});
			const result = await res.json();
			if (!result.success) {
				errorMsg = result.error || '생성 실패';
				step = 1;
				return;
			}
			generated = result.data;
			step = 3;
			// 부모에 새 항목 알림
			if (typeof onGenerated === 'function') {
				onGenerated({
					id: generated.id,
					title: generated.title,
					template_title: generated.template_title,
					ai_warnings: generated.ai_warnings,
					analysis_model: generated.analysis_model,
					created_at: generated.created_at
				});
			}
		} catch (err) {
			console.error(err);
			errorMsg = '서버 오류: ' + err.message;
			step = 1;
		} finally {
			isGenerating = false;
		}
	}

	function printEstimate() {
		// 새 창에서 본문만 인쇄 — 모달 layout/positioning에 영향 받지 않음
		if (!generated?.generated_html) return;
		printEstimateInNewWindow({
			html: generated.generated_html,
			overlayImages: generated.overlay_images || [],
			title: generated.title || '산출내역서'
		});
	}

	function close() {
		if (typeof onClose === 'function') onClose();
	}

	function backToSelect() {
		step = 1;
		generated = null;
	}

	function formatDate(d) {
		if (!d) return '-';
		try {
			return new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(d));
		} catch {
			return d;
		}
	}

	function getFileIcon(type) {
		switch ((type || '').toLowerCase()) {
			case 'pdf': return '📕';
			case 'xlsx':
			case 'xls': return '📗';
			default: return '📄';
		}
	}
</script>

<div class="fixed inset-0 bg-black/50 flex items-start justify-center p-4 z-50 overflow-y-auto" role="dialog" aria-modal="true">
	<button type="button" class="absolute inset-0 w-full h-full cursor-default" onclick={close} aria-label="닫기"></button>
	<div class="bg-white rounded-lg shadow-xl max-w-5xl w-full my-8 relative z-10 flex flex-col max-h-[92vh]">
		<!-- 헤더 -->
		<div class="flex items-center justify-between px-6 py-4 border-b border-gray-200">
			<div>
				<h2 class="text-lg font-semibold notion-text-primary">📊 산출 내역서 생성</h2>
				<p class="text-xs notion-text-tertiary mt-0.5">
					{#if step === 1}1단계 — 템플릿 선택{:else if step === 2}2단계 — AI 분석 중{:else}3단계 — 생성 결과{/if}
				</p>
			</div>
			<button type="button" onclick={close} class="text-gray-400 hover:text-gray-600 p-1" aria-label="닫기">
				<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>

		<!-- 본문 -->
		<div class="flex-1 overflow-y-auto p-6">
			{#if errorMsg}
				<div class="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">{errorMsg}</div>
			{/if}

			{#if step === 1}
				{#if templates.length === 0}
					<div class="text-center py-16">
						<div class="text-5xl mb-3">📊</div>
						<p class="notion-text-secondary mb-2">사용 가능한 산출 내역서 템플릿이 없습니다.</p>
						<p class="text-sm notion-text-tertiary">먼저 <a href="/admin/contracts?tab=estimates" class="text-blue-600 hover:underline">산출 내역서 관리</a>에서 템플릿을 등록해주세요.</p>
					</div>
				{:else}
					<p class="text-sm notion-text-secondary mb-4">
						입찰 정보로 채워질 산출 내역서 템플릿을 선택하세요. 템플릿의 <strong>고정값</strong>은 그대로 사용되고, 나머지 변수는 AI가 입찰 정보(낙찰업체·물건·낙찰가 등)로 채웁니다.
					</p>
					<div class="grid grid-cols-1 md:grid-cols-2 gap-3">
						{#each templates as t (t.id)}
							<button
								type="button"
								onclick={() => selectTemplate(t.id)}
								class="text-left border-2 rounded-lg p-4 transition-all hover:shadow-md
									{selectedTemplateId === t.id ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:border-gray-300'}"
							>
								<div class="flex items-start gap-3">
									<span class="text-2xl">{getFileIcon(t.source_file_type)}</span>
									<div class="flex-1 min-w-0">
										<div class="font-medium notion-text-primary truncate" title={t.title}>{t.title}</div>
										<div class="text-xs notion-text-tertiary mt-1">
											{t.company_name || '(업체 미지정)'} · {formatDate(t.document_date)}
										</div>
									</div>
									{#if selectedTemplateId === t.id}
										<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-blue-600 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor">
											<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
										</svg>
									{/if}
								</div>
							</button>
						{/each}
					</div>
				{/if}
			{:else if step === 2}
				<div class="text-center py-16">
					<svg class="animate-spin h-12 w-12 text-blue-500 mx-auto mb-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
						<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
						<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
					</svg>
					<p class="text-lg font-medium notion-text-primary mb-1">AI가 입찰 정보로 변수를 채우는 중입니다...</p>
					<p class="text-sm notion-text-tertiary">최대 1분 정도 소요될 수 있습니다.</p>
				</div>
			{:else if step === 3 && generated}
				{#if generated.warnings && generated.warnings.length > 0}
					<div class="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded">
						<p class="font-medium text-yellow-800 text-sm mb-1">⚠️ AI 분석 경고</p>
						<ul class="text-xs text-yellow-700 list-disc pl-5 space-y-0.5">
							{#each generated.warnings as w}<li>{w}</li>{/each}
						</ul>
					</div>
				{/if}
				<!-- A4 종이 비율 미리보기: 화면에서도 인쇄 결과를 그대로 확인 가능 -->
				<div class="estimate-html-container print-target a4-preview">
					<div class="estimate-doc-body">
						{@html generated.generated_html}
					</div>
					<!-- 오버레이 이미지 (도장 등) — 템플릿에서 복사된 절대위치 이미지들 -->
					{#each (generated.overlay_images || []) as ov (ov.id)}
						{#if ov?.url}
							<img
								src={ov.url}
								alt=""
								class="overlay-readonly"
								style="left: {ov.x}px; top: {ov.y}px; width: {ov.width}px; height: {ov.height}px; z-index: {ov.z ?? 10};"
							/>
						{/if}
					{/each}
				</div>
			{/if}
		</div>

		<!-- 풋터 -->
		<div class="flex justify-between items-center px-6 py-4 border-t border-gray-200 gap-2">
			<div class="text-xs notion-text-tertiary">
				{#if step === 3 && generated}
					생성됨 · 모델: {generated.analysis_model || 'N/A'} · 변수 {generated.token_count ?? '?'}건
				{/if}
			</div>
			<div class="flex gap-2">
				{#if step === 1}
					<button type="button" onclick={close} class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded">취소</button>
					<button
						type="button"
						onclick={startGenerate}
						disabled={!selectedTemplateId || isGenerating}
						class="px-4 py-2 text-sm bg-emerald-600 hover:bg-emerald-700 text-white rounded disabled:opacity-50"
					>
						AI 생성 시작
					</button>
				{:else if step === 3}
					<button type="button" onclick={backToSelect} class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded">
						다른 템플릿
					</button>
					<button type="button" onclick={printEstimate} class="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded">
						🖨️ 인쇄 / PDF 저장
					</button>
					<button type="button" onclick={close} class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded">
						닫기
					</button>
				{/if}
			</div>
		</div>
	</div>
</div>

<style>
	/* ===== A4 종이 미리보기 (화면 = 인쇄 결과) ===== */
	:global(.estimate-html-container.a4-preview) {
		width: 210mm;
		min-height: 297mm;
		padding: 15mm;
		margin: 0 auto;
		background: #fff;
		box-shadow: 0 0 12px rgba(0, 0, 0, 0.12);
		box-sizing: border-box;
		position: relative; /* 오버레이 절대 위치 기준 */
		overflow: hidden;
	}

	/* 템플릿 HTML이 max-w-5xl·p-4 같은 Tailwind 폭 제한을 가지고 있을 때 무력화
	 * (a4-preview가 이미 페이지 크기와 padding을 책임짐) */
	:global(.a4-preview .estimate-faithful > div),
	:global(.a4-preview .estimate-faithful [class*="max-w-"]) {
		max-width: none !important;
		width: 100% !important;
		margin-left: 0 !important;
		margin-right: 0 !important;
		padding-left: 0 !important;
		padding-right: 0 !important;
	}
	:global(.a4-preview .estimate-faithful .text-xs),
	:global(.a4-preview .estimate-faithful .text-sm),
	:global(.a4-preview .estimate-faithful .text-base) {
		font-size: inherit !important;
	}

	/* 산출 내역서 본문 스타일 (A4 인쇄 기준 폰트/패딩) */
	:global(.a4-preview .estimate-faithful),
	:global(.estimate-html-container .estimate-faithful) {
		font-family: 'Pretendard', 'Noto Sans KR', -apple-system, BlinkMacSystemFont, sans-serif;
		color: #1f2937;
	}
	:global(.a4-preview .estimate-faithful) {
		font-size: 11pt;
		line-height: 1.45;
	}
	:global(.a4-preview .estimate-faithful h1),
	:global(.a4-preview .estimate-faithful h2),
	:global(.a4-preview .estimate-faithful h3) {
		font-weight: 700;
		text-align: center;
		margin: 4pt 0 8pt;
	}
	:global(.a4-preview .estimate-faithful h1) { font-size: 18pt; }
	:global(.a4-preview .estimate-faithful h2) { font-size: 14pt; }
	:global(.a4-preview .estimate-faithful h3) { font-size: 12pt; }
	:global(.a4-preview .estimate-faithful table) {
		border-collapse: collapse;
		width: 100%;
		margin: 6pt 0;
		font-size: 10pt;
		background: #fff;
		/* 컬럼 너비를 첫 행 기준으로 고정 → 모든 행에서 일관된 정렬 (합계행 colspan 등) */
		table-layout: fixed;
	}
	:global(.a4-preview .estimate-faithful td),
	:global(.a4-preview .estimate-faithful th) {
		border: 0.5pt solid #94a3b8;
		padding: 4pt 6pt;
		vertical-align: middle;
		line-height: 1.4;
		/* 한국어 친화적 줄바꿈: 음절 가운데서 끊지 않고 공백/구두점에서만 줄바꿈 */
		word-break: keep-all;
		overflow-wrap: break-word;
	}
	:global(.a4-preview .estimate-faithful th) {
		background: #f1f5f9;
		font-weight: 600;
		color: #334155;
		text-align: center;
	}
	:global(.a4-preview .estimate-faithful td[data-t='n']) {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	:global(.a4-preview .estimate-faithful td[data-t='d']) {
		text-align: center;
	}

	/* 템플릿 변수 토큰 (미입력 자리 표시) */
	:global(.estimate-html-container .template-token) {
		display: inline-block;
		padding: 1px 6px;
		background: rgba(59, 130, 246, 0.1);
		color: #1d4ed8;
		border: 1px dashed rgba(59, 130, 246, 0.5);
		border-radius: 3px;
		font-family: ui-monospace, monospace;
		font-size: 9pt;
	}

	/* 오버레이 이미지 (도장 등 — 읽기전용) */
	:global(.estimate-html-container .overlay-readonly) {
		position: absolute;
		object-fit: contain;
		pointer-events: none;
		user-select: none;
	}

	/* ===== 인쇄(PDF 저장) 시 .print-target 영역만 노출 ===== */
	@media print {
		/* 페이지 전체 숨김 → 인쇄 대상만 보이게 */
		:global(body *) { visibility: hidden !important; }
		:global(.print-target),
		:global(.print-target *) { visibility: visible !important; }

		/* 인쇄 대상을 페이지 좌상단에 고정 */
		:global(.print-target) {
			position: absolute !important;
			left: 0 !important;
			top: 0 !important;
			width: 100% !important;
			max-width: none !important;
			margin: 0 !important;
			padding: 12mm !important;
			background: #fff !important;
			box-shadow: none !important;
			border: 0 !important;
			min-height: auto !important;
		}

		/* 모달 백드롭 투명화 */
		:global(.fixed.inset-0) { background: transparent !important; }

		/* 템플릿 토큰 dashed 보더/배경 제거 → 깔끔한 텍스트 */
		:global(.estimate-faithful .template-token) {
			border-color: transparent !important;
			background: transparent !important;
			padding: 0 !important;
			color: inherit !important;
		}

		/* 표 페이지 나눔 친화적 처리 */
		:global(.estimate-faithful table) { page-break-inside: auto; }
		:global(.estimate-faithful tr) {
			page-break-inside: avoid;
			page-break-after: auto;
		}
		:global(.estimate-faithful thead) { display: table-header-group; }

		/* 인쇄 시 배경/색상 보존 (합계행 강조 등) */
		:global(*) {
			-webkit-print-color-adjust: exact !important;
			print-color-adjust: exact !important;
		}

		@page {
			size: A4 portrait;
			margin: 0; /* .print-target padding으로 여백 처리 */
		}
	}
</style>
