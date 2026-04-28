<script>
	import { printEstimateInNewWindow } from '$lib/utils/printEstimate.js';

	let { items = $bindable([]) } = $props();

	let viewerOpen = $state(false);
	let viewerLoading = $state(false);
	let viewerData = $state(null); // 상세 fetch 결과
	let viewerError = $state('');
	let isDeletingId = $state(null);

	async function openViewer(id) {
		viewerOpen = true;
		viewerLoading = true;
		viewerError = '';
		viewerData = null;
		try {
			const res = await fetch(`/api/elevator-bids/generate-estimate/${id}`);
			const result = await res.json();
			if (!result.success) {
				viewerError = result.error || '조회 실패';
			} else {
				viewerData = result.data;
			}
		} catch (err) {
			viewerError = '서버 오류: ' + err.message;
		} finally {
			viewerLoading = false;
		}
	}

	function closeViewer() {
		viewerOpen = false;
		viewerData = null;
		viewerError = '';
	}

	async function deleteItem(id) {
		if (!confirm('이 산출 내역서를 삭제하시겠습니까?')) return;
		isDeletingId = id;
		try {
			const res = await fetch(`/api/elevator-bids/generate-estimate/${id}`, { method: 'DELETE' });
			const result = await res.json();
			if (result.success) {
				items = items.filter((it) => it.id !== id);
				if (viewerData?.id === id) closeViewer();
			} else {
				alert(result.error || '삭제 실패');
			}
		} catch (err) {
			alert('서버 오류: ' + err.message);
		} finally {
			isDeletingId = null;
		}
	}

	/**
	 * 인쇄(또는 PDF 저장) — 새 창에서 본문만 출력.
	 * 모달의 position:fixed/flex 컨테이너와 무관하게 안정적으로 인쇄됨.
	 */
	async function printItem(item) {
		// 목록의 row 데이터에는 generated_html이 없을 수 있음 → API로 조회
		let html = item.generated_html;
		let overlays = item.overlay_images;
		if (!html) {
			try {
				const res = await fetch(`/api/elevator-bids/generate-estimate/${item.id}`);
				const result = await res.json();
				if (!result.success) throw new Error(result.error || '조회 실패');
				html = result.data.generated_html;
				overlays = result.data.overlay_images || [];
			} catch (err) {
				alert('인쇄용 데이터 조회 실패: ' + err.message);
				return;
			}
		}
		printEstimateInNewWindow({
			html,
			overlayImages: overlays || [],
			title: item.title || '산출내역서'
		});
	}

	function printCurrent() {
		if (!viewerData?.generated_html) return;
		printEstimateInNewWindow({
			html: viewerData.generated_html,
			overlayImages: viewerData.overlay_images || [],
			title: viewerData.title || '산출내역서'
		});
	}

	function formatDateTime(value) {
		if (!value) return '-';
		try {
			return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
		} catch {
			return value;
		}
	}
</script>

