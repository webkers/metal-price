<script>
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { compressImage } from '$lib/utils/imageCompress.js';
	import { sanitizeItemName } from '$lib/validation/itemName.js';

	let { data } = $props();

	let records = $state(data.records || []);
	let items = $state(data.items || []);
	let prices = $state(data.prices || []);
	let vendorNames = $state(data.vendorNames || []);
	let stats = $state(data.stats || {});
	let typeFilter = $state(data.typeFilter || 'all');
	let startDate = $state(data.range?.start || '');
	let endDate = $state(data.range?.end || '');

	let searchQuery = $state('');
	let sheetOpen = $state(false);
	let isSaving = $state(false);
	let isAnalyzing = $state(false);
	let message = $state('');
	let messageType = $state('info');
	let deleteConfirmId = $state(null);
	let cameraInput = $state(null);
	let galleryInput = $state(null);
	let previewUrl = $state('');
	let registerAsItem = $state(false);
	let isRegisteringItem = $state(false);

	const today = formatDate(new Date());

	const emptyDraft = () => ({
		id: '',
		transaction_type: typeFilter === 'outgoing' ? 'outgoing' : 'incoming',
		incoming_date: today,
		item_name: '',
		item_id: '',
		vendor_name: '',
		vehicle_number: '',
		weight_mode: 'vehicle',
		vehicle_weight_in: '',
		vehicle_weight_out: '',
		weight_kg: '',
		deduction_kg: 0,
		unit_price: '',
		notes: '',
		ai_analysis_id: '',
		analysis: null,
		price_recommendations: [],
		matched_items: [],
		similar_records: [],
		photo_preview: '',
		photo_file: null
	});

	let draft = $state(emptyDraft());
	let formAction = $derived(draft.id ? '?/update' : '?/create');
	let grossWeight = $derived(toNumber(draft.weight_kg) || 0);
	let deductionWeight = $derived(toNumber(draft.deduction_kg) || 0);
	let netWeight = $derived(Math.max(grossWeight - deductionWeight, 0));
	let totalAmount = $derived(netWeight * (toNumber(draft.unit_price) || 0));
	let trimmedDraftItemName = $derived((draft.item_name || '').trim());
	let sanitizedDraftItemName = $derived(sanitizeItemName(draft.item_name));
	let itemNameWillBeAdjusted = $derived(
		registerAsItem && trimmedDraftItemName.length > 0 && sanitizedDraftItemName !== trimmedDraftItemName
	);
	let draftStatus = $derived(
		draft.item_name?.trim().length >= 2 && grossWeight > 0 && toNumber(draft.unit_price) !== null
			? 'completed'
			: 'pending'
	);

	let filteredRecords = $derived.by(() => {
		const query = searchQuery.trim().toLowerCase();
		if (!query) return records;

		return records.filter((record) => {
			return [
				record.item_name,
				record.vendor_name,
				record.vehicle_number,
				record.notes,
				record.status === 'completed' ? '완료' : '대기중',
				record.transaction_type === 'outgoing' ? '출고' : '입고'
			]
				.filter(Boolean)
				.some((value) => String(value).toLowerCase().includes(query));
		});
	});

	$effect(() => {
		records = data.records || [];
		items = data.items || [];
		prices = data.prices || [];
		vendorNames = data.vendorNames || [];
		stats = data.stats || {};
		typeFilter = data.typeFilter || 'all';
		startDate = data.range?.start || '';
		endDate = data.range?.end || '';
	});

	$effect(() => {
		if (registerAsItem && draft.item_id) {
			draft.item_id = '';
		}
	});

	function openCreate(transactionType = null) {
		clearPreview();
		registerAsItem = false;
		draft = emptyDraft();
		draft.transaction_type = transactionType || (typeFilter === 'outgoing' ? 'outgoing' : 'incoming');
		sheetOpen = true;
		message = '';
	}

	function openEdit(record) {
		clearPreview();
		registerAsItem = false;
		draft = {
			id: record.id,
			transaction_type: record.transaction_type === 'outgoing' ? 'outgoing' : 'incoming',
			incoming_date: record.incoming_date?.slice(0, 10) || today,
			item_name: record.item_name || '',
			item_id: record.item_id || '',
			vendor_name: record.vendor_name || '',
			vehicle_number: record.vehicle_number || '',
			weight_mode: record.vehicle_weight_in || record.vehicle_weight_out ? 'vehicle' : 'manual',
			vehicle_weight_in: record.vehicle_weight_in ?? '',
			vehicle_weight_out: record.vehicle_weight_out ?? '',
			weight_kg: record.weight_kg ?? '',
			deduction_kg: record.deduction_kg ?? 0,
			unit_price: record.unit_price ?? '',
			notes: record.notes || '',
			ai_analysis_id: '',
			analysis: null,
			price_recommendations: [],
			matched_items: [],
			similar_records: [],
			photo_preview: '',
			photo_file: null
		};
		sheetOpen = true;
		message = '';
	}

	function closeSheet() {
		sheetOpen = false;
		clearPreview();
		registerAsItem = false;
		draft = emptyDraft();
	}

	function setMessage(text, type = 'info') {
		message = text;
		messageType = type;
	}

	function clearPreview() {
		if (previewUrl) {
			URL.revokeObjectURL(previewUrl);
			previewUrl = '';
		}
	}

	function chooseCameraPhoto() {
		cameraInput?.click();
	}

	function chooseGalleryPhoto() {
		galleryInput?.click();
	}

	async function handlePhotoSelected(event) {
		const input = event.currentTarget;
		const file = input?.files?.[0];
		if (!input || !file) return;
		input.value = '';

		clearPreview();
		registerAsItem = false;
		previewUrl = URL.createObjectURL(file);
		draft.photo_preview = previewUrl;
		draft.photo_file = file;
		await analyzePhoto(file);
	}

	async function analyzePhoto(file) {
		isAnalyzing = true;
		setMessage('', 'info');

		const formData = new FormData();
		formData.append('image', file);
		formData.append('transaction_type', draft.transaction_type);

		try {
			const response = await fetch('/api/incoming-mobile/analyze-photo', {
				method: 'POST',
				body: formData
			});
			const result = await response.json();

			if (!response.ok || !result.success) {
				throw new Error(result.error || '사진 분석에 실패했습니다.');
			}

			const payload = result.data || {};
			const analysis = payload.analysis || {};
			draft.analysis = analysis;
			draft.ai_analysis_id = payload.analysis_id || '';
			draft.price_recommendations = payload.price_recommendations || [];
			draft.matched_items = payload.matched_items || [];
			draft.similar_records = payload.similar_records || [];
			draft.item_id = '';

			const aiItemName = analysis.detected_item_name || '';
			if (aiItemName) {
				draft.item_name = aiItemName;
			}

			setMessage('사진 분석이 완료되었습니다.', 'success');
		} catch (error) {
			console.error('사진 분석 오류:', error);
			setMessage(error.message || '사진 분석 중 오류가 발생했습니다.', 'error');
		} finally {
			isAnalyzing = false;
		}
	}

	function handleItemSelect() {
		const selected = items.find((item) => item.id === draft.item_id);
		if (!selected) return;
		draft.item_name = selected.item_name;

		if (!draft.unit_price && selected.estimated_value_per_kg) {
			draft.price_recommendations = [
				{
					source: 'selected_item',
					label: '상품 등록가',
					unit_price: Math.round(Number(selected.estimated_value_per_kg) || 0),
					reason: `${selected.item_name} 기준 단가`
				},
				...draft.price_recommendations
			];
		}
	}

	function setWeightMode(mode) {
		draft.weight_mode = mode;
		if (mode === 'vehicle') {
			updateVehicleWeight();
		}
	}

	function updateVehicleWeight() {
		if (draft.weight_mode !== 'vehicle') return;

		const inWeight = toNumber(draft.vehicle_weight_in);
		const outWeight = toNumber(draft.vehicle_weight_out);
		if (inWeight === null || outWeight === null) {
			draft.weight_kg = '';
			return;
		}

		const calculated = draft.transaction_type === 'outgoing'
			? outWeight - inWeight
			: inWeight - outWeight;
		draft.weight_kg = calculated > 0 ? roundNumber(calculated) : '';
	}

	function applyRecommendation(recommendation) {
		draft.unit_price = recommendation.unit_price;
	}

	function handleFormEnhance({ formData, cancel, submitter, formElement }) {
		if (registerAsItem && draft.photo_file && !isRegisteringItem) {
			cancel();
			registerNewItemThenSubmit({ submitter, formElement });
			return;
		}

		isSaving = true;
		setMessage('', 'info');

		return async ({ result, update }) => {
			isSaving = false;

			if (result.type === 'success') {
				const statusLabel = result.data?.record?.status === 'completed' ? '완료' : '대기중';
				setMessage(result.data?.message || `${statusLabel} 상태로 저장했습니다.`, 'success');
				closeSheet();
				await update({ reset: false });
				return;
			}

			if (result.type === 'failure') {
				setMessage(result.data?.error || '저장에 실패했습니다.', 'error');
				await update({ reset: false });
				return;
			}

			await update();
		};
	}

	async function registerNewItemThenSubmit({ submitter, formElement }) {
		isRegisteringItem = true;
		isSaving = true;
		setMessage('상품 등록 중...', 'info');

		try {
			const originalItemName = draft.item_name || '';
			const sanitizedItemName = sanitizeItemName(originalItemName);
			if (!sanitizedItemName) {
				throw new Error('상품명에 사용할 수 있는 글자가 없습니다. 상품명을 수정해주세요.');
			}

			const itemNameWasAdjusted = sanitizedItemName !== originalItemName.trim();
			if (itemNameWasAdjusted) {
				draft.item_name = sanitizedItemName;
			}

			const compressed = await compressImage(draft.photo_file);
			const payload = new FormData();
			payload.append('image', compressed);
			payload.append('item_name', sanitizedItemName);
			payload.append('description', draft.analysis?.description || '');
			payload.append('composition_estimate', JSON.stringify(draft.analysis?.composition_estimate || []));
			payload.append('ai_analysis_id', draft.ai_analysis_id || '');
			payload.append('ai_analysis', JSON.stringify(draft.analysis || {}));

			const response = await fetch('/api/incoming-mobile/register-item', {
				method: 'POST',
				body: payload
			});
			const result = await response.json().catch(() => ({}));

			if (!response.ok || !result.success || !result.item?.id) {
				throw new Error(result.error || '상품 등록에 실패했습니다.');
			}

			const newItem = result.item;
			items = [newItem, ...items.filter((existing) => existing.id !== newItem.id)];
			registerAsItem = false;
			draft.item_id = newItem.id;
			draft.item_name = newItem.item_name || sanitizedItemName;
			setMessage(
				itemNameWasAdjusted || result.item_name_sanitized
					? `상품명을 "${draft.item_name}"으로 정리해 등록했습니다. 입출고를 저장합니다...`
					: '상품이 등록되었습니다. 입출고를 저장합니다...',
				'info'
			);

			await tick();

			const form = formElement ?? submitter?.closest('form') ?? submitter?.form;
			if (form?.requestSubmit) {
				form.requestSubmit(submitter ?? undefined);
			} else {
				form?.submit();
			}
		} catch (error) {
			console.error('상품 등록 오류:', error);
			setMessage(error.message || '상품 등록에 실패했습니다.', 'error');
			isSaving = false;
		} finally {
			isRegisteringItem = false;
		}
	}

	function handleDeleteEnhance() {
		setMessage('', 'info');

		return async ({ result, update }) => {
			if (result.type === 'success') {
				deleteConfirmId = null;
				setMessage(result.data?.message || '삭제했습니다.', 'success');
				await update({ reset: false });
				return;
			}

			if (result.type === 'failure') {
				setMessage(result.data?.error || '삭제에 실패했습니다.', 'error');
				await update({ reset: false });
				return;
			}

			await update();
		};
	}

	async function changeTypeFilter(nextType) {
		typeFilter = nextType;
		await navigateWithFilters();
	}

	async function applyRange() {
		if (!startDate || !endDate) return;
		if (startDate > endDate) {
			const temp = startDate;
			startDate = endDate;
			endDate = temp;
		}
		await navigateWithFilters();
	}

	async function navigateWithFilters() {
		const params = new URLSearchParams();
		if (startDate) params.set('start', startDate);
		if (endDate) params.set('end', endDate);
		if (typeFilter !== 'all') params.set('type', typeFilter);
		await goto(`/admin/incoming-mobile?${params.toString()}`, { invalidateAll: true });
	}

	function setQuickRange(days) {
		const end = new Date();
		const start = new Date();
		start.setDate(end.getDate() - days);
		startDate = formatDate(start);
		endDate = formatDate(end);
		applyRange();
	}

	function toNumber(value) {
		if (value === null || value === undefined || value === '') return null;
		const number = Number(value);
		return Number.isFinite(number) ? number : null;
	}

	function roundNumber(value) {
		return Math.round(value * 100) / 100;
	}

	function formatDate(date) {
		const year = date.getFullYear();
		const month = `${date.getMonth() + 1}`.padStart(2, '0');
		const day = `${date.getDate()}`.padStart(2, '0');
		return `${year}-${month}-${day}`;
	}

	function formatCurrency(value) {
		const number = Number(value) || 0;
		return new Intl.NumberFormat('ko-KR').format(Math.round(number));
	}

	function formatWeight(value) {
		const number = Number(value) || 0;
		return new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 }).format(number);
	}

	function formatRatio(value) {
		const number = Number(value);
		if (!Number.isFinite(number)) return '';
		const ratio = number > 1 ? number : number * 100;
		return `${Math.round(ratio)}%`;
	}

	function typeLabel(type) {
		return type === 'outgoing' ? '출고' : '입고';
	}

	function statusLabel(status) {
		return status === 'completed' ? '완료' : '대기중';
	}

	function qualityLabel(value) {
		if (value === 'high') return '상';
		if (value === 'medium') return '중';
		if (value === 'low') return '하';
		return '미확인';
	}
