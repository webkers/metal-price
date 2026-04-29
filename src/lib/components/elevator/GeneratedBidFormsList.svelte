<script>
	import { printBidFormInNewWindow } from '$lib/utils/printEstimate.js';

	let { items = $bindable([]) } = $props();

	let viewerOpen = $state(false);
	let viewerLoading = $state(false);
	let viewerData = $state(null);
	let viewerError = $state('');
	let isDeletingId = $state(null);

	async function openViewer(id) {
		viewerOpen = true;
		viewerLoading = true;
		viewerError = '';
		viewerData = null;
		try {
			const res = await fetch(`/api/elevator-bids/generate-bid-form/${id}`);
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
		if (!confirm('이 입찰서를 삭제하시겠습니까?')) return;
		isDeletingId = id;
		try {
			const res = await fetch(`/api/elevator-bids/generate-bid-form/${id}`, { method: 'DELETE' });
			const result = await res.json();
			if (result.success) {
				items = items.filter((item) => item.id !== id);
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

	async function printItem(item) {
		let html = item.generated_html;
		if (!html) {
			try {
				const res = await fetch(`/api/elevator-bids/generate-bid-form/${item.id}`);
				const result = await res.json();
				if (!result.success) throw new Error(result.error || '조회 실패');
				html = result.data.generated_html;
			} catch (err) {
				alert('인쇄용 데이터 조회 실패: ' + err.message);
				return;
			}
		}
		printBidFormInNewWindow({
			html,
			title: item.title || '입찰서'
		});
	}

	function printCurrent() {
		if (!viewerData?.generated_html) return;
		printBidFormInNewWindow({
			html: viewerData.generated_html,
			title: viewerData.title || '입찰서'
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

	function formatCurrency(value) {
		const number = Number(value);
		if (!Number.isFinite(number) || number <= 0) return '-';
		return `${new Intl.NumberFormat('ko-KR').format(Math.round(number))}원`;
	}
</script>

<div class="card bg-base-100 shadow-sm border border-gray-200 mt-6">
	<div class="card-body">
		<div class="flex items-center justify-between mb-4 flex-wrap gap-2">
			<h2 class="card-title text-lg">📝 생성된 입찰서 <span class="text-sm font-normal text-gray-500">({items.length}건)</span></h2>
		</div>

		{#if items.length === 0}
			<div class="text-center py-8 text-gray-500">
				<div class="text-3xl mb-2">📝</div>
				<p class="text-sm">아직 생성된 입찰서가 없습니다.</p>
				<p class="text-xs mt-1">위의 "📝 입찰서 생성" 버튼으로 새 입찰서를 만들 수 있습니다.</p>
			</div>
		{:else}
			<div class="overflow-x-auto">
				<table class="table table-sm">
					<thead>
						<tr>
							<th>생성일</th>
							<th>제목 / 양식</th>
							<th>업체 / 금액</th>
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
									<div class="text-xs text-gray-500">
										{item.template_source_label || item.template_title || '입찰서 양식'}
									</div>
								</td>
								<td>
									<div class="text-sm">{item.company_name || '-'}</div>
									<div class="text-xs text-gray-500">
										{#if item.winning_rank}{item.winning_rank}순위 · {/if}{formatCurrency(item.bid_amount)}
									</div>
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

{#if viewerOpen}
	<div class="fixed inset-0 bg-black/50 flex items-start justify-center p-4 z-50 overflow-y-auto" role="dialog" aria-modal="true">
		<button type="button" class="absolute inset-0 w-full h-full cursor-default" onclick={closeViewer} aria-label="닫기"></button>
		<div class="bg-white rounded-lg shadow-xl max-w-5xl w-full my-8 relative z-10 flex flex-col max-h-[92vh]">
			<div class="flex items-center justify-between px-6 py-4 border-b border-gray-200">
				<h2 class="text-lg font-semibold notion-text-primary">
					{viewerData?.title || '입찰서'}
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
								{#each viewerData.ai_warnings as warning}
									<li>{warning}</li>
								{/each}
							</ul>
						</div>
					{/if}
					<div class="bid-form-preview-shell">
						{@html viewerData.generated_html}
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
