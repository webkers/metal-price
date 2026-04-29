<script>
	import { goto } from '$app/navigation';
	import RegionSelector from '$lib/components/elevator/RegionSelector.svelte';
	import ItemsInfoEditor from '$lib/components/elevator/ItemsInfoEditor.svelte';
	import BidResultsEditor from '$lib/components/elevator/BidResultsEditor.svelte';
	import AiAnalysisModal from '$lib/components/elevator/AiAnalysisModal.svelte';
	import AnnouncementContentModal from '$lib/components/elevator/AnnouncementContentModal.svelte';
	import ContractGeneratorModal from '$lib/components/elevator/ContractGeneratorModal.svelte';
	import EstimateGeneratorModal from '$lib/components/elevator/EstimateGeneratorModal.svelte';
	import GeneratedEstimatesList from '$lib/components/elevator/GeneratedEstimatesList.svelte';
	import BidFormGeneratorModal from '$lib/components/elevator/BidFormGeneratorModal.svelte';
	import GeneratedBidFormsList from '$lib/components/elevator/GeneratedBidFormsList.svelte';

	let { data } = $props();

	// 폼 상태 (기존 데이터로 초기화)
	let announcementDate = $state(data.bid.announcement_date || '');
	let bidDeadlineDate = $state(data.bid.bid_deadline_date || data.bid.announcement_date || '');
	let announcementTitle = $state(data.bid.announcement_title || '');
	let complexName = $state(data.bid.complex_name || '');
	let regionSido = $state(data.bid.region_sido || '');
	let regionSigungu = $state(data.bid.region_sigungu || '');
	let regionEupmyeondong = $state(data.bid.region_eupmyeondong || '');
	let saleType = $state(data.bid.sale_type || 'partial');
	let status = $state(data.bid.status || 'ongoing');
	let notes = $state(data.bid.notes || '');

	// 다중 입력 상태
	let itemsInfo = $state(data.bid.items_info || [{ weight_type: 'passenger', weight_value: 0, floors: 0, quantity: 1 }]);
	let bidResults = $state(
		(data.bid.bid_results || []).map((r) => ({
			rank: r.rank,
			company_name: r.company_name,
			bid_amount: r.bid_amount
		}))
	);

	// 공고문 관련 상태
	let announcementContent = $state(data.bid.announcement_content || '');
	let announcementContentHtml = $state(data.bid.announcement_content_html || '');
	let bidFormHtml = $state(data.bid.bid_form_html || '');
	let bidFormExtractJson = $state(data.bid.bid_form_extract_json || null);
	let announcementFile = $state(null);
	let announcementFileInput;
	let announcementFileName = $state('');
	let announcementSourceFileType = $state(data.bid.announcement_source_file_type || '');
	let announcementAiModel = $state(data.bid.announcement_ai_model || '');
	let announcementAiExtractedAt = $state(data.bid.announcement_ai_extracted_at || '');
	let announcementExtractJson = $state(data.bid.announcement_extract_json || null);
	let announcementWarnings = $state([]);
	let showAnnouncementModal = $state(false);
	let showBidFormModal = $state(false);
	let clearAnnouncement = $state(false);
	let announcementAnalysisDirty = $state(false);
	let isAnalyzingAnnouncement = $state(false);
	let isReanalyzingAnnouncement = $state(false);

	// UI 상태
	let isSubmitting = $state(false);
	let isDeleting = $state(false);
	let errors = $state({});
	let toastMessage = $state('');
	let toastType = $state('success');
	let showDeleteModal = $state(false);

	// AI 분석 상태
	let showAiModal = $state(false);
	let aiLoading = $state(false);
	let aiError = $state('');
	let aiData = $state(null);

	// 계약서 생성 모달 상태
	let showContractModal = $state(false);
	let selectedWinningCompany = $state(null);

	// 산출 내역서 생성 상태
	let showEstimateModal = $state(false);
	let generatedEstimatesState = $state(data.generatedEstimates || []);
	let showBidFormGenerateModal = $state(false);
	let generatedBidFormsState = $state(data.generatedBidForms || []);
	let generatedDocumentsTab = $state('estimates');

	// 총대수 자동 계산
	let totalQuantity = $derived(
		itemsInfo.reduce((sum, item) => sum + (parseInt(item.quantity) || 0), 0)
	);

	// 낙찰정보 입력 가능 여부
	let canEditBidResults = $derived(status === 'completed');

	// AI 분석 가능 여부
	let canAnalyze = true;

	// 계약서 생성 가능 여부 (완료 상태이고 낙찰정보가 있을 때)
	let canGenerateContract = $derived(status === 'completed' && bidResults.length > 0);
	let canGenerateBidForm = $derived(Boolean((bidFormHtml || bidFormExtractJson?.detected) && !announcementAnalysisDirty));

	// 계약서 생성 핸들러
	function handleGenerateContract(result) {
		selectedWinningCompany = result;
		showContractModal = true;
	}

	// 낙찰 수거관리 등록 핸들러
	function handleRegisterWinningBid(result) {
		const params = new URLSearchParams();
		params.set('title', announcementTitle);
		params.set('sido', regionSido);
		if (regionSigungu) params.set('sigungu', regionSigungu);
		params.set('amount', result.bid_amount.toString());
		params.set('elevator_bid_id', data.bid.id);
		goto(`/admin/winning-bids/new?${params.toString()}`);
	}

	// AI 분석 실행
	async function runAiAnalysis(forceRefresh = false) {
		if (!canAnalyze) return;

		showAiModal = true;
		aiLoading = true;
		aiError = '';
		// 새로 분석할 때도 이전 데이터는 유지 (로딩 중에도 참고 가능)

		try {
			const response = await fetch('/api/elevator-bids/analyze', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					bid_id: data.bid.id,
					force_refresh: forceRefresh
				})
			});

			const result = await response.json();

			if (result.success) {
				aiData = result.data;
			} else {
				aiError = result.error || 'AI 분석에 실패했습니다.';
			}
		} catch (error) {
			console.error('AI 분석 오류:', error);
			aiError = 'AI 분석 중 오류가 발생했습니다.';
		} finally {
			aiLoading = false;
		}
	}

	// 다시 분석 실행
	function handleReanalyze() {
		runAiAnalysis(true);
	}

	async function handleAnnouncementFileChange(event) {
		const file = event.target.files?.[0];
		if (!file) {
			announcementFile = null;
			announcementFileName = '';
			return;
		}

		announcementFile = file;
		announcementFileName = file.name;
		clearAnnouncement = false;
		await analyzeAnnouncementFile();
	}

	async function analyzeAnnouncementFile({
		successMessage = '공고문 분석이 완료되었습니다. 저장하면 입찰서 양식도 함께 반영됩니다.'
	} = {}) {
		if (!announcementFile) return;

		isAnalyzingAnnouncement = true;
		announcementWarnings = [];

		try {
			const formData = new FormData();
			formData.append('announcement_file', announcementFile);

			const response = await fetch('/api/elevator-bids/extract-announcement', {
				method: 'POST',
				body: formData
			});
			const result = await response.json();

			if (!response.ok || !result.success) {
				throw new Error(result.error || '공고문 분석에 실패했습니다.');
			}

			applyAnnouncementAnalysis(result.data, true);
			toastMessage = successMessage;
			toastType = 'success';
		} catch (error) {
			console.error('공고문 분석 오류:', error);
			announcementWarnings = [error.message || '공고문 분석에 실패했습니다.'];
			toastMessage = error.message || '공고문 분석에 실패했습니다.';
			toastType = 'error';
		} finally {
			isAnalyzingAnnouncement = false;
			setTimeout(() => (toastMessage = ''), 4000);
		}
	}

	function applyAnnouncementAnalysis(analysis, markDirty = false) {
		const fields = analysis.announcement_extract_json?.extracted_fields || {};

		announcementContent = analysis.announcement_content || announcementContent;
		announcementContentHtml = analysis.announcement_content_html || '';
		announcementExtractJson = analysis.announcement_extract_json || null;
		bidFormHtml = analysis.bid_form_html || '';
		bidFormExtractJson = analysis.bid_form_extract_json || null;
		announcementSourceFileType = analysis.source_file_type || announcementSourceFileType;
		announcementAiModel = analysis.model_used || analysis.announcement_ai_model || '';
		announcementAiExtractedAt = analysis.extracted_at || analysis.announcement_ai_extracted_at || '';
		announcementWarnings = analysis.warnings || [];

		if (fields.announcement_date) announcementDate = fields.announcement_date;
		if (fields.bid_deadline_date) bidDeadlineDate = fields.bid_deadline_date;
		if (fields.announcement_title) announcementTitle = fields.announcement_title;
		if (fields.complex_name) complexName = fields.complex_name;
		if (fields.region_sido) regionSido = fields.region_sido;
		if (fields.region_sigungu) regionSigungu = fields.region_sigungu;
		if (fields.region_eupmyeondong) regionEupmyeondong = fields.region_eupmyeondong;
		if (fields.sale_type === 'partial' || fields.sale_type === 'full') saleType = fields.sale_type;
		if (fields.status === 'ongoing' || fields.status === 'completed') status = fields.status;
		if (Array.isArray(fields.items_info) && fields.items_info.length > 0) {
			itemsInfo = fields.items_info.map((item) => ({
				weight_type: item.weight_type === 'kg' ? 'kg' : 'passenger',
				weight_value: Number(item.weight_value) || 0,
				floors: Number(item.floors) || 0,
				quantity: Number(item.quantity) || 1
			}));
		}

		if (markDirty) announcementAnalysisDirty = true;
	}

	async function reanalyzeStoredAnnouncement() {
		announcementWarnings = [];

		if (!announcementFile) {
			announcementFileInput?.click();
			toastMessage = '원본 공고문 파일을 선택하면 신규 등록과 동일한 AI 분석을 실행합니다.';
			toastType = 'info';
			setTimeout(() => (toastMessage = ''), 4000);
			return;
		}

		isReanalyzingAnnouncement = true;
		try {
			await analyzeAnnouncementFile({
				successMessage: '공고문 AI 재분석이 완료되었습니다. 저장하면 DB에 반영됩니다.'
			});
		} finally {
			isReanalyzingAnnouncement = false;
		}
	}

	// 폼 검증
	function validateForm() {
		const newErrors = {};

		if (!announcementDate) {
			newErrors.announcementDate = '공고일을 선택해주세요.';
		}

		if (!bidDeadlineDate) {
			newErrors.bidDeadlineDate = '입찰 마감일을 선택해주세요.';
		}

		if (!announcementTitle.trim()) {
			newErrors.announcementTitle = '공고명을 입력해주세요.';
		}

		if (complexName.trim().length > 200) {
			newErrors.complexName = '단지명은 200자 이하여야 합니다.';
		}

		if (!regionSido) {
			newErrors.regionSido = '시/도를 선택해주세요.';
		}

		if (!regionSigungu) {
			newErrors.regionSigungu = '시/군/구를 선택해주세요.';
		}

		if (itemsInfo.length === 0) {
			newErrors.itemsInfo = '물건정보를 최소 1개 이상 입력해주세요.';
		} else {
			const hasInvalidItem = itemsInfo.some((item) => !item.quantity || item.quantity < 1);
			if (hasInvalidItem) {
				newErrors.itemsInfo = '모든 물건정보의 대수는 1 이상이어야 합니다.';
			}
		}

		if (status === 'completed' && bidResults.length === 0) {
			newErrors.bidResults = '완료 상태에서는 낙찰정보를 최소 1개 이상 입력해주세요.';
		}

		if (status === 'completed' && bidResults.length > 0) {
			const hasInvalidResult = bidResults.some((result) => !result.company_name.trim());
			if (hasInvalidResult) {
				newErrors.bidResults = '모든 낙찰정보의 업체명을 입력해주세요.';
			}
		}

		errors = newErrors;
		return Object.keys(newErrors).length === 0;
	}

	// 폼 제출
	async function handleSubmit() {
		if (!validateForm()) {
			toastMessage = '입력 내용을 확인해주세요.';
			toastType = 'error';
			setTimeout(() => (toastMessage = ''), 3000);
			return;
		}

		isSubmitting = true;

		try {
			const formData = new FormData();
			formData.append('announcement_date', announcementDate);
			formData.append('bid_deadline_date', bidDeadlineDate);
			formData.append('announcement_title', announcementTitle);
			formData.append('complex_name', complexName.trim());
			formData.append('region_sido', regionSido);
			formData.append('region_sigungu', regionSigungu);
			if (regionEupmyeondong) {
				formData.append('region_eupmyeondong', regionEupmyeondong);
			}
			formData.append('sale_type', saleType);
			formData.append('status', status);
			formData.append('items_info', JSON.stringify(itemsInfo));
			if (status === 'completed' && bidResults.length > 0) {
				formData.append('bid_results', JSON.stringify(bidResults));
			}
			if (notes.trim()) {
				formData.append('notes', notes);
			}
			if (clearAnnouncement) {
				formData.append('clear_announcement', 'true');
			} else if (announcementAnalysisDirty && announcementContent) {
				formData.append('announcement_content', announcementContent);
				formData.append('announcement_source_file_name', announcementFileName || data.bid.announcement_source_file_name || '');
				formData.append('announcement_source_file_type', announcementSourceFileType);
				formData.append('announcement_ai_model', announcementAiModel);
				formData.append('announcement_ai_extracted_at', announcementAiExtractedAt);
				if (announcementExtractJson) {
					formData.append('announcement_extract_json', JSON.stringify(announcementExtractJson));
				}
				if (bidFormExtractJson) {
					formData.append('bid_form_extract_json', JSON.stringify(bidFormExtractJson));
				}
			} else if (announcementFile) {
				formData.append('announcement_file', announcementFile);
			} else if (bidFormExtractJson) {
				formData.append('bid_form_extract_json', JSON.stringify(bidFormExtractJson));
			}

			const response = await fetch('?/update', {
				method: 'POST',
				body: formData
			});

			const result = await response.json();

			if (result.type === 'success' || result.data?.success) {
				toastMessage = '수정되었습니다.';
				toastType = 'success';
				setTimeout(() => {
					goto('/admin/elevator-bids');
				}, 1000);
			} else {
				toastMessage = result.data?.error || '수정에 실패했습니다.';
				toastType = 'error';
				if (result.data?.fieldErrors) {
					errors = { ...errors, ...result.data.fieldErrors };
				}
			}
		} catch (error) {
			console.error('수정 오류:', error);
			toastMessage = '수정 중 오류가 발생했습니다.';
			toastType = 'error';
		} finally {
			isSubmitting = false;
			setTimeout(() => (toastMessage = ''), 3000);
		}
	}

	// 삭제 실행
	async function executeDelete() {
		isDeleting = true;

		try {
			const response = await fetch('?/delete', {
				method: 'POST'
			});

			// redirect가 발생하면 자동으로 이동됨
			if (!response.redirected) {
				const result = await response.json();
				if (result.data?.error) {
					toastMessage = result.data.error;
					toastType = 'error';
					setTimeout(() => (toastMessage = ''), 3000);
				}
			}
		} catch (error) {
			console.error('삭제 오류:', error);
			toastMessage = '삭제 중 오류가 발생했습니다.';
			toastType = 'error';
			setTimeout(() => (toastMessage = ''), 3000);
		} finally {
			isDeleting = false;
			showDeleteModal = false;
		}
	}

	// 날짜 포맷팅
	function formatDate(dateStr) {
		if (!dateStr) return '-';
		return new Date(dateStr).toLocaleDateString('ko-KR');
	}