</script>

<svelte:head>
	<title>모바일 입출고 관리 - Metal Price Admin</title>
	<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
</svelte:head>

<div class="min-h-screen bg-slate-100 pb-24 text-slate-900">
	<header class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
		<div class="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
			<div class="min-w-0">
				<p class="text-xs font-semibold text-slate-500">나경산업</p>
				<h1 class="truncate text-lg font-bold">모바일 입출고</h1>
			</div>
			<div class="flex shrink-0 items-center gap-2">
				<a href="/admin/incoming" class="rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700">
					PC
				</a>
				<button
					type="button"
					class="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
					onclick={() => openCreate()}
				>
					등록
				</button>
			</div>
		</div>
	</header>

	<main class="mx-auto max-w-2xl space-y-4 px-4 py-4">
		{#if message}
			<div
				class="rounded-md border px-4 py-3 text-sm font-medium {messageType === 'error'
					? 'border-red-200 bg-red-50 text-red-700'
					: messageType === 'success'
						? 'border-emerald-200 bg-emerald-50 text-emerald-700'
						: 'border-slate-200 bg-white text-slate-700'}"
			>
				{message}
			</div>
		{/if}

		<section class="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
			<div class="grid grid-cols-3 gap-2">
				<button
					type="button"
					class="rounded-md px-3 py-2 text-sm font-semibold {typeFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}"
					onclick={() => changeTypeFilter('all')}
				>
					전체
				</button>
				<button
					type="button"
					class="rounded-md px-3 py-2 text-sm font-semibold {typeFilter === 'incoming' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'}"
					onclick={() => changeTypeFilter('incoming')}
				>
					입고
				</button>
				<button
					type="button"
					class="rounded-md px-3 py-2 text-sm font-semibold {typeFilter === 'outgoing' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700'}"
					onclick={() => changeTypeFilter('outgoing')}
				>
					출고
				</button>
			</div>

			<div class="mt-3 grid grid-cols-[1fr_1fr_auto] gap-2">
				<input type="date" class="min-w-0 rounded-md border border-slate-200 px-2 py-2 text-sm" bind:value={startDate} />
				<input type="date" class="min-w-0 rounded-md border border-slate-200 px-2 py-2 text-sm" bind:value={endDate} />
				<button type="button" class="rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold" onclick={applyRange}>
					조회
				</button>
			</div>

			<div class="mt-2 flex gap-2 overflow-x-auto pb-1">
				<button type="button" class="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700" onclick={() => setQuickRange(7)}>
					7일
				</button>
				<button type="button" class="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700" onclick={() => setQuickRange(30)}>
					30일
				</button>
				<button type="button" class="shrink-0 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700" onclick={() => setQuickRange(45)}>
					45일
				</button>
			</div>
		</section>

		<section class="grid grid-cols-2 gap-3">
			<div class="rounded-lg border border-blue-100 bg-white p-3 shadow-sm">
				<p class="text-xs font-semibold text-blue-700">입고</p>
				<p class="mt-1 text-lg font-bold">{formatWeight(stats.incoming?.netWeight)}kg</p>
				<p class="text-xs text-slate-500">{formatCurrency(stats.incoming?.value)}원</p>
			</div>
			<div class="rounded-lg border border-amber-100 bg-white p-3 shadow-sm">
				<p class="text-xs font-semibold text-amber-700">출고</p>
				<p class="mt-1 text-lg font-bold">{formatWeight(stats.outgoing?.netWeight)}kg</p>
				<p class="text-xs text-slate-500">{formatCurrency(stats.outgoing?.value)}원</p>
			</div>
		</section>

		<section class="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
			<div class="flex items-center gap-2">
				<input
					type="search"
					class="min-w-0 flex-1 rounded-md border border-slate-200 px-3 py-2 text-sm"
					placeholder="상품명, 차량번호, 거래처 검색"
					bind:value={searchQuery}
				/>
				<span class="shrink-0 text-xs font-semibold text-slate-500">{filteredRecords.length}건</span>
			</div>
		</section>

		<section class="space-y-3">
			{#if filteredRecords.length === 0}
				<div class="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
					입출고 기록이 없습니다.
				</div>
			{:else}
				{#each filteredRecords as record (record.id)}
					<article class="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
						<div class="flex items-start justify-between gap-3">
							<div class="min-w-0">
								<div class="flex flex-wrap items-center gap-2">
									<span
										class="rounded-full px-2 py-1 text-xs font-bold {record.transaction_type === 'outgoing'
											? 'bg-amber-100 text-amber-700'
											: 'bg-blue-100 text-blue-700'}"
									>
										{typeLabel(record.transaction_type)}
									</span>
									<span
										class="rounded-full px-2 py-1 text-xs font-bold {record.status === 'completed'
											? 'bg-emerald-100 text-emerald-700'
											: 'bg-slate-100 text-slate-600'}"
									>
										{statusLabel(record.status)}
									</span>
									<span class="text-xs text-slate-500">{record.incoming_date}</span>
								</div>
								<h2 class="mt-2 truncate text-base font-bold">{record.item_name || '상품명 미입력'}</h2>
								<p class="mt-1 text-xs text-slate-500">
									{record.vendor_name || '거래처 없음'}
									{#if record.vehicle_number}
										<span class="mx-1">·</span>{record.vehicle_number}
									{/if}
								</p>
							</div>
							<button type="button" class="rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold" onclick={() => openEdit(record)}>
								수정
							</button>
						</div>

						<div class="mt-4 grid grid-cols-3 gap-2 text-center">
							<div class="rounded-md bg-slate-50 px-2 py-2">
								<p class="text-[11px] font-semibold text-slate-500">총중량</p>
								<p class="text-sm font-bold">{formatWeight(record.weight_kg)}kg</p>
							</div>
							<div class="rounded-md bg-slate-50 px-2 py-2">
								<p class="text-[11px] font-semibold text-slate-500">실중량</p>
								<p class="text-sm font-bold">{formatWeight((Number(record.weight_kg) || 0) - (Number(record.deduction_kg) || 0))}kg</p>
							</div>
							<div class="rounded-md bg-slate-50 px-2 py-2">
								<p class="text-[11px] font-semibold text-slate-500">금액</p>
								<p class="text-sm font-bold">{formatCurrency(record.total_price)}원</p>
							</div>
						</div>
					</article>
				{/each}
			{/if}
		</section>
	</main>

	<div class="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
		<div class="mx-auto grid max-w-2xl grid-cols-2 gap-3">
			<button type="button" class="rounded-md bg-blue-600 px-4 py-3 text-sm font-bold text-white" onclick={() => openCreate('incoming')}>
				입고 등록
			</button>
			<button type="button" class="rounded-md bg-amber-600 px-4 py-3 text-sm font-bold text-white" onclick={() => openCreate('outgoing')}>
				출고 등록
			</button>
		</div>
	</div>
</div>

{#if sheetOpen}
	<div class="fixed inset-0 z-50 bg-slate-950/50">
		<section class="absolute inset-x-0 bottom-0 mx-auto flex max-h-[96vh] max-w-2xl flex-col rounded-t-xl bg-white shadow-2xl">
			<header class="flex items-center justify-between border-b border-slate-200 px-4 py-3">
				<div>
					<p class="text-xs font-semibold text-slate-500">{draft.id ? '수정' : '등록'}</p>
					<h2 class="text-lg font-bold">{typeLabel(draft.transaction_type)} 기록</h2>
				</div>
				<button type="button" class="rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold" onclick={closeSheet}>
					닫기
				</button>
			</header>

			<form method="POST" action={formAction} use:enhance={handleFormEnhance} class="min-h-0 flex-1 overflow-y-auto">
				<input type="hidden" name="id" value={draft.id} />
				<input type="hidden" name="ai_analysis_id" value={draft.ai_analysis_id} />

				<div class="space-y-5 px-4 py-4">
					<div class="grid grid-cols-2 gap-2">
						<label class="cursor-pointer rounded-md border px-3 py-3 text-center text-sm font-bold {draft.transaction_type === 'incoming' ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600'}">
							<input type="radio" name="transaction_type" value="incoming" class="sr-only" bind:group={draft.transaction_type} oninput={updateVehicleWeight} />
							입고
						</label>
						<label class="cursor-pointer rounded-md border px-3 py-3 text-center text-sm font-bold {draft.transaction_type === 'outgoing' ? 'border-amber-600 bg-amber-50 text-amber-700' : 'border-slate-200 text-slate-600'}">
							<input type="radio" name="transaction_type" value="outgoing" class="sr-only" bind:group={draft.transaction_type} oninput={updateVehicleWeight} />
							출고
						</label>
					</div>

					<div class="grid gap-4">
						<label class="grid gap-1">
							<span class="text-sm font-semibold text-slate-700">날짜</span>
							<input type="date" name="incoming_date" class="rounded-md border border-slate-200 px-3 py-3 text-base" bind:value={draft.incoming_date} required />
						</label>

						<div class="grid gap-2">
							<input bind:this={cameraInput} type="file" accept="image/*" capture="environment" class="hidden" onchange={handlePhotoSelected} />
							<input bind:this={galleryInput} type="file" accept="image/*" class="hidden" onchange={handlePhotoSelected} />
							<div class="grid grid-cols-2 gap-2">
								<button
									type="button"
									class="rounded-md border border-slate-300 bg-slate-900 px-4 py-3 text-base font-bold text-white disabled:opacity-60"
									onclick={chooseCameraPhoto}
									disabled={isAnalyzing}
								>
									{isAnalyzing ? '분석 중' : '사진 촬영'}
								</button>
								<button
									type="button"
									class="rounded-md border border-slate-300 bg-white px-4 py-3 text-base font-bold text-slate-800 disabled:opacity-60"
									onclick={chooseGalleryPhoto}
									disabled={isAnalyzing}
								>
									사진함 선택
								</button>
							</div>
							{#if draft.photo_preview}
								<img src={draft.photo_preview} alt="선택한 입출고 사진" class="h-52 w-full rounded-lg object-cover" />
							{/if}
						</div>

						{#if draft.analysis}
							<div class="rounded-lg border border-slate-200 bg-slate-50 p-3">
								<div class="flex items-start justify-between gap-3">
									<div class="min-w-0">
										<p class="text-xs font-semibold text-slate-500">AI 분석</p>
										<p class="truncate text-base font-bold">{draft.analysis.detected_item_name || '상품명 미확인'}</p>
									</div>
									<span class="rounded-full bg-white px-2 py-1 text-xs font-bold text-slate-700">
										{qualityLabel(draft.analysis.quality_grade)}
									</span>
								</div>
								{#if draft.analysis.tags?.length}
									<div class="mt-3 flex flex-wrap gap-1.5">
										{#each draft.analysis.tags.slice(0, 8) as tag}
											<span class="rounded-full bg-white px-2 py-1 text-xs font-semibold text-slate-600">#{tag}</span>
										{/each}
									</div>
								{/if}
								{#if draft.analysis.composition_estimate?.length}
									<div class="mt-3 grid gap-1.5">
										<p class="text-xs font-semibold text-slate-500">성분 추정</p>
										<div class="flex flex-wrap gap-1.5">
											{#each draft.analysis.composition_estimate.slice(0, 5) as component}
												<span class="rounded-full bg-white px-2 py-1 text-xs font-semibold text-slate-600">
													{component.metal} {formatRatio(component.estimated_ratio)}
												</span>
											{/each}
										</div>
									</div>
								{/if}
								{#if draft.analysis.condition}
									<p class="mt-3 text-sm text-slate-600">{draft.analysis.condition}</p>
								{/if}
								{#if draft.analysis.price_notes?.length}
									<p class="mt-2 text-xs text-slate-500">{draft.analysis.price_notes[0]}</p>
								{/if}
							</div>
						{/if}

						<label class="flex items-start gap-2 rounded-md border border-dashed border-slate-300 bg-slate-50 px-3 py-3">
							<input
								type="checkbox"
								class="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
								bind:checked={registerAsItem}
								disabled={!draft.analysis || !draft.photo_file}
							/>
							<span class="flex flex-col gap-0.5 text-sm">
								<span class="font-semibold text-slate-700">이 분석 결과를 신규 상품으로 등록</span>
								<span class="text-xs text-slate-500">
									{#if !draft.analysis || !draft.photo_file}
										먼저 사진을 촬영/선택해 AI 분석을 완료하세요.
									{:else}
										저장 시 상품명/AI 성분/압축 이미지로 상품을 먼저 등록한 뒤 입출고가 기록됩니다.
									{/if}
								</span>
							</span>
						</label>

						<label class="grid gap-1">
							<span class="text-sm font-semibold text-slate-700">기존 상품 연결 선택</span>
							<select
								name="item_id"
								class="rounded-md border border-slate-200 px-3 py-3 text-base disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
								bind:value={draft.item_id}
								onchange={handleItemSelect}
								disabled={registerAsItem}
							>
								<option value="">연결하지 않음</option>
								{#each items as item}
									<option value={item.id}>{item.item_name}</option>
								{/each}
							</select>
							<span class="text-xs text-slate-500">
								{#if registerAsItem}
									신규 상품 등록이 선택되어 있어 기존 상품 연결은 비활성화됩니다.
								{:else}
									AI 판독 상품명은 아래 상품명에 직접 입력되며, 기존 상품 연결은 수동 선택할 때만 적용됩니다.
								{/if}
							</span>
						</label>

						<label class="grid gap-1">
							<span class="text-sm font-semibold text-slate-700">상품명</span>
							<input
								name="item_name"
								class="rounded-md border border-slate-200 px-3 py-3 text-base"
								placeholder="예: 생철, 중량A, 동스크랩"
								list="mobile-item-names"
								bind:value={draft.item_name}
							/>
							<datalist id="mobile-item-names">
								{#each items as item}
									<option value={item.item_name}></option>
								{/each}
							</datalist>
							{#if itemNameWillBeAdjusted}
								<span class="rounded-md border border-blue-100 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700">
									{#if sanitizedDraftItemName}
										저장 시 상품명이 "{sanitizedDraftItemName}"으로 정리됩니다.
									{:else}
										사용할 수 없는 문자만 입력되어 있습니다. 상품명을 바꿔주세요.
									{/if}
								</span>
							{/if}
						</label>

						<label class="grid gap-1">
							<span class="text-sm font-semibold text-slate-700">거래처</span>
							<input name="vendor_name" class="rounded-md border border-slate-200 px-3 py-3 text-base" list="mobile-vendors" bind:value={draft.vendor_name} />
							<datalist id="mobile-vendors">
								{#each vendorNames as vendorName}
									<option value={vendorName}></option>
								{/each}
							</datalist>
						</label>

						<label class="grid gap-1">
							<span class="text-sm font-semibold text-slate-700">차량번호</span>
							<input name="vehicle_number" class="rounded-md border border-slate-200 px-3 py-3 text-base" placeholder="예: 12가3456" bind:value={draft.vehicle_number} />
						</label>
					</div>

					<div class="grid gap-3">
						<div class="grid grid-cols-2 gap-2">
							<button
								type="button"
								class="rounded-md border px-3 py-3 text-sm font-bold {draft.weight_mode === 'vehicle' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-600'}"
								onclick={() => setWeightMode('vehicle')}
							>
								차량 무게
							</button>
							<button
								type="button"
								class="rounded-md border px-3 py-3 text-sm font-bold {draft.weight_mode === 'manual' ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-600'}"
								onclick={() => setWeightMode('manual')}
							>
								직접 입력
							</button>
						</div>

						{#if draft.weight_mode === 'vehicle'}
							<div class="grid grid-cols-2 gap-3">
								<label class="grid gap-1 min-w-0">
									<span class="text-sm font-semibold text-slate-700">입차 중량</span>
										<input
											type="number"
											inputmode="decimal"
											step="0.01"
											min="0"
											name="vehicle_weight_in"
											class="w-full min-w-0 rounded-md border border-slate-200 px-3 py-3 text-base"
											bind:value={draft.vehicle_weight_in}
											oninput={updateVehicleWeight}
										/>
								</label>
								<label class="grid gap-1 min-w-0">
									<span class="text-sm font-semibold text-slate-700">출차 중량</span>
										<input
											type="number"
											inputmode="decimal"
											step="0.01"
											min="0"
											name="vehicle_weight_out"
											class="w-full min-w-0 rounded-md border border-slate-200 px-3 py-3 text-base"
											bind:value={draft.vehicle_weight_out}
											oninput={updateVehicleWeight}
										/>
								</label>
							</div>
						{:else}
							<input type="hidden" name="vehicle_weight_in" value={draft.vehicle_weight_in} />
							<input type="hidden" name="vehicle_weight_out" value={draft.vehicle_weight_out} />
						{/if}

						<label class="grid gap-1">
							<span class="text-sm font-semibold text-slate-700">총중량 kg</span>
								<input
									type="number"
									inputmode="decimal"
									step="0.01"
									min="0"
									name="weight_kg"
									class="rounded-md border border-slate-200 px-3 py-3 text-base"
									bind:value={draft.weight_kg}
								readonly={draft.weight_mode === 'vehicle'}
							/>
						</label>

						<div class="grid grid-cols-2 gap-3">
							<label class="grid gap-1">
								<span class="text-sm font-semibold text-slate-700">감량 kg</span>
									<input
										type="number"
										inputmode="decimal"
										step="0.01"
										min="0"
										name="deduction_kg"
										class="rounded-md border border-slate-200 px-3 py-3 text-base"
										bind:value={draft.deduction_kg}
									/>
							</label>
							<div class="rounded-md bg-slate-50 px-3 py-3">
								<p class="text-sm font-semibold text-slate-500">실중량</p>
								<p class="mt-1 text-lg font-bold">{formatWeight(netWeight)}kg</p>
							</div>
						</div>
					</div>

					<div class="grid gap-3">
						<label class="grid gap-1">
							<span class="text-sm font-semibold text-slate-700">단가 원/kg</span>
							<input
								type="number"
								inputmode="numeric"
								step="1"
								min="0"
								name="unit_price"
								class="rounded-md border border-slate-200 px-3 py-3 text-base"
								bind:value={draft.unit_price}
							/>
						</label>

						{#if draft.price_recommendations.length}
							<div class="grid gap-2">
								<p class="text-sm font-semibold text-slate-700">추천 단가</p>
								<div class="flex gap-2 overflow-x-auto pb-1">
									{#each draft.price_recommendations as recommendation}
										<button
											type="button"
											class="min-w-[150px] rounded-md border border-slate-200 bg-white px-3 py-3 text-left shadow-sm"
											onclick={() => applyRecommendation(recommendation)}
										>
											<span class="block text-xs font-semibold text-slate-500">{recommendation.label}</span>
											<span class="mt-1 block text-base font-bold">{formatCurrency(recommendation.unit_price)}원</span>
											<span class="mt-1 block text-xs text-slate-500">{recommendation.reason}</span>
										</button>
									{/each}
								</div>
							</div>
						{/if}

						<div class="rounded-md bg-slate-900 px-4 py-3 text-white">
							<div class="flex items-center justify-between gap-3">
								<span class="text-sm font-semibold text-slate-300">예상 금액</span>
								<span class="text-xl font-bold">{formatCurrency(totalAmount)}원</span>
							</div>
						</div>
					</div>

					<label class="grid gap-1">
						<span class="text-sm font-semibold text-slate-700">기타사항</span>
						<textarea name="notes" rows="3" class="rounded-md border border-slate-200 px-3 py-3 text-base" bind:value={draft.notes}></textarea>
					</label>

					{#if draft.similar_records.length}
						<div class="rounded-lg border border-slate-200 bg-white p-3">
							<p class="text-sm font-bold text-slate-700">유사 거래</p>
							<div class="mt-2 space-y-2">
								{#each draft.similar_records as similar}
									<div class="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2 text-sm">
										<div class="min-w-0">
											<p class="truncate font-semibold">{similar.incoming_item?.item_name || similar.detected_item_name || '미연결 분석'}</p>
											<p class="text-xs text-slate-500">{similar.incoming_item?.incoming_date || ''}</p>
										</div>
										<div class="shrink-0 text-right">
											<p class="font-bold">{formatCurrency(similar.incoming_item?.unit_price)}원</p>
											<p class="text-xs text-slate-500">{Math.round((similar.similarity || 0) * 100)}%</p>
										</div>
									</div>
								{/each}
							</div>
						</div>
					{/if}

					{#if draft.matched_items.length}
						<div class="rounded-lg border border-slate-200 bg-white p-3">
							<p class="text-sm font-bold text-slate-700">유사 상품</p>
							<div class="mt-2 flex gap-2 overflow-x-auto pb-1">
								{#each draft.matched_items as item (item.id)}
									<div class="min-w-[150px] rounded-md bg-slate-50 px-3 py-2 text-sm">
										<p class="truncate font-semibold">{item.item_name}</p>
										<p class="mt-1 text-xs text-slate-500">
											일치도 {Math.round((item.score || 0) * 100)}%
										</p>
									</div>
								{/each}
							</div>
						</div>
					{/if}

					<div class="rounded-lg border border-slate-200 bg-slate-50 p-3">
						<div class="flex items-center justify-between gap-3">
							<span class="text-sm font-semibold text-slate-600">저장 상태</span>
							<span
								class="rounded-full px-3 py-1 text-xs font-bold {draftStatus === 'completed'
									? 'bg-emerald-100 text-emerald-700'
									: 'bg-slate-200 text-slate-700'}"
							>
								{statusLabel(draftStatus)}
							</span>
						</div>
					</div>
				</div>

				<footer class="sticky bottom-0 border-t border-slate-200 bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
					<div class="grid grid-cols-[1fr_2fr] gap-3">
						<button type="button" class="rounded-md border border-slate-200 px-4 py-3 text-sm font-bold" onclick={closeSheet} disabled={isSaving}>
							취소
						</button>
						<button type="submit" class="rounded-md bg-slate-900 px-4 py-3 text-sm font-bold text-white disabled:opacity-60" disabled={isSaving || isAnalyzing}>
							{isRegisteringItem ? '상품 등록 중' : isSaving ? '저장 중' : '저장'}
						</button>
					</div>
					{#if draft.id}
						<button type="button" class="mt-3 w-full rounded-md border border-red-200 px-4 py-3 text-sm font-bold text-red-600" onclick={() => (deleteConfirmId = draft.id)}>
							삭제
						</button>
					{/if}
				</footer>
			</form>
		</section>
	</div>
{/if}

{#if deleteConfirmId}
	<div class="fixed inset-0 z-[60] grid place-items-end bg-slate-950/50 p-4">
		<form method="POST" action="?/delete" use:enhance={handleDeleteEnhance} class="mx-auto w-full max-w-sm rounded-lg bg-white p-4 shadow-xl">
			<input type="hidden" name="id" value={deleteConfirmId} />
			<h2 class="text-base font-bold">기록 삭제</h2>
			<p class="mt-2 text-sm text-slate-600">삭제한 입출고 기록은 되돌릴 수 없습니다.</p>
			<div class="mt-4 grid grid-cols-2 gap-3">
				<button type="button" class="rounded-md border border-slate-200 px-4 py-3 text-sm font-bold" onclick={() => (deleteConfirmId = null)}>
					취소
				</button>
				<button type="submit" class="rounded-md bg-red-600 px-4 py-3 text-sm font-bold text-white">
					삭제
				</button>
			</div>
		</form>
	</div>
{/if}

<style>
	:global(body) {
		-webkit-tap-highlight-color: transparent;
	}

	input,
	select,
	textarea,
	button {
		font: inherit;
	}
</style>
