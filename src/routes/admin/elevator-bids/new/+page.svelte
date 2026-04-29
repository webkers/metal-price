<script>
	import { goto } from '$app/navigation';
	import RegionSelector from '$lib/components/elevator/RegionSelector.svelte';
	import ItemsInfoEditor from '$lib/components/elevator/ItemsInfoEditor.svelte';
	import BidResultsEditor from '$lib/components/elevator/BidResultsEditor.svelte';
	import AnnouncementContentModal from '$lib/components/elevator/AnnouncementContentModal.svelte';

	let { data } = $props();

	// 폼 상태
	let announcementDate = $state('');
	let bidDeadlineDate = $state('');
	let announcementTitle = $state('');
	let complexName = $state('');
	let regionSido = $state('');
	let regionSigungu = $state('');
	let regionEupmyeondong = $state('');
	let saleType = $state('partial');
	let status = $state('ongoing');
	let notes = $state('');

	// 공고문 파일 상태
	let announcementFile = $state(null);
	let announcementFileName = $state('');
	let announcementContent = $state('');
	let announcementContentHtml = $state('');
	let announcementExtractJson = $state(null);
	let bidFormHtml = $state('');
	let bidFormExtractJson = $state(null);
	let announcementSourceFileType = $state('');
	let announcementAiModel = $state('');
	let announcementAiExtractedAt = $state('');
	let announcementWarnings = $state([]);
	let showAnnouncementPreview = $state(false);
	let showBidFormPreview = $state(false);
	let isAnalyzingAnnouncement = $state(false);

	// 다중 입력 상태
	let itemsInfo = $state([{ weight_type: 'passenger', weight_value: 0, floors: 0, quantity: 1 }]);
	let bidResults = $state([]);

	// UI 상태
	let isSubmitting = $state(false);
	let errors = $state({});
	let toastMessage = $state('');
	let toastType = $state('success');

	// 총대수 자동 계산
	let totalQuantity = $derived(
		itemsInfo.reduce((sum, item) => sum + (parseInt(item.quantity) || 0), 0)
	);

	// 낙찰정보 입력 가능 여부
	let canEditBidResults = $derived(status === 'completed');

	// 상태 변경 시 낙찰정보 초기화 옵션
	$effect(() => {
		if (status === 'ongoing') {
			// 진행중으로 변경 시 낙찰정보 유지 (사용자가 삭제하도록)
		}
	});

	async function handleAnnouncementFileChange(event) {
		const file = event.target.files?.[0];
		if (!file) {
			clearAnnouncementAnalysis();
			return;
		}

		announcementFile = file;
		announcementFileName = file.name;
		await analyzeAnnouncementFile();
	}

	function clearAnnouncementAnalysis() {
		announcementFile = null;
		announcementFileName = '';
		announcementContent = '';
		announcementContentHtml = '';
		announcementExtractJson = null;
		bidFormHtml = '';
		bidFormExtractJson = null;
		announcementSourceFileType = '';
		announcementAiModel = '';
		announcementAiExtractedAt = '';
		announcementWarnings = [];
	}

	async function analyzeAnnouncementFile() {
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

			applyAnnouncementAnalysis(result.data);
			toastMessage = '공고문 분석이 완료되었습니다. 자동 입력된 값을 확인해주세요.';
			toastType = 'success';
		} catch (error) {
			console.error('공고문 분석 오류:', error);
			announcementContent = '';
			announcementContentHtml = '';
			announcementExtractJson = null;
			bidFormHtml = '';
			bidFormExtractJson = null;
			announcementWarnings = [error.message || '공고문 분석에 실패했습니다.'];
			toastMessage = error.message || '공고문 분석에 실패했습니다.';
			toastType = 'error';
		} finally {
			isAnalyzingAnnouncement = false;
			setTimeout(() => (toastMessage = ''), 4000);
		}
	}

	function applyAnnouncementAnalysis(analysis) {
		const fields = analysis.announcement_extract_json?.extracted_fields || {};

		announcementContent = analysis.announcement_content || '';
		announcementContentHtml = analysis.announcement_content_html || '';
		announcementExtractJson = analysis.announcement_extract_json || null;
		bidFormHtml = analysis.bid_form_html || '';
		bidFormExtractJson = analysis.bid_form_extract_json || null;
		announcementSourceFileType = analysis.source_file_type || '';
		announcementAiModel = analysis.model_used || '';
		announcementAiExtractedAt = analysis.extracted_at || '';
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
			// 각 물건정보 검증
			const hasInvalidItem = itemsInfo.some((item) => {
				return !item.quantity || item.quantity < 1;
			});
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
			if (complexName.trim()) {
				formData.append('complex_name', complexName.trim());
			}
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
			if (announcementContent) {
				formData.append('announcement_content', announcementContent);
				formData.append('announcement_source_file_name', announcementFileName);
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
			}

			const response = await fetch('?/create', {
				method: 'POST',
				body: formData
			});

			const result = await response.json();

			if (result.type === 'success' || result.data?.success) {
				toastMessage = '등록되었습니다.';
				toastType = 'success';
				setTimeout(() => {
					goto('/admin/elevator-bids');
				}, 1000);
			} else {
				toastMessage = result.data?.error || '등록에 실패했습니다.';
				toastType = 'error';
				if (result.data?.fieldErrors) {
					errors = { ...errors, ...result.data.fieldErrors };
				}
			}
		} catch (error) {
			console.error('등록 오류:', error);
			toastMessage = '등록 중 오류가 발생했습니다.';
			toastType = 'error';
		} finally {
			isSubmitting = false;
			setTimeout(() => (toastMessage = ''), 3000);
		}
	}
