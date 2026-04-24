<script>
	/**
	 * 일괄 견적서 (Batch Estimate) 모달 컴포넌트
	 * - 선택된 입출고 건들에 대한 견적서 생성 및 인쇄
	 * - A4 세로(Portrait) 용지 최적화 레이아웃
	 */

	// Props
	let { items, onClose } = $props();

	// 회사 정보 (Phase 1: 하드코딩)
	const companyInfo = {
		name: '(주)나경산업',
		address: '경기도 파주시 광탄면 바랑길 132-12, 2층',
		tel: '010-9111-5521',
		fax: ''
	};

	// 거래처명: 모두 같으면 표시, 다르면 빈칸
	let vendorName = $derived.by(() => {
		const names = new Set(items.map(i => i.vendor_name).filter(Boolean));
		return names.size === 1 ? [...names][0] : '';
	});

	// 합계 계산
	let totalWeight = $derived(items.reduce((s, i) => s + (Number(i.weight_kg) || 0), 0));
	let totalDeduction = $derived(items.reduce((s, i) => s + (Number(i.deduction_kg) || 0), 0));
	let totalNetWeight = $derived(totalWeight - totalDeduction);
	let totalAmount = $derived(items.reduce((s, i) => s + (Number(i.total_price) || 0), 0));

	// 오늘 날짜
	let todayFormatted = $derived(
		new Intl.DateTimeFormat('ko-KR', {
			year: 'numeric',
			month: 'long',
			day: 'numeric'
		}).format(new Date())
	);

	// 숫자 포맷팅 (천 단위 콤마)
	function formatNumber(num) {
		return new Intl.NumberFormat('ko-KR').format(num || 0);
	}

	// 소수점 2자리 중량
	function formatWeight(weight) {
		return new Intl.NumberFormat('ko-KR', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		}).format(weight || 0);
	}

	// 인쇄용 요소 참조
	let printContainer = $state(null);

	// 인쇄 실행
	function handlePrint() {
		if (!printContainer) return;

		const originalParent = printContainer.parentNode;
		const originalNextSibling = printContainer.nextSibling;
		document.body.appendChild(printContainer);
		document.body.classList.add('printing-estimate');

		window.print();

		const cleanup = () => {
			document.body.classList.remove('printing-estimate');
			if (originalNextSibling) {
				originalParent.insertBefore(printContainer, originalNextSibling);
			} else {
				originalParent.appendChild(printContainer);
			}
		};

		window.addEventListener('afterprint', cleanup, { once: true });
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
	aria-labelledby="estimate-title"
>
	<div class="bg-white rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
		<!-- 모달 헤더 -->
		<div class="flex items-center justify-between p-4 border-b">
			<h2 id="estimate-title" class="text-lg font-semibold">
				견적서 미리보기 ({items.length}건)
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

		<!-- 미리보기 -->
		<div class="p-6">
			<div class="border-2 border-gray-800 p-8 max-w-[600px] mx-auto">
				<!-- 회사명 -->
				<div class="text-center mb-2">
					<p class="text-lg font-bold">{companyInfo.name}</p>
				</div>
				<!-- 제목 -->
				<div class="text-center mb-6">
					<h1 class="text-2xl font-bold tracking-[0.3em]">견 적 서</h1>
				</div>

				<!-- 일자 / 거래처 -->
				<div class="mb-4 text-sm">
					<div class="flex gap-4 mb-1">
						<span class="font-medium w-16">일 자:</span>
						<span>{todayFormatted}</span>
					</div>
					<div class="flex gap-4">
						<span class="font-medium w-16">거래처:</span>
						<span>{vendorName || ''}</span>
					</div>
				</div>

				<!-- 품목 테이블 -->
				<table class="w-full border-collapse text-sm mb-4">
					<thead>
						<tr>
							<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-center w-10">No</th>
							<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-left">상품명</th>
							<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-right">중량(kg)</th>
							<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-right">감량(kg)</th>
							<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-right">실중량(kg)</th>
							<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-right">단가</th>
							<th class="border border-gray-600 bg-gray-100 px-2 py-1.5 text-right">금액</th>
						</tr>
					</thead>
					<tbody>
						{#each items as item, idx}
							<tr>
								<td class="border border-gray-600 px-2 py-1.5 text-center">{idx + 1}</td>
								<td class="border border-gray-600 px-2 py-1.5">{item.item_name || '(미입력)'}</td>
								<td class="border border-gray-600 px-2 py-1.5 text-right">{formatWeight(item.weight_kg)}</td>
								<td class="border border-gray-600 px-2 py-1.5 text-right">{formatWeight(item.deduction_kg)}</td>
								<td class="border border-gray-600 px-2 py-1.5 text-right font-medium">{formatWeight((item.weight_kg || 0) - (item.deduction_kg || 0))}</td>
								<td class="border border-gray-600 px-2 py-1.5 text-right">{formatNumber(item.unit_price)}</td>
								<td class="border border-gray-600 px-2 py-1.5 text-right">{formatNumber(item.total_price)}</td>
							</tr>
						{/each}
					</tbody>
					<tfoot>
						<tr class="font-bold bg-gray-50">
							<td class="border border-gray-600 px-2 py-2 text-center" colspan="2">합 계</td>
							<td class="border border-gray-600 px-2 py-2 text-right">{formatWeight(totalWeight)}</td>
							<td class="border border-gray-600 px-2 py-2 text-right">{formatWeight(totalDeduction)}</td>
							<td class="border border-gray-600 px-2 py-2 text-right">{formatWeight(totalNetWeight)}</td>
							<td class="border border-gray-600 px-2 py-2 text-right"></td>
							<td class="border border-gray-600 px-2 py-2 text-right">{formatNumber(totalAmount)}</td>
						</tr>
					</tfoot>
				</table>

				<!-- 회사 정보 -->
				<div class="mt-6 pt-3 border-t-2 border-gray-800">
					<p class="font-bold">{companyInfo.name}</p>
					<p class="text-xs text-gray-700 mt-1">{companyInfo.address}</p>
					<p class="text-xs text-gray-700">Tel: {companyInfo.tel}</p>
				</div>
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
	<div class="estimate-doc">
		<!-- 회사명 -->
		<div class="estimate-company-header">
			<p>{companyInfo.name}</p>
		</div>

		<!-- 제목 -->
		<div class="estimate-title">
			<h1>견 적 서</h1>
		</div>

		<!-- 일자/거래처 -->
		<div class="estimate-info">
			<div class="estimate-info-row">
				<span class="estimate-info-label">일 자:</span>
				<span>{todayFormatted}</span>
			</div>
			<div class="estimate-info-row">
				<span class="estimate-info-label">거래처:</span>
				<span>{vendorName || ''}</span>
			</div>
		</div>

		<!-- 품목 테이블 -->
		<table class="estimate-table">
			<thead>
				<tr>
					<th class="col-no">No</th>
					<th class="col-name">상품명</th>
					<th class="col-num">중량(kg)</th>
					<th class="col-num">감량(kg)</th>
					<th class="col-num">실중량(kg)</th>
					<th class="col-num">단가</th>
					<th class="col-num">금액</th>
				</tr>
			</thead>
			<tbody>
				{#each items as item, idx}
					<tr>
						<td class="text-center">{idx + 1}</td>
						<td>{item.item_name || '(미입력)'}</td>
						<td class="text-right">{formatWeight(item.weight_kg)}</td>
						<td class="text-right">{formatWeight(item.deduction_kg)}</td>
						<td class="text-right font-medium">{formatWeight((item.weight_kg || 0) - (item.deduction_kg || 0))}</td>
						<td class="text-right">{formatNumber(item.unit_price)}</td>
						<td class="text-right">{formatNumber(item.total_price)}</td>
					</tr>
				{/each}
			</tbody>
			<tfoot>
				<tr>
					<td class="text-center" colspan="2"><strong>합 계</strong></td>
					<td class="text-right"><strong>{formatWeight(totalWeight)}</strong></td>
					<td class="text-right"><strong>{formatWeight(totalDeduction)}</strong></td>
					<td class="text-right"><strong>{formatWeight(totalNetWeight)}</strong></td>
					<td class="text-right"></td>
					<td class="text-right"><strong>{formatNumber(totalAmount)}</strong></td>
				</tr>
			</tfoot>
		</table>

		<!-- 하단 회사 정보 -->
		<div class="estimate-footer">
			<p class="company-name">{companyInfo.name}</p>
			<p>{companyInfo.address}</p>
			<p>Tel: {companyInfo.tel}</p>
		</div>
	</div>
</div>

<style>
	/* ========== 화면 전용 스타일 ========== */
	.screen-only {
		display: flex;
	}

	.print-only {
		display: none;
	}

	/* ========== 인쇄 스타일 ========== */
	@media print {
		@page {
			size: A4 portrait;
			margin: 15mm;
		}

		.screen-only {
			display: none !important;
		}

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

		.estimate-doc {
			font-family: 'Noto Sans KR', 'Malgun Gothic', sans-serif;
			padding: 5mm;
		}

		.estimate-company-header {
			text-align: center;
			margin-bottom: 3mm;
		}

		.estimate-company-header p {
			font-size: 14pt;
			font-weight: bold;
			margin: 0;
		}

		.estimate-title {
			text-align: center;
			margin-bottom: 8mm;
		}

		.estimate-title h1 {
			font-size: 20pt;
			font-weight: bold;
			letter-spacing: 0.3em;
			margin: 0;
		}

		.estimate-info {
			margin-bottom: 5mm;
			font-size: 10pt;
		}

		.estimate-info-row {
			display: flex;
			gap: 3mm;
			margin-bottom: 1mm;
		}

		.estimate-info-label {
			font-weight: 500;
			width: 15mm;
		}

		.estimate-table {
			width: 100%;
			border-collapse: collapse;
			font-size: 9pt;
		}

		.estimate-table th,
		.estimate-table td {
			border: 1px solid #555;
			padding: 2mm 3mm;
		}

		.estimate-table th {
			background: #f0f0f0;
			font-weight: 500;
		}

		.estimate-table .col-no {
			width: 10mm;
			text-align: center;
		}

		.estimate-table .col-name {
			text-align: left;
		}

		.estimate-table .col-num {
			text-align: right;
			white-space: nowrap;
		}

		.estimate-table .text-center {
			text-align: center;
		}

		.estimate-table .text-right {
			text-align: right;
		}

		.estimate-table .font-medium {
			font-weight: 500;
		}

		.estimate-table tfoot td {
			background: #f5f5f5;
		}

		.estimate-footer {
			margin-top: 8mm;
			padding-top: 3mm;
			border-top: 2px solid #333;
			font-size: 9pt;
		}

		.estimate-footer .company-name {
			font-weight: bold;
			font-size: 11pt;
		}

		.estimate-footer p {
			margin: 1mm 0;
		}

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
