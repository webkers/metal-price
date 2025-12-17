<script>
	/**
	 * AI 분석 결과 모달 컴포넌트
	 *
	 * @typedef {Object} SimilarBid
	 * @property {string} date - 입찰 날짜
	 * @property {string} region - 지역
	 * @property {number} quantity - 대수
	 * @property {number} winning_amount - 낙찰금액
	 * @property {string} similarity_reason - 유사 이유
	 */

	/**
	 * @typedef {Object} AnalysisData
	 * @property {number} predicted_amount - 예상 낙찰가
	 * @property {number} predicted_per_unit - 대당 예상 금액
	 * @property {string} confidence_level - 신뢰도 (low/medium/high)
	 * @property {string[]} insights - 분석 인사이트
	 * @property {SimilarBid[]} similar_bids - 유사 과거 입찰
	 * @property {boolean} is_cached - 캐시 여부
	 * @property {string} created_at - 분석 시간
	 */

	let {
		show = $bindable(false),
		loading = false,
		error = '',
		data = null,
		onReanalyze = null
	} = $props();

	// 금액 포맷팅
	function formatCurrency(value) {
		if (!value && value !== 0) return '-';
		return new Intl.NumberFormat('ko-KR').format(value) + '원';
	}

	// 날짜 포맷팅
	function formatDate(dateStr) {
		if (!dateStr) return '-';
		return new Date(dateStr).toLocaleString('ko-KR', {
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	// 신뢰도 배지 스타일
	function getConfidenceBadge(level) {
		switch (level) {
			case 'high':
				return { class: 'badge-success', text: '높음' };
			case 'medium':
				return { class: 'badge-warning', text: '보통' };
			case 'low':
			default:
				return { class: 'badge-error', text: '낮음' };
		}
	}

	// 모달 닫기
	function closeModal() {
		show = false;
	}
</script>

{#if show}
	<div class="modal modal-open">
		<div class="modal-box max-w-2xl">
			<!-- 헤더 -->
			<div class="flex items-center justify-between mb-4">
				<h3 class="font-bold text-lg flex items-center gap-2">
					<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
					</svg>
					AI 분석 결과
				</h3>
				<div class="flex items-center gap-2">
					{#if data && onReanalyze && !loading}
						<button
							class="btn btn-sm btn-outline btn-primary gap-1"
							onclick={onReanalyze}
							title="새로 분석하기"
						>
							<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
								<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
							</svg>
							새로 분석
						</button>
					{/if}
					<button class="btn btn-sm btn-circle btn-ghost" onclick={closeModal}>✕</button>
				</div>
			</div>

			<!-- 로딩 상태 (데이터 없을 때) -->
			{#if loading && !data}
				<div class="flex flex-col items-center justify-center py-12">
					<span class="loading loading-spinner loading-lg text-primary"></span>
					<p class="mt-4 text-gray-500">AI가 분석 중입니다...</p>
					<p class="text-sm text-gray-400 mt-1">잠시만 기다려주세요.</p>
				</div>
			{:else if error && !data}
				<!-- 에러 상태 -->
				<div class="alert alert-error">
					<svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
					</svg>
					<span>{error}</span>
				</div>
			{:else if data}
				<!-- 분석 결과 -->
				<div class="space-y-6 relative">
					<!-- 새로 분석 중일 때 오버레이 -->
					{#if loading}
						<div class="absolute inset-0 bg-base-100/80 flex flex-col items-center justify-center z-10 rounded-lg">
							<span class="loading loading-spinner loading-lg text-primary"></span>
							<p class="mt-4 text-gray-500 font-medium">새로 분석 중...</p>
						</div>
					{/if}
					<!-- 예상 금액 카드 -->
					<div class="grid grid-cols-2 gap-4">
						<div class="stat bg-primary/10 rounded-lg">
							<div class="stat-title">예상 낙찰가</div>
							<div class="stat-value text-primary text-2xl">
								{formatCurrency(data.predicted_amount)}
							</div>
						</div>
						<div class="stat bg-secondary/10 rounded-lg">
							<div class="stat-title">대당 예상 금액</div>
							<div class="stat-value text-secondary text-2xl">
								{formatCurrency(data.predicted_per_unit)}
							</div>
						</div>
					</div>

					<!-- 신뢰도 및 메타 정보 -->
					<div class="flex items-center justify-between bg-base-200 rounded-lg p-4">
						<div class="flex items-center gap-4">
							<div>
								<span class="text-sm text-gray-500">예측 신뢰도</span>
								<div class="mt-1">
									<span class="badge {getConfidenceBadge(data.confidence_level).class} badge-lg">
										{getConfidenceBadge(data.confidence_level).text}
									</span>
								</div>
							</div>
						</div>
						<div class="text-right text-sm">
							{#if data.is_cached}
								<span class="badge badge-outline badge-sm">캐시됨</span>
							{/if}
							<div class="text-gray-400 mt-1">
								분석 시간: {formatDate(data.created_at)}
							</div>
						</div>
					</div>

					<!-- 분석 인사이트 -->
					{#if data.insights && data.insights.length > 0}
						<div>
							<h4 class="font-semibold mb-3 flex items-center gap-2">
								<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-info" fill="none" viewBox="0 0 24 24" stroke="currentColor">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
								</svg>
								분석 인사이트
							</h4>
							<ul class="space-y-2">
								{#each data.insights as insight}
									<li class="flex items-start gap-2 text-sm">
										<span class="text-primary mt-1">•</span>
										<span>{insight}</span>
									</li>
								{/each}
							</ul>
						</div>
					{/if}

					<!-- 유사 과거 입찰 -->
					{#if data.similar_bids && data.similar_bids.length > 0}
						<div>
							<h4 class="font-semibold mb-3 flex items-center gap-2">
								<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 text-warning" fill="none" viewBox="0 0 24 24" stroke="currentColor">
									<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
								</svg>
								유사 과거 입찰 참조
							</h4>
							<div class="space-y-2">
								{#each data.similar_bids as bid}
									<div class="bg-base-200 rounded-lg p-3 text-sm">
										<div class="flex justify-between items-start">
											<div>
												<div class="font-medium">{bid.region}</div>
												<div class="text-gray-500">{bid.date} · {bid.quantity}대</div>
											</div>
											<div class="text-right">
												<div class="font-semibold text-primary">
													{formatCurrency(bid.winning_amount)}
												</div>
											</div>
										</div>
										{#if bid.similarity_reason}
											<div class="mt-2 text-xs text-gray-500 italic">
												"{bid.similarity_reason}"
											</div>
										{/if}
									</div>
								{/each}
							</div>
						</div>
					{/if}

					<!-- 안내 문구 -->
					<div class="alert alert-warning text-sm">
						<svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-5 w-5" fill="none" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
						</svg>
						<span>AI 예측은 참고용이며, 실제 낙찰가는 시장 상황에 따라 달라질 수 있습니다.</span>
					</div>
				</div>
			{:else}
				<!-- 빈 상태 -->
				<div class="text-center py-8 text-gray-400">
					분석 결과가 없습니다.
				</div>
			{/if}

			<!-- 하단 버튼 -->
			<div class="modal-action">
				<button class="btn" onclick={closeModal}>닫기</button>
			</div>
		</div>
		<div class="modal-backdrop" onclick={closeModal}></div>
	</div>
{/if}