</script>

<svelte:head>
	<title>{data.meta.title}</title>
</svelte:head>

<div class="container mx-auto px-4 py-6 max-w-4xl">
	<!-- 헤더 -->
	<div class="flex items-center gap-4 mb-6">
		<a href="/admin/elevator-bids" class="btn btn-ghost btn-sm" aria-label="입찰 목록으로 돌아가기">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
				<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
			</svg>
		</a>
		<div>
			<h1 class="text-2xl font-bold">신규 입찰 등록</h1>
			<p class="text-gray-500 text-sm mt-1">새로운 엘리베이터 매입 입찰 기록을 등록합니다.</p>
		</div>
	</div>

	<form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
		<!-- 공고문 파일 -->
		<div class="bg-base-100 rounded-lg shadow p-6 mb-6 border border-primary/20">
			<div class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
				<div>
					<h2 class="text-lg font-semibold">공고문 파일</h2>
					<p class="text-sm text-gray-500 mt-1">
						PDF, HWP, DOC, DOCX 파일을 선택하면 AI가 입찰 정보를 먼저 추출합니다.
					</p>
				</div>
				<div class="flex flex-wrap gap-2">
					{#if announcementContentHtml}
						<button
							type="button"
							class="btn btn-sm btn-outline btn-primary"
							onclick={() => (showAnnouncementPreview = true)}
						>
							정리 문서 보기
						</button>
					{/if}
					{#if bidFormHtml}
						<button
							type="button"
							class="btn btn-sm btn-outline btn-secondary"
							onclick={() => (showBidFormPreview = true)}
						>
							입찰서 양식 보기
						</button>
					{/if}
				</div>
			</div>

			<div class="form-control mt-4">
				<input
					type="file"
					class="file-input file-input-bordered w-full"
					accept=".pdf,.hwp,.doc,.docx"
					disabled={isAnalyzingAnnouncement || isSubmitting}
					onchange={handleAnnouncementFileChange}
				/>
			</div>

			{#if isAnalyzingAnnouncement}
				<div class="mt-4 flex items-center gap-3 rounded-lg bg-base-200 p-4 text-sm">
					<span class="loading loading-spinner loading-sm text-primary"></span>
					<span>공고문을 분석하고 있습니다. 완료되면 입력 가능한 항목이 자동으로 채워집니다.</span>
				</div>
			{:else if announcementFileName}
				<div class="mt-4 rounded-lg bg-base-200 p-4 text-sm">
					<div class="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
						<div>
							<p class="font-medium text-base-content">{announcementFileName}</p>
							{#if announcementAiModel}
								<p class="text-xs text-gray-500 mt-1">
									AI 분석 모델: {announcementAiModel}
								</p>
							{/if}
						</div>
						<button
							type="button"
							class="btn btn-sm btn-ghost"
							onclick={analyzeAnnouncementFile}
							disabled={!announcementFile}
						>
							다시 분석
						</button>
					</div>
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
			{/if}
		</div>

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

			<BidResultsEditor bind:results={bidResults} disabled={!canEditBidResults} />
			{#if errors.bidResults}
				<div class="text-error text-sm mt-2">{errors.bidResults}</div>
			{/if}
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
		<div class="flex justify-end gap-2">
			<a href="/admin/elevator-bids" class="btn btn-ghost">취소</a>
			<button type="submit" class="btn btn-primary" disabled={isSubmitting}>
				{#if isSubmitting}
					<span class="loading loading-spinner loading-sm"></span>
				{/if}
				등록하기
			</button>
		</div>
	</form>
</div>

<!-- 토스트 메시지 -->
{#if toastMessage}
	<div class="toast toast-end">
		<div class="alert {toastType === 'success' ? 'alert-success' : 'alert-error'}">
			<span>{toastMessage}</span>
		</div>
	</div>
{/if}

<AnnouncementContentModal
	bind:show={showAnnouncementPreview}
	content={announcementContent}
	contentHtml={announcementContentHtml}
	title="공고문 정리 - {announcementTitle || announcementFileName}"
/>

<AnnouncementContentModal
	bind:show={showBidFormPreview}
	content=""
	contentHtml={bidFormHtml}
	title="입찰서 양식 - {announcementTitle || announcementFileName}"
/>
