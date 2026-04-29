<script>
	import { page } from '$app/state';
	import { printBidFormInNewWindow } from '$lib/utils/printEstimate.js';

	let {
		bidId,
		bidResults = [],
		onClose,
		onGenerated
	} = $props();

	let step = $state(1); // 1: 기준 선택, 2: 생성중, 3: 결과
	let selectedRank = $state(bidResults?.[0]?.rank || 1);
	let isGenerating = $state(false);
	let errorMsg = $state('');
	let generated = $state(null);
	let resolvedBidId = $derived(resolveBidId(bidId));

	function close() {
		if (typeof onClose === 'function') onClose();
	}

	async function startGenerate() {
		if (!resolvedBidId) {
			errorMsg = '입찰 ID를 확인할 수 없습니다. 페이지를 새로고침한 뒤 다시 시도해주세요.';
			return;
		}

		errorMsg = '';
		step = 2;
		isGenerating = true;

		try {
			const res = await fetch(`/api/elevator-bids/${encodeURIComponent(resolvedBidId)}/generate-bid-form`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					bid_id: resolvedBidId,
					winning_rank: selectedRank
				})
			});
			const result = await res.json();
			if (!result.success) {
				errorMsg = result.error || '생성 실패';
				step = 1;
				return;
			}

			generated = result.data;
			step = 3;
			if (typeof onGenerated === 'function') {
				onGenerated({
					id: generated.id,
					title: generated.title,
					template_title: generated.template_title,
					template_source_label: generated.template_source_label,
					ai_warnings: generated.ai_warnings,
					analysis_model: generated.analysis_model,
					winning_rank: generated.winning_rank,
					company_name: generated.company_name,
					bid_amount: generated.bid_amount,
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

	function printBidForm() {
		if (!generated?.generated_html) return;
		printBidFormInNewWindow({
			html: generated.generated_html,
			title: generated.title || '입찰서'
		});
	}

	function backToSelect() {
		step = 1;
		generated = null;
	}

	function formatCurrency(value) {
		const number = Number(value);
		if (!Number.isFinite(number) || number <= 0) return '-';
		return `${new Intl.NumberFormat('ko-KR').format(Math.round(number))}원`;
	}

	function resolveBidId(value) {
		const direct = String(value || '').trim();
		if (direct) return direct;

		const match = page.url.pathname.match(/\/admin\/elevator-bids\/([^/]+)/);
		return match?.[1] || '';
	}
</script>

<div class="fixed inset-0 bg-black/50 flex items-start justify-center p-4 z-50 overflow-y-auto" role="dialog" aria-modal="true">
	<button type="button" class="absolute inset-0 w-full h-full cursor-default" onclick={close} aria-label="닫기"></button>
	<div class="bg-white rounded-lg shadow-xl max-w-5xl w-full my-8 relative z-10 flex flex-col max-h-[92vh]">
		<div class="flex items-center justify-between px-6 py-4 border-b border-gray-200">
			<div>
				<h2 class="text-lg font-semibold notion-text-primary">📝 입찰서 생성</h2>
				<p class="text-xs notion-text-tertiary mt-0.5">
					{#if step === 1}1단계 — 생성 기준 확인{:else if step === 2}2단계 — AI 분석 중{:else}3단계 — 생성 결과{/if}
				</p>
			</div>
			<button type="button" onclick={close} class="text-gray-400 hover:text-gray-600 p-1" aria-label="닫기">
				<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
				</svg>
			</button>
		</div>

		<div class="flex-1 overflow-y-auto p-6">
			{#if errorMsg}
				<div class="mb-4 p-3 bg-red-50 border border-red-200 rounded text-red-700 text-sm">{errorMsg}</div>
			{/if}

			{#if step === 1}
				<div class="space-y-4">
					<div class="rounded-lg border border-blue-100 bg-blue-50 p-4 text-sm text-blue-800">
						저장된 입찰서 양식을 원본 구조 그대로 사용하고, 입찰정보와 선택한 입찰/낙찰 결과를 AI가 분석해 빈칸을 채웁니다.
					</div>

					{#if bidResults.length > 0}
						<div class="form-control max-w-sm">
							<label class="label" for="bid_form_rank">
								<span class="label-text">입찰자/금액 기준</span>
							</label>
							<select id="bid_form_rank" class="select select-bordered" bind:value={selectedRank}>
								{#each bidResults as result (result.rank)}
									<option value={result.rank}>
										{result.rank}순위 · {result.company_name} · {formatCurrency(result.bid_amount)}
									</option>
								{/each}
							</select>
						</div>
					{:else}
						<div class="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
							낙찰/입찰 결과가 없어 업체명과 입찰가액 일부가 비어 있을 수 있습니다. 물건정보의 단가가 있으면 금액 산정에 사용합니다.
						</div>
					{/if}
				</div>
			{:else if step === 2}
				<div class="text-center py-16">
					<svg class="animate-spin h-12 w-12 text-blue-500 mx-auto mb-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
						<circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
						<path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
					</svg>
					<p class="text-lg font-medium notion-text-primary mb-1">AI가 입찰서 필드를 분석하고 있습니다...</p>
					<p class="text-sm notion-text-tertiary">원본 양식 구조는 유지하고 값만 채웁니다.</p>
				</div>
			{:else if step === 3 && generated}
				{#if generated.warnings && generated.warnings.length > 0}
					<div class="mb-4 p-3 bg-yellow-50 border border-yellow-200 rounded">
						<p class="font-medium text-yellow-800 text-sm mb-1">⚠️ AI 분석 경고</p>
						<ul class="text-xs text-yellow-700 list-disc pl-5 space-y-0.5">
							{#each generated.warnings as warning}
								<li>{warning}</li>
							{/each}
						</ul>
					</div>
				{/if}
				<div class="bid-form-preview-shell">
					{@html generated.generated_html}
				</div>
			{/if}
		</div>

		<div class="flex justify-between items-center px-6 py-4 border-t border-gray-200 gap-2">
			<div class="text-xs notion-text-tertiary">
				{#if step === 3 && generated}
					생성됨 · 모델: {generated.analysis_model || 'N/A'} · 필드 {generated.target_count ?? '?'}건
				{/if}
			</div>
			<div class="flex gap-2">
				{#if step === 1}
					<button type="button" onclick={close} class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded">취소</button>
					<button
						type="button"
						onclick={startGenerate}
						disabled={isGenerating}
						class="px-4 py-2 text-sm bg-emerald-600 hover:bg-emerald-700 text-white rounded disabled:opacity-50"
					>
						AI 생성 시작
					</button>
				{:else if step === 3}
					<button type="button" onclick={backToSelect} class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded">
						기준 변경
					</button>
					<button type="button" onclick={printBidForm} class="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded">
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
	.bid-form-preview-shell {
		max-width: 100%;
		overflow: auto;
		background: #f3f4f6;
		padding: 16px;
		border-radius: 8px;
	}

	.bid-form-preview-shell :global(.bid-form-faithful) {
		box-shadow: 0 0 12px rgba(0, 0, 0, 0.12);
	}
</style>