</script>

<svelte:head>
	<title>{data.meta.title}</title>
</svelte:head>

<div class="container mx-auto px-4 py-6 max-w-4xl">
	<!-- 헤더 -->
	<div class="flex items-center justify-between gap-4 mb-6">
		<div class="flex items-center gap-4">
			<a href="/admin/elevator-bids" class="btn btn-ghost btn-sm" aria-label="입찰 목록으로 돌아가기">
				<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
					<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
				</svg>
			</a>
			<div>
				<h1 class="text-2xl font-bold">입찰 수정</h1>
				<p class="text-gray-500 text-sm mt-1">
					등록일: {formatDate(data.bid.created_at)}
					{#if data.bid.updated_at !== data.bid.created_at}
						| 수정일: {formatDate(data.bid.updated_at)}
					{/if}
				</p>
			</div>
		</div>
		<div class="flex gap-2">
			{#if canAnalyze}
				<button
					type="button"
					class="btn btn-outline btn-primary btn-sm"
					onclick={() => runAiAnalysis(false)}
				>
					<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
					</svg>
					AI 분석
				</button>
			{/if}
			<button
				class="btn btn-outline btn-error btn-sm"
				onclick={() => (showDeleteModal = true)}
			>
				삭제
			</button>
		</div>
	</div>

	<form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
		<!-- 기본 정보 -->
		<div class="bg-base-100 rounded-lg shadow p-6 mb-6">
			<h2 class="text-lg font-semibold mb-4">기본 정보</h2>

			<div class="grid grid-cols-1 md:grid-cols-3 gap-4">
				<!-- 공고일 -->
				<div class="form-control">
					<label class="label" for="announcement_date">
						<span class="label-text">공고일 *</span>
					</label>
					<input
						id="announcement_date"
						type="date"
						class="input input-bordered"
						class:input-error={errors.announcementDate}
						bind:value={announcementDate}
						required
					/>
					{#if errors.announcementDate}
						<div class="label">
							<span class="label-text-alt text-error">{errors.announcementDate}</span>
						</div>
					{/if}
				</div>

				<!-- 입찰 마감일 -->
				<div class="form-control">
					<label class="label" for="bid_deadline_date">
						<span class="label-text">입찰 마감일 *</span>
					</label>
					<input
						id="bid_deadline_date"
						type="date"
						class="input input-bordered"
						class:input-error={errors.bidDeadlineDate || errors.bid_deadline_date}
						bind:value={bidDeadlineDate}
						required
					/>
					{#if errors.bidDeadlineDate || errors.bid_deadline_date}
						<div class="label">
							<span class="label-text-alt text-error">{errors.bidDeadlineDate || errors.bid_deadline_date}</span>
						</div>
					{/if}
				</div>

				<!-- 구분 -->
				<div class="form-control">
					<label class="label" for="sale_type">
						<span class="label-text">구분 *</span>
					</label>
					<select
						id="sale_type"
						class="select select-bordered"
						bind:value={saleType}
						required
					>
						<option value="partial">부분매각</option>
						<option value="full">전체매각</option>
					</select>
				</div>
			</div>

			<div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
				<!-- 단지명 -->
				<div class="form-control">
					<label class="label" for="complex_name">
						<span class="label-text">단지명</span>
					</label>
					<input
						id="complex_name"
						type="text"
						class="input input-bordered"
						class:input-error={errors.complexName || errors.complex_name}
						bind:value={complexName}
						placeholder="단지명 또는 건물명을 입력하세요"
						maxlength="200"
					/>
					{#if errors.complexName || errors.complex_name}
						<div class="label">
							<span class="label-text-alt text-error">{errors.complexName || errors.complex_name}</span>
						</div>
					{/if}
				</div>

				<!-- 공고명 -->
				<div class="form-control">
					<label class="label" for="announcement_title">
						<span class="label-text">공고명 *</span>
					</label>
					<input
						id="announcement_title"
						type="text"
						class="input input-bordered"
						class:input-error={errors.announcementTitle}
						bind:value={announcementTitle}
						placeholder="공고명을 입력하세요"
						maxlength="500"
						required
					/>
					{#if errors.announcementTitle}
						<div class="label">
							<span class="label-text-alt text-error">{errors.announcementTitle}</span>
						</div>
					{/if}
				</div>
			</div>
		</div>

		<!-- 지역 정보 -->
		<div class="bg-base-100 rounded-lg shadow p-6 mb-6">
			<h2 class="text-lg font-semibold mb-4">지역 정보</h2>
			<RegionSelector
				bind:sido={regionSido}
				bind:sigungu={regionSigungu}
				bind:eupmyeondong={regionEupmyeondong}
			/>
			{#if errors.regionSido || errors.regionSigungu}
				<div class="text-error text-sm mt-2">
					{errors.regionSido || errors.regionSigungu}
				</div>
			{/if}
		</div>

		<!-- 물건정보 -->
		<div class="bg-base-100 rounded-lg shadow p-6 mb-6">
			<ItemsInfoEditor bind:items={itemsInfo} />
			{#if errors.itemsInfo}
				<div class="text-error text-sm mt-2">{errors.itemsInfo}</div>
			{/if}
		</div>

		<!-- 상태 및 낙찰정보 -->
		<div class="bg-base-100 rounded-lg shadow p-6 mb-6">
			<div class="flex items-center justify-between mb-4">
				<h2 class="text-lg font-semibold">상태 및 낙찰정보</h2>
				<div class="form-control">
					<label class="label cursor-pointer gap-2">
						<span class="label-text">상태:</span>
						<select
							class="select select-bordered select-sm"
							bind:value={status}
						>
							<option value="ongoing">진행중</option>
							<option value="completed">완료</option>
						</select>
					</label>
				</div>
			</div>

			<BidResultsEditor
				bind:results={bidResults}
				disabled={!canEditBidResults}
				canGenerateContract={canGenerateContract}
				onGenerateContract={handleGenerateContract}
				onRegisterWinningBid={canEditBidResults ? handleRegisterWinningBid : undefined}
				{totalQuantity}
			/>
			{#if errors.bidResults}
				<div class="text-error text-sm mt-2">{errors.bidResults}</div>
			{/if}
		</div>

		<!-- 공고문 -->
		<div class="bg-base-100 rounded-lg shadow p-6 mb-6">
			<h2 class="text-lg font-semibold mb-4">공고문</h2>

			{#if announcementContent && !clearAnnouncement}
				<!-- 기존 공고문 내용이 있는 경우 -->
				<div class="mb-4">
					<div class="bg-base-200 rounded-lg p-4">
							<div class="flex flex-col gap-2 mb-2 md:flex-row md:items-center md:justify-between">
								<span class="text-sm text-gray-500">저장된 공고문 내용</span>
								<div class="flex flex-wrap gap-2">
									<button
										type="button"
										class="btn btn-sm btn-outline btn-primary"
										onclick={() => (showAnnouncementModal = true)}
									>
										전체 보기
									</button>
									{#if bidFormHtml}
										<button
											type="button"
											class="btn btn-sm btn-outline btn-secondary"
											onclick={() => (showBidFormModal = true)}
										>
											입찰서 양식 보기
										</button>
									{/if}
									<button
										type="button"
										class="btn btn-sm btn-outline"
										onclick={reanalyzeStoredAnnouncement}
										disabled={isReanalyzingAnnouncement || isAnalyzingAnnouncement}
									>
										{#if isReanalyzingAnnouncement || isAnalyzingAnnouncement}
											<span class="loading loading-spinner loading-xs"></span>
										{/if}
										공고문 AI 재분석
									</button>
									<button
										type="button"
										class="btn btn-sm btn-outline btn-error"
										onclick={() => (clearAnnouncement = true)}
									>
									삭제
								</button>
							</div>
						</div>
						<pre class="whitespace-pre-wrap break-words text-sm leading-relaxed max-h-32 overflow-hidden text-gray-700">{announcementContent.slice(0, 500)}{announcementContent.length > 500 ? '...' : ''}</pre>
							{#if announcementContent.length > 500}
								<p class="text-xs text-gray-400 mt-2">
									총 {announcementContent.length.toLocaleString()}자 (미리보기 500자)
								</p>
							{/if}
							{#if announcementWarnings.length > 0}
								<div class="mt-3 alert alert-warning py-2 text-xs">
									<div>
										{#each announcementWarnings as warning (warning)}
											<p>{warning}</p>
										{/each}
									</div>
								</div>
							{/if}
						</div>
					</div>

				<div class="divider text-sm text-gray-400">새 파일로 대체</div>
			{/if}

			{#if clearAnnouncement}
				<!-- 삭제 예정 상태 -->
				<div class="alert alert-warning mb-4">
					<svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-5 w-5" fill="none" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
					</svg>
					<span>공고문 내용이 저장 시 삭제됩니다.</span>
					<button
						type="button"
						class="btn btn-sm btn-ghost"
						onclick={() => (clearAnnouncement = false)}
					>
						취소
					</button>
				</div>
			{/if}

			<p class="text-sm text-gray-500 mb-3">
				PDF, HWP, DOCX 파일을 업로드하면 AI가 공고문과 입찰서 양식을 함께 분석합니다.
			</p>
			<div class="form-control">
				<input
					type="file"
					class="file-input file-input-bordered w-full"
					accept=".pdf,.hwp,.docx"
					bind:this={announcementFileInput}
					disabled={isAnalyzingAnnouncement || isReanalyzingAnnouncement || isSubmitting}
					onchange={handleAnnouncementFileChange}
				/>
				{#if isAnalyzingAnnouncement}
					<div class="mt-3 flex items-center gap-3 rounded-lg bg-base-200 p-3 text-sm">
						<span class="loading loading-spinner loading-sm text-primary"></span>
						<span>공고문을 분석하고 있습니다. 완료되면 저장 전 항목을 확인할 수 있습니다.</span>
					</div>
				{/if}
				{#if announcementFileName}
					<div class="label">
						<span class="label-text-alt text-info">
							선택된 파일: {announcementFileName}
							{#if announcementAnalysisDirty} · 저장 대기 중{/if}
						</span>
					</div>
				{/if}
				{#if announcementAnalysisDirty && bidFormHtml}
					<div class="mt-2">
						<button
							type="button"
							class="btn btn-sm btn-outline btn-secondary"
							onclick={() => (showBidFormModal = true)}
						>
							분석된 입찰서 양식 보기
						</button>
					</div>
				{/if}
			</div>
		</div>

		<!-- 메모 -->
		<div class="bg-base-100 rounded-lg shadow p-6 mb-6">
			<h2 class="text-lg font-semibold mb-4">메모</h2>
			<textarea
				class="textarea textarea-bordered w-full"
				placeholder="메모를 입력하세요 (선택사항)"
				rows="3"
				bind:value={notes}
			></textarea>
		</div>

		<!-- 버튼 -->
		<div class="flex justify-end gap-2 flex-wrap">
			<button
				type="button"
				class="btn btn-secondary"
				onclick={() => (showBidFormGenerateModal = true)}
				disabled={!canGenerateBidForm}
				title={canGenerateBidForm ? '저장된 입찰서 양식을 입찰정보로 자동 생성' : announcementAnalysisDirty ? '분석된 입찰서 양식을 먼저 저장하세요' : '공고문 AI 분석으로 입찰서 양식을 먼저 저장하세요'}
			>
				📝 입찰서 생성
			</button>
			<button
				type="button"
				class="btn btn-success"
				onclick={() => (showEstimateModal = true)}
				disabled={data.estimateTemplates.length === 0}
				title={data.estimateTemplates.length === 0 ? '먼저 산출 내역서 템플릿을 등록하세요' : '입찰 정보로 산출 내역서 자동 생성'}
			>
				📊 산출 내역서 생성
			</button>
			<a href="/admin/elevator-bids" class="btn btn-ghost">취소</a>
			<button type="submit" class="btn btn-primary" disabled={isSubmitting}>
				{#if isSubmitting}
					<span class="loading loading-spinner loading-sm"></span>
				{/if}
				수정하기
			</button>
		</div>
	</form>

	<!-- 생성 문서 목록 -->
	<div class="mt-6">
		<div class="tabs tabs-bordered">
			<button
				type="button"
				class="tab {generatedDocumentsTab === 'estimates' ? 'tab-active' : ''}"
				onclick={() => (generatedDocumentsTab = 'estimates')}
			>
				산출 내역서 ({generatedEstimatesState.length})
			</button>
			<button
				type="button"
				class="tab {generatedDocumentsTab === 'bidForms' ? 'tab-active' : ''}"
				onclick={() => (generatedDocumentsTab = 'bidForms')}
			>
				입찰서 ({generatedBidFormsState.length})
			</button>
		</div>

		{#if generatedDocumentsTab === 'estimates'}
			<GeneratedEstimatesList bind:items={generatedEstimatesState} />
		{:else}
			<GeneratedBidFormsList bind:items={generatedBidFormsState} />
		{/if}
	</div>
</div>

<!-- 삭제 확인 모달 -->
{#if showDeleteModal}
	<div class="modal modal-open">
		<div class="modal-box">
			<h3 class="font-bold text-lg">삭제 확인</h3>
			<p class="py-4">이 입찰 기록을 삭제하시겠습니까?<br />삭제된 데이터는 복구할 수 없습니다.</p>
			<div class="modal-action">
				<button class="btn btn-ghost" onclick={() => (showDeleteModal = false)} disabled={isDeleting}>
					취소
				</button>
				<button class="btn btn-error" onclick={executeDelete} disabled={isDeleting}>
					{#if isDeleting}
						<span class="loading loading-spinner loading-sm"></span>
					{/if}
					삭제
				</button>
			</div>
		</div>
		<button type="button" class="modal-backdrop" onclick={() => (showDeleteModal = false)} aria-label="삭제 확인 닫기"></button>
	</div>
{/if}

<!-- 토스트 메시지 -->
{#if toastMessage}
	<div class="toast toast-end">
		<div class="alert {toastType === 'success' ? 'alert-success' : toastType === 'info' ? 'alert-info' : 'alert-error'}">
			<span>{toastMessage}</span>
		</div>
	</div>
{/if}

<!-- AI 분석 모달 -->
<AiAnalysisModal
	bind:show={showAiModal}
	loading={aiLoading}
	error={aiError}
	data={aiData}
	onReanalyze={handleReanalyze}
/>

<!-- 공고문 내용 모달 -->
<AnnouncementContentModal
	bind:show={showAnnouncementModal}
	content={announcementContent}
	contentHtml={announcementContentHtml}
	title="공고문 내용 - {data.bid.announcement_title}"
/>

<!-- 입찰서 양식 모달 -->
<AnnouncementContentModal
	bind:show={showBidFormModal}
	content=""
	contentHtml={bidFormHtml}
	title="입찰서 양식 - {data.bid.announcement_title}"
/>

<!-- 계약서 생성 모달 -->
<ContractGeneratorModal
	bind:show={showContractModal}
	bidId={data.bid.id}
	winningCompany={selectedWinningCompany}
	onClose={() => {
		showContractModal = false;
		selectedWinningCompany = null;
	}}
/>

<!-- 산출 내역서 생성 모달 -->
{#if showEstimateModal}
	<EstimateGeneratorModal
		bidId={data.bid.id}
		templates={data.estimateTemplates}
		onClose={() => (showEstimateModal = false)}
		onGenerated={(item) => {
			generatedEstimatesState = [item, ...generatedEstimatesState];
		}}
	/>
{/if}

<!-- 입찰서 생성 모달 -->
{#if showBidFormGenerateModal}
	<BidFormGeneratorModal
		bidId={data.bid.id}
		bidResults={bidResults}
		onClose={() => (showBidFormGenerateModal = false)}
		onGenerated={(item) => {
			generatedBidFormsState = [item, ...generatedBidFormsState];
			generatedDocumentsTab = 'bidForms';
		}}
	/>
{/if}