<div class="card bg-base-100 shadow-sm border border-gray-200 mt-6">
	<div class="card-body">
		<div class="flex items-center justify-between mb-4 flex-wrap gap-2">
			<h2 class="card-title text-lg">📋 생성된 산출 내역서 <span class="text-sm font-normal text-gray-500">({items.length}건)</span></h2>
		</div>

		{#if items.length === 0}
			<div class="text-center py-8 text-gray-500">
				<div class="text-3xl mb-2">📊</div>
				<p class="text-sm">아직 생성된 산출 내역서가 없습니다.</p>
				<p class="text-xs mt-1">위의 "📊 산출 내역서 생성" 버튼을 눌러 새로 만들어보세요.</p>
			</div>
		{:else}
			<div class="overflow-x-auto">
				<table class="table table-sm">
					<thead>
						<tr>
							<th>생성일</th>
							<th>제목 / 템플릿</th>
							<th>AI 모델</th>
							<th class="text-center">경고</th>
							<th class="text-right">작업</th>
						</tr>
					</thead>
					<tbody>
						{#each items as item (item.id)}
							<tr class="hover">
								<td class="text-xs text-gray-500 whitespace-nowrap">{formatDateTime(item.created_at)}</td>
								<td>
									<div class="font-medium">{item.title}</div>
									{#if item.template_title && item.template_title !== item.title}
										<div class="text-xs text-gray-500">템플릿: {item.template_title}</div>
									{/if}
								</td>
								<td>
									{#if item.analysis_model}
										<span class="badge badge-ghost badge-sm">{item.analysis_model}</span>
									{:else}
										<span class="text-xs text-gray-400">-</span>
									{/if}
								</td>
								<td class="text-center">
									{#if item.ai_warnings && item.ai_warnings.length > 0}
										<span class="badge badge-warning badge-sm" title={item.ai_warnings.join('\n')}>{item.ai_warnings.length}</span>
									{:else}
										<span class="text-xs text-gray-400">-</span>
									{/if}
								</td>
								<td class="text-right whitespace-nowrap">
									<button class="btn btn-xs btn-ghost" onclick={() => openViewer(item.id)} title="보기">👁 보기</button>
									<button class="btn btn-xs btn-ghost" onclick={() => printItem(item)} title="인쇄 / PDF 저장">🖨️ 인쇄</button>
									<button
										class="btn btn-xs btn-ghost text-error"
										onclick={() => deleteItem(item.id)}
										disabled={isDeletingId === item.id}
										title="삭제"
									>
										{isDeletingId === item.id ? '...' : '🗑'}
									</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>
</div>

<!-- 보기 모달 -->
{#if viewerOpen}
	<div class="fixed inset-0 bg-black/50 flex items-start justify-center p-4 z-50 overflow-y-auto" role="dialog" aria-modal="true">
		<button type="button" class="absolute inset-0 w-full h-full cursor-default" onclick={closeViewer} aria-label="닫기"></button>
		<div class="bg-white rounded-lg shadow-xl max-w-5xl w-full my-8 relative z-10 flex flex-col max-h-[92vh]">
			<div class="flex items-center justify-between px-6 py-4 border-b border-gray-200">
				<h2 class="text-lg font-semibold notion-text-primary">
					{viewerData?.title || '산출 내역서'}
				</h2>
				<button type="button" onclick={closeViewer} class="text-gray-400 hover:text-gray-600 p-1" aria-label="닫기">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>
			<div class="flex-1 overflow-y-auto p-6">
				{#if viewerLoading}
					<div class="text-center py-12">
						<svg class="animate-spin h-8 w-8 text-blue-500 mx-auto" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
							<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
							<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
						</svg>
					</div>
				{:else if viewerError}
					<div class="p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">{viewerError}</div>
				{:else if viewerData}
					{#if viewerData.ai_warnings && viewerData.ai_warnings.length > 0}
						<div class="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded">
							<p class="font-medium text-yellow-800 text-sm mb-1">⚠️ AI 분석 경고</p>
							<ul class="text-xs text-yellow-700 list-disc pl-5 space-y-0.5">
								{#each viewerData.ai_warnings as w}<li>{w}</li>{/each}
							</ul>
						</div>
					{/if}
					<!-- A4 종이 비율 미리보기: 화면에서도 인쇄 결과를 그대로 확인 가능 -->
					<div class="estimate-html-container print-target a4-preview">
						<div class="estimate-doc-body">
							{@html viewerData.generated_html}
						</div>
						<!-- 오버레이 이미지 (도장 등) — 템플릿에서 복사된 절대위치 이미지들 -->
						{#each (viewerData.overlay_images || []) as ov (ov.id)}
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
			<div class="flex justify-end items-center px-6 py-4 border-t border-gray-200 gap-2">
				{#if viewerData}
					<button type="button" onclick={printCurrent} class="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded">
						🖨️ 인쇄 / PDF 저장
					</button>
				{/if}
				<button type="button" onclick={closeViewer} class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded">닫기</button>
			</div>
		</div>
	</div>
{/if}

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
		position: relative;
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
		:global(body *) { visibility: hidden !important; }
		:global(.print-target),
		:global(.print-target *) { visibility: visible !important; }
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
		:global(.fixed.inset-0) { background: transparent !important; }
		:global(.estimate-faithful .template-token) {
			border-color: transparent !important;
			background: transparent !important;
			padding: 0 !important;
			color: inherit !important;
		}
		:global(.estimate-faithful table) { page-break-inside: auto; }
		:global(.estimate-faithful tr) {
			page-break-inside: avoid;
			page-break-after: auto;
		}
		:global(.estimate-faithful thead) { display: table-header-group; }
		:global(*) {
			-webkit-print-color-adjust: exact !important;
			print-color-adjust: exact !important;
		}
		@page {
			size: A4 portrait;
			margin: 0;
		}
	}
</style>
