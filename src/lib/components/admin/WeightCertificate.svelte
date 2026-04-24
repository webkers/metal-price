<script>
	/**
	 * 계량확인서 (Weight Certificate) 모달 컴포넌트
	 * - 입출고 거래 건에 대한 계량확인서 생성 및 인쇄
	 * - 2장 출력: 공급자보관용 + 공급받는자보관용 (가로 나란히)
	 * - A4 가로(Landscape) 용지 최적화 레이아웃
	 */

	// Props
	let { item, onClose, sequenceNumber = 1 } = $props();

	// 수동 입력 필드 (선택) - item에 저장된 값이 있으면 기본값으로 사용
	let vehicleNumber = $state(item?.vehicle_number || '');
	let workerName = $state('');
	let showPrice = $state(true); // 단가/금액 표기 여부

	// 회사 정보 (Phase 1: 하드코딩)
	const companyInfo = {
		name: '(주)나경산업',
		address: '경기도 파주시 광탄면 바랑길 132-12, 2층',
		tel: '010-9111-5521',
		fax: ''
	};

	// 2장 출력용 라벨
	const copyLabels = ['공급자보관용', '공급받는자보관용'];

	// 날짜 포맷팅
	function formatDate(dateString) {
		const date = new Date(dateString);
		return new Intl.DateTimeFormat('ko-KR', {
			year: 'numeric',
			month: 'long',
			day: 'numeric'
		}).format(date);
	}

	// 시간 포맷팅 (HH:MM)
	function formatTime(dateString) {
		if (!dateString) return '';
		const date = new Date(dateString);
		const hours = String(date.getHours()).padStart(2, '0');
		const minutes = String(date.getMinutes()).padStart(2, '0');
		return `${hours}:${minutes}`;
	}

	// 숫자 포맷팅 (천 단위 콤마)
	function formatNumber(num) {
		return new Intl.NumberFormat('ko-KR').format(num || 0);
	}

	// 금액 포맷팅
	function formatPrice(price) {
		return new Intl.NumberFormat('ko-KR').format(price || 0);
	}

	// 계산된 값들
	let netWeight = $derived((item?.weight_kg || 0) - (item?.deduction_kg || 0));

	// 인쇄용 요소 참조
	let printContainer = $state(null);

	// 인쇄 실행
	function handlePrint() {
		if (!printContainer) return;

		// 1. 인쇄용 요소를 body로 이동 (SvelteKit 중첩 DOM 우회)
		const originalParent = printContainer.parentNode;
		const originalNextSibling = printContainer.nextSibling;
		document.body.appendChild(printContainer);

		// 2. body에 인쇄 모드 클래스 추가
		document.body.classList.add('printing-certificate');

		// 3. A4 가로 @page 규칙 동적 주입
		// (Svelte 스코프 CSS 안의 @page는 신뢰성 있게 적용되지 않으므로
		//  document.head에 직접 주입하여 전역 규칙으로 동작시킴)
		const pageStyle = document.createElement('style');
		pageStyle.id = 'certificate-page-style';
		pageStyle.textContent = `
			@media print {
				@page {
					size: A4 landscape;
					margin: 10mm;
				}
			}
		`;
		document.head.appendChild(pageStyle);

		// 4. 인쇄 실행
		window.print();

		// 5. 정리: 원래 위치로 복원
		const cleanup = () => {
			document.body.classList.remove('printing-certificate');
			pageStyle.remove();
			if (originalNextSibling) {
				originalParent.insertBefore(printContainer, originalNextSibling);
			} else {
				originalParent.appendChild(printContainer);
			}
		};

		// afterprint 이벤트 (대부분의 브라우저 지원)
		window.addEventListener('afterprint', cleanup, { once: true });

		// 폴백: 일정 시간 후 복원 (인쇄 취소 시)
		setTimeout(cleanup, 3000);
	}

	// ESC 키로 모달 닫기
	function handleKeydown(event) {
		if (event.key === 'Escape') {
			onClose?.();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- ========== 화면용 모달 (인쇄 시 숨김) ========== -->
<div
	class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50 screen-only"
	role="dialog"
	aria-modal="true"
	aria-labelledby="certificate-title"
>
	<!-- 모달 컨테이너 -->
	<div class="bg-white rounded-lg shadow-xl max-w-5xl w-full max-h-[90vh] overflow-y-auto">
		<!-- 모달 헤더 -->
		<div class="flex items-center justify-between p-4 border-b">
			<h2 id="certificate-title" class="text-lg font-semibold">
				계량확인서 미리보기 (A4 가로 - 2장)
			</h2>
			<button
				type="button"
				class="p-2 hover:bg-gray-100 rounded-full transition-colors"
				onclick={onClose}
				aria-label="닫기"
			>
				<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
					<path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd" />
				</svg>
			</button>
		</div>

		<!-- 추가 입력 필드 -->
		<div class="p-4 bg-gray-50 border-b">
			<div class="grid grid-cols-3 gap-4">
				<div>
					<label for="vehicleNumber" class="block text-sm font-medium text-gray-700 mb-1">
						차량번호 (선택)
					</label>
					<input
						id="vehicleNumber"
						type="text"
						bind:value={vehicleNumber}
						placeholder="예: 12가 3456"
						class="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:outline-none"
					/>
				</div>
				<div>
					<label for="workerName" class="block text-sm font-medium text-gray-700 mb-1">
						작업자 (선택)
					</label>
					<input
						id="workerName"
						type="text"
						bind:value={workerName}
						placeholder="예: 홍길동"
						class="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 focus:outline-none"
					/>
				</div>
				<div class="flex items-end">
					<label class="flex items-center gap-2 cursor-pointer select-none">
						<input
							type="checkbox"
							bind:checked={showPrice}
							class="w-5 h-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
						/>
						<span class="text-sm font-medium text-gray-700">단가 표기</span>
					</label>
				</div>
			</div>
		</div>

		<!-- 미리보기 (화면용) -->
		<div class="p-4">
			<div class="flex gap-4">
				{#each copyLabels as copyLabel}
					<div class="flex-1 border-2 border-gray-800 p-4">
						<div class="text-center mb-4">
							<h1 class="text-xl font-bold tracking-wider">계 량 확 인 서</h1>
							<p class="text-sm text-gray-600 mt-1">({copyLabel})</p>
						</div>
						<table class="w-full border-collapse text-sm">
							<tbody>
								<tr>
									<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left w-24">순 번</th>
									<td class="border border-gray-600 px-2 py-1.5">{sequenceNumber}</td>
								</tr>
								<tr>
									<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">거래일자</th>
									<td class="border border-gray-600 px-2 py-1.5">{formatDate(item?.incoming_date)}</td>
								</tr>
								<tr>
									<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">거래처명</th>
									<td class="border border-gray-600 px-2 py-1.5">{item?.vendor_name || '-'}</td>
								</tr>
								<tr>
									<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">차량번호</th>
									<td class="border border-gray-600 px-2 py-1.5">{vehicleNumber || '-'}</td>
								</tr>
								<tr>
									<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">품 목</th>
									<td class="border border-gray-600 px-2 py-1.5 font-medium">{item?.item_name}</td>
								</tr>
								<tr>
									<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">입고차량</th>
									<td class="border border-gray-600 px-2 py-1.5">
										{#if item?.vehicle_weight_in}
											<span class="font-medium">{formatNumber(item?.vehicle_weight_in)} kg</span>
										{:else}
											<span class="text-gray-400">-</span>
										{/if}
									</td>
								</tr>
								<tr>
									<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">출고차량</th>
									<td class="border border-gray-600 px-2 py-1.5">
										{#if item?.vehicle_weight_out}
											<span class="font-medium">{formatNumber(item?.vehicle_weight_out)} kg</span>
										{:else}
											<span class="text-gray-400">-</span>
										{/if}
									</td>
								</tr>
								<tr>
									<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">실중량</th>
									<td class="border border-gray-600 px-2 py-1.5 font-bold">{formatNumber(item?.weight_kg)} kg</td>
								</tr>
								<tr>
									<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">감량/인수량</th>
									<td class="border border-gray-600 px-2 py-1.5">
										{formatNumber(item?.deduction_kg || 0)} kg / {formatNumber(netWeight)} kg
									</td>
								</tr>
								{#if showPrice}
									<tr>
										<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">단가/금액</th>
										<td class="border border-gray-600 px-2 py-1.5">
											{formatNumber(item?.unit_price)} 원 / <span class="font-bold">{formatPrice(item?.total_price)} 원</span>
										</td>
									</tr>
								{/if}
								<tr>
									<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">비 고</th>
									<td class="border border-gray-600 px-2 py-1.5 text-xs">{item?.notes || ''}</td>
								</tr>
								<tr>
									<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">작업자</th>
									<td class="border border-gray-600 px-2 py-1.5">{workerName || '-'}</td>
								</tr>
							</tbody>
						</table>
						<div class="mt-4 pt-3 border-t-2 border-gray-800">
							<p class="font-bold">{companyInfo.name}</p>
							<p class="text-xs text-gray-700 mt-1">{companyInfo.address}</p>
							<p class="text-xs text-gray-700">Tel: {companyInfo.tel}</p>
						</div>
						<div class="mt-3 text-right text-xs text-gray-600">
							발행일: {formatDate(new Date().toISOString())}
						</div>
					</div>
				{/each}
			</div>
		</div>

		<!-- 모달 푸터 -->
		<div class="flex justify-end gap-3 p-4 border-t">
			<button
				type="button"
				class="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-md transition-colors"
				onclick={onClose}
			>
				닫기
			</button>
			<button
				type="button"
				class="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white hover:bg-blue-700 rounded-md transition-colors"
				onclick={handlePrint}
			>
				<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
					<path fill-rule="evenodd" d="M5 4v3H4a2 2 0 00-2 2v3a2 2 0 002 2h1v2a2 2 0 002 2h6a2 2 0 002-2v-2h1a2 2 0 002-2V9a2 2 0 00-2-2h-1V4a2 2 0 00-2-2H7a2 2 0 00-2 2zm8 0H7v3h6V4zm0 8H7v4h6v-4z" clip-rule="evenodd" />
				</svg>
				인쇄
			</button>
		</div>
	</div>
</div>

<!-- ========== 인쇄용 컨텐츠 (화면에서 숨김, 인쇄 시만 표시) ========== -->
<div class="print-only" bind:this={printContainer}>
	<div class="print-certificates">
		{#each copyLabels as copyLabel}
			<div class="print-certificate">
				<!-- 제목 -->
				<div class="print-title">
					<h1>계 량 확 인 서</h1>
					<p>({copyLabel})</p>
				</div>

				<!-- 데이터 테이블 -->
				<table class="print-table">
					<tbody>
						<tr>
							<th>순 번</th>
							<td>{sequenceNumber}</td>
						</tr>
						<tr>
							<th>거래일자</th>
							<td>{formatDate(item?.incoming_date)}</td>
						</tr>
						<tr>
							<th>거래처명</th>
							<td>{item?.vendor_name || '-'}</td>
						</tr>
						<tr>
							<th>차량번호</th>
							<td>{vehicleNumber || '-'}</td>
						</tr>
						<tr>
							<th>품 목</th>
							<td class="font-medium">{item?.item_name}</td>
						</tr>
						<tr>
							<th>입고차량</th>
							<td>
								{#if item?.vehicle_weight_in}
									{formatNumber(item?.vehicle_weight_in)} kg
								{:else}
									-
								{/if}
							</td>
						</tr>
						<tr>
							<th>출고차량</th>
							<td>
								{#if item?.vehicle_weight_out}
									{formatNumber(item?.vehicle_weight_out)} kg
								{:else}
									-
								{/if}
							</td>
						</tr>
						<tr>
							<th>실중량</th>
							<td class="font-bold">{formatNumber(item?.weight_kg)} kg</td>
						</tr>
						<tr>
							<th>감량/인수량</th>
							<td>{formatNumber(item?.deduction_kg || 0)} kg / {formatNumber(netWeight)} kg</td>
						</tr>
						{#if showPrice}
							<tr>
								<th>단가/금액</th>
								<td>{formatNumber(item?.unit_price)} 원 / <strong>{formatPrice(item?.total_price)} 원</strong></td>
							</tr>
						{/if}
						<tr>
							<th>비 고</th>
							<td class="notes">{item?.notes || ''}</td>
						</tr>
						<tr>
							<th>작업자</th>
							<td>{workerName || '-'}</td>
						</tr>
					</tbody>
				</table>

				<!-- 회사 정보 -->
				<div class="print-company">
					<p class="company-name">{companyInfo.name}</p>
					<p>{companyInfo.address}</p>
					<p>Tel: {companyInfo.tel}</p>
				</div>

				<!-- 발행일 -->
				<div class="print-date">
					발행일: {formatDate(new Date().toISOString())}
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	/* ========== 화면 전용 스타일 ========== */
	.screen-only {
		display: flex;
	}

	/* 인쇄용 컨텐츠는 화면에서 숨김 */
	.print-only {
		display: none;
	}

	/* ========== 인쇄 스타일 ========== */
	/* 참고: @page { size: A4 landscape } 규칙은 handlePrint()에서 동적으로
	   document.head에 주입함. Svelte 컴포넌트 스코프 안의 @page는 신뢰성 있게
	   적용되지 않기 때문. */
	@media print {
		/* 화면용 모달 숨김 */
		.screen-only {
			display: none !important;
		}

		/* 인쇄용 컨텐츠 표시 */
		.print-only {
			display: block !important;
			position: fixed;
			top: 0;
			left: 0;
			width: 100%;
			height: 100%;
			background: white;
			z-index: 99999;
		}

		/* 2장 가로 배치 */
		.print-certificates {
			display: flex;
			gap: 10mm;
			width: 100%;
			height: 100%;
			box-sizing: border-box;
		}

		/* 각 확인서 */
		.print-certificate {
			flex: 1;
			border: 1px solid #333;
			padding: 8mm;
			box-sizing: border-box;
			font-family: 'Noto Sans KR', sans-serif;
		}

		/* 제목 */
		.print-title {
			text-align: center;
			margin-bottom: 5mm;
		}

		.print-title h1 {
			font-size: 16pt;
			font-weight: bold;
			letter-spacing: 0.3em;
			margin: 0;
		}

		.print-title p {
			font-size: 9pt;
			color: #666;
			margin-top: 2mm;
		}

		/* 테이블 */
		.print-table {
			width: 100%;
			border-collapse: collapse;
			font-size: 9pt;
		}

		.print-table th,
		.print-table td {
			border: 1px solid #555;
			padding: 2mm 3mm;
		}

		.print-table th {
			background: #f0f0f0;
			text-align: left;
			width: 25mm;
			font-weight: 500;
			white-space: nowrap;
		}

		.print-table td {
			text-align: left;
		}

		.print-table .time {
			color: #888;
			font-size: 8pt;
			margin-right: 2mm;
		}

		.print-table .font-medium {
			font-weight: 500;
		}

		.print-table .font-bold {
			font-weight: bold;
		}

		.print-table .notes {
			font-size: 8pt;
		}

		/* 회사 정보 */
		.print-company {
			margin-top: 5mm;
			padding-top: 3mm;
			border-top: 2px solid #333;
			font-size: 9pt;
		}

		.print-company .company-name {
			font-weight: bold;
			font-size: 11pt;
		}

		.print-company p {
			margin: 1mm 0;
		}

		/* 발행일 */
		.print-date {
			margin-top: 3mm;
			text-align: right;
			font-size: 8pt;
			color: #666;
		}

		/* 전역: 다른 모든 요소 숨김 */
		:global(body > *:not(.print-only):not(script):not(style)) {
			display: none !important;
		}

		:global(body) {
			background: white !important;
			margin: 0 !important;
			padding: 0 !important;
		}

		:global(html) {
			background: white !important;
		}
	}
</style>
