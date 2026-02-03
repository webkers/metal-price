<script>
	import { goto } from '$app/navigation';
	import RegionSelector from '$lib/components/elevator/RegionSelector.svelte';
	import ItemsInfoEditor from '$lib/components/elevator/ItemsInfoEditor.svelte';
	import BidResultsEditor from '$lib/components/elevator/BidResultsEditor.svelte';

	let { data } = $props();

	// 폼 상태
	let announcementDate = $state('');
	let announcementTitle = $state('');
	let regionSido = $state('');
	let regionSigungu = $state('');
	let regionEupmyeondong = $state('');
	let saleType = $state('partial');
	let status = $state('ongoing');
	let notes = $state('');

	// 공고문 파일 상태
	let announcementFile = $state(null);
	let announcementFileName = $state('');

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

	// 폼 검증
	function validateForm() {
		const newErrors = {};

		if (!announcementDate) {
			newErrors.announcementDate = '공고일을 선택해주세요.';
		}

		if (!announcementTitle.trim()) {
			newErrors.announcementTitle = '공고명을 입력해주세요.';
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
			formData.append('announcement_title', announcementTitle);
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
			if (announcementFile) {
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
		<a href="/admin/elevator-bids" class="btn btn-ghost btn-sm">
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
		<!-- 기본 정보 -->
		<div class="bg-base-100 rounded-lg shadow p-6 mb-6">
			<h2 class="text-lg font-semibold mb-4">기본 정보</h2>

			<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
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
						<label class="label">
							<span class="label-text-alt text-error">{errors.announcementDate}</span>
						</label>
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

			<!-- 공고명 -->
			<div class="form-control mt-4">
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
					<label class="label">
						<span class="label-text-alt text-error">{errors.announcementTitle}</span>
					</label>
				{/if}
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

		<!-- 공고문 파일 -->
		<div class="bg-base-100 rounded-lg shadow p-6 mb-6">
			<h2 class="text-lg font-semibold mb-4">공고문 파일 (선택)</h2>
			<p class="text-sm text-gray-500 mb-3">
				PDF, HWP, DOCX 파일을 업로드하면 텍스트 내용이 자동 추출됩니다.
			</p>
			<div class="form-control">
				<input
					type="file"
					class="file-input file-input-bordered w-full"
					accept=".pdf,.hwp,.docx"
					onchange={(e) => {
						const file = e.target.files?.[0];
						if (file) {
							announcementFile = file;
							announcementFileName = file.name;
						} else {
							announcementFile = null;
							announcementFileName = '';
						}
					}}
				/>
				{#if announcementFileName}
					<label class="label">
						<span class="label-text-alt text-info">선택된 파일: {announcementFileName}</span>
					</label>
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
