<script>
	import { enhance } from "$app/forms";
	import { supabase } from "$lib/supabase.js";
	import { onMount } from "svelte";
	import { goto } from "$app/navigation";
	import WeightCertificate from "$lib/components/admin/WeightCertificate.svelte";
	import BatchEstimate from "$lib/components/admin/BatchEstimate.svelte";

	// 서버에서 전달받은 데이터
	let { data } = $props();
	let incomingItems = $state(data.incomingItems || []);
	let stats = $state(data.stats || {});
	let range = $state(data.range || {});

	// UI 상태
	let searchQuery = $state("");
	let selectedFilter = $state("all");
	let typeFilter = $state(data.typeFilter || "all"); // 거래 유형 필터
	let isSubmitting = $state(false);
	let actionMessage = $state("");
	let deleteConfirmId = $state(null);
	let openActionMenuId = $state(null);

	// 날짜 범위 상태 (서버 기본값 반영)
	let startDate = $state(data.range?.start || "");
	let endDate = $state(data.range?.end || "");

	// 서버에서 data가 갱신되면 로컬 상태 동기화 (자기참조 방지)
	$effect(() => {
		const newData = data;
		const newRange = newData.range || {};
		incomingItems = newData.incomingItems || [];
		stats = newData.stats || {};
		range = newRange;
		startDate = newRange.start || "";
		endDate = newRange.end || "";
	});

	// 실시간 업데이트 구독
	let subscription = $state(null);

	onMount(() => {
		setupRealtimeSubscription();
		return () => {
			if (subscription) {
				subscription.unsubscribe();
			}
		};
	});

	// 실시간 구독 설정
	function setupRealtimeSubscription() {
		subscription = supabase
			.channel("incoming_items_changes")
			.on(
				"postgres_changes",
				{
					event: "*",
					schema: "public",
					table: "incoming_items",
				},
				handleRealtimeChange,
			)
			.subscribe();
	}

	// 실시간 변경 처리
	function handleRealtimeChange(payload) {
		const { eventType, new: newRecord, old: oldRecord } = payload;
		const withinRange = (d) => {
			if (!range?.start || !range?.end) return true;
			return d >= range.start && d <= range.end;
		};

		switch (eventType) {
			case "INSERT":
				if (withinRange(newRecord.incoming_date)) {
					incomingItems = [newRecord, ...incomingItems];
				}
				const insertLabel =
					newRecord.transaction_type === "outgoing" ? "출고" : "입고";
				showMessage(`새 ${insertLabel}가 등록되었습니다.`, "success");
				break;
			case "UPDATE":
				if (withinRange(newRecord.incoming_date)) {
					const index = incomingItems.findIndex(
						(item) => item.id === newRecord.id,
					);
					if (index !== -1) {
						incomingItems[index] = newRecord;
					} else {
						incomingItems = [newRecord, ...incomingItems];
					}
				} else {
					// 범위 밖으로 이동한 경우 목록에서 제거
					incomingItems = incomingItems.filter(
						(item) => item.id !== newRecord.id,
					);
				}
				break;
			case "DELETE":
				incomingItems = incomingItems.filter(
					(item) => item.id !== oldRecord.id,
				);
				const deleteLabel =
					oldRecord?.transaction_type === "outgoing"
						? "출고"
						: "입고";
				showMessage(`${deleteLabel} 기록이 삭제되었습니다.`, "info");
				break;
		}

		// 통계 재계산
		updateStats();
	}

	// 통계 업데이트
	function updateStats() {
		const incomingData = incomingItems.filter(
			(item) => item.transaction_type === "incoming",
		);
		const outgoingData = incomingItems.filter(
			(item) => item.transaction_type === "outgoing",
		);

		const calcStats = (items) => {
			const count = items.length;
			const weight = items.reduce(
				(sum, item) => sum + (Number(item.weight_kg) || 0),
				0,
			);
			const deduction = items.reduce(
				(sum, item) => sum + (Number(item.deduction_kg) || 0),
				0,
			);
			const netWeight = weight - deduction;
			const value = items.reduce(
				(sum, item) => sum + (Number(item.total_price) || 0),
				0,
			);
			return { count, weight, netWeight, deduction, value };
		};

		const incoming = calcStats(incomingData);
		const outgoing = calcStats(outgoingData);

		stats = {
			incoming,
			outgoing,
			net: {
				weight: incoming.netWeight - outgoing.netWeight,
				profit: outgoing.value - incoming.value,
			},
			total: {
				count: incomingItems.length,
			},
		};
	}

	// 날짜 유틸
	function fmt(date) {
		const y = date.getFullYear();
		const m = `${date.getMonth() + 1}`.padStart(2, "0");
		const d = `${date.getDate()}`.padStart(2, "0");
		return `${y}-${m}-${d}`;
	}
	function addMonths(date, months) {
		const d = new Date(date);
		d.setMonth(d.getMonth() + months);
		return d;
	}
	async function applyRange(s, e) {
		const params = new URLSearchParams({ start: s, end: e });
		await goto(`/admin/incoming?${params.toString()}`, {
			invalidateAll: true,
		});
	}
	function onDateChange() {
		if (startDate && endDate) {
			const from = startDate > endDate ? endDate : startDate;
			const to = startDate > endDate ? startDate : endDate;
			applyRange(from, to);
		}
	}
	function onDateInput() {
		// 일부 브라우저에서 date picker 선택 직후 change가 늦게 발생할 수 있어 보조로 사용
		if (startDate && endDate) {
			const from = startDate > endDate ? endDate : startDate;
			const to = startDate > endDate ? startDate : endDate;
			applyRange(from, to);
		}
	}
	function applyCurrentRange() {
		if (!startDate || !endDate) return;
		const from = startDate > endDate ? endDate : startDate;
		const to = startDate > endDate ? startDate : endDate;
		applyRange(from, to);
	}
	function resetToDefault() {
		const end = new Date();
		const start = addMonths(end, -1);
		startDate = fmt(start);
		endDate = fmt(end);
		applyRange(startDate, endDate);
	}
	function quickSet(months) {
		const end = new Date();
		const start = addMonths(end, -months);
		startDate = fmt(start);
		endDate = fmt(end);
		applyRange(startDate, endDate);
	}

	// 거래 유형 필터 변경
	async function changeTypeFilter(newType) {
		typeFilter = newType;
		const params = new URLSearchParams();
		if (startDate) params.set("start", startDate);
		if (endDate) params.set("end", endDate);
		if (newType !== "all") params.set("type", newType);
		await goto(`/admin/incoming?${params.toString()}`, {
			invalidateAll: true,
		});
	}

	// 메시지 표시
	function showMessage(message, type = "success") {
		actionMessage = { text: message, type };
		setTimeout(() => {
			actionMessage = "";
		}, 3000);
	}

	// 필터링된 입고 목록
	let filteredItems = $derived(
		incomingItems.filter((item) => {
			// null 상품명 처리 (대기중 상태)
			const itemName = item.item_name || "";
			const matchesSearch = itemName
				.toLowerCase()
				.includes(searchQuery.toLowerCase());

			if (selectedFilter === "all") return matchesSearch;
			if (selectedFilter === "recent") {
				const isRecent =
					new Date(item.incoming_date) >
					new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
				return matchesSearch && isRecent;
			}
			if (selectedFilter === "this-month") {
				const now = new Date();
				const itemDate = new Date(item.incoming_date);
				const isThisMonth =
					itemDate.getMonth() === now.getMonth() &&
					itemDate.getFullYear() === now.getFullYear();
				return matchesSearch && isThisMonth;
			}

			return matchesSearch;
		}),
	);

	function formatDate(dateString) {
		const date = new Date(dateString);
		return new Intl.DateTimeFormat("ko-KR", {
			year: "numeric",
			month: "long",
			day: "numeric",
		}).format(date);
	}

	function formatPrice(price) {
		return new Intl.NumberFormat("ko-KR", {
			style: "currency",
			currency: "KRW",
			minimumFractionDigits: 0,
		}).format(price || 0);
	}

	function formatWeight(weight) {
		return new Intl.NumberFormat("ko-KR", {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2,
		}).format(weight || 0);
	}

	// 체크박스 선택 상태
	let selectedIds = $state(new Set());

	let allSelected = $derived(
		filteredItems.length > 0 &&
			filteredItems.every((item) => selectedIds.has(item.id)),
	);

	let selectedItems = $derived(
		filteredItems.filter((item) => selectedIds.has(item.id)),
	);

	let showBatchEstimate = $state(false);

	function toggleSelectItem(id) {
		const next = new Set(selectedIds);
		if (next.has(id)) {
			next.delete(id);
		} else {
			next.add(id);
		}
		selectedIds = next;
	}

	function toggleSelectAll() {
		if (allSelected) {
			selectedIds = new Set();
		} else {
			selectedIds = new Set(filteredItems.map((item) => item.id));
		}
	}

	function clearSelection() {
		selectedIds = new Set();
	}

	function openBatchEstimate() {
		if (selectedItems.length === 0) return;
		showBatchEstimate = true;
	}

	function closeBatchEstimate() {
		showBatchEstimate = false;
	}

	// 계량확인서 모달 상태
	let certificateItem = $state(null);

	function openCertificate(item) {
		certificateItem = item;
	}

	function closeCertificate() {
		certificateItem = null;
	}

	function toggleActionMenu(id, event) {
		event?.stopPropagation();
		openActionMenuId = openActionMenuId === id ? null : id;
	}

	function closeActionMenu() {
		openActionMenuId = null;
	}

	function handleWindowClick() {
		closeActionMenu();
	}

	// 삭제 확인 모달 열기
	function openDeleteConfirm(id) {
		closeActionMenu();
		deleteConfirmId = id;
	}

	// 삭제 확인 모달 닫기
	function closeDeleteConfirm() {
		deleteConfirmId = null;
	}

	// 삭제 처리
	async function handleDeleteItem(id) {
		isSubmitting = true;

		try {
			const formData = new FormData();
			formData.append("id", id);

			const response = await fetch("?/delete", {
				method: "POST",
				body: formData,
				headers: {
					"x-sveltekit-action": "true",
				},
			});

			const result = await response.json();

			// SvelteKit form action 응답 처리
			if (result.type === "redirect" || result.type === "success") {
				// 삭제 성공 - 로컬 상태에서 즉시 제거
				incomingItems = incomingItems.filter((item) => item.id !== id);
				// 통계 재계산
				updateStats();
				showMessage(
					result.data?.message || "거래 기록이 삭제되었습니다.",
					"success",
				);
			} else if (result.type === "failure") {
				showMessage(
					result.data?.error || "삭제에 실패했습니다.",
					"error",
				);
			} else {
				// 예상치 못한 응답
				showMessage("삭제에 실패했습니다.", "error");
			}
		} catch (error) {
			console.error("삭제 실패:", error);
			showMessage("서버 오류가 발생했습니다.", "error");
		} finally {
			isSubmitting = false;
		}
	}

	// 키보드 단축키
	function handleKeydown(event) {
		// ESC로 모달 닫기
		if (event.key === "Escape") {
			if (certificateItem) {
				closeCertificate();
			} else if (deleteConfirmId) {
				closeDeleteConfirm();
			} else if (openActionMenuId) {
				closeActionMenu();
			}
		}
		// Ctrl/Cmd + K로 검색 포커스
		if ((event.ctrlKey || event.metaKey) && event.key === "k") {
			event.preventDefault();
			document.getElementById("searchInput")?.focus();
		}
	}

	// 입/출금 등록 URL 생성 (입/출고 → 입출금 연동)
	function getCashbookUrl(item) {
		const isOutgoing = item.transaction_type === "outgoing";
		// 출고 → 돈이 들어옴 (입금), 입고 → 돈이 나감 (출금)
		const cashbookType = isOutgoing ? "income" : "expense";
		const cashbookCategory = isOutgoing ? "출고" : "입고";
		const amount = item.total_price || item.weight_kg * item.unit_price;
		const notesText = `${item.item_name} ${formatWeight(item.weight_kg)}kg X ${Number(item.unit_price).toLocaleString()}`;

		const params = new URLSearchParams({
			type: cashbookType,
			category: cashbookCategory,
			amount: String(Math.round(amount)),
			notes: notesText,
			from_incoming: item.id,
		});

		return `/admin/cashbook/new?${params.toString()}`;
	}
</script>

<svelte:head>
	<title>입출고 관리 - Metal Price Admin</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} onclick={handleWindowClick} />

<div class="max-w-7xl">
	<!-- Header -->
	<div
		class="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8"
	>
		<div>
			<h1 class="text-2xl font-bold notion-text-primary mb-2">
				📦 입출고 관리
			</h1>
			<p class="notion-text-secondary">
				고철 입출고 내역을 관리하고 조회합니다.
			</p>
		</div>
		<div class="flex flex-col sm:flex-row gap-2">
			<a href="/admin/incoming/new?type=incoming" class="block">
				<button
					class="flex items-center justify-center gap-2 w-full px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-md transition-colors"
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-5 w-5"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z"
							clip-rule="evenodd"
						/>
					</svg>
					<span>📥 입고 등록</span>
				</button>
			</a>
			<a href="/admin/incoming/new?type=outgoing" class="block">
				<button
					class="flex items-center justify-center gap-2 w-full px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-md transition-colors"
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-5 w-5"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z"
							clip-rule="evenodd"
						/>
					</svg>
					<span>📤 출고 등록</span>
				</button>
			</a>
		</div>
	</div>

	<!-- Search and Filter Bar -->
	<div class="notion-card mb-6">
		<div class="flex flex-col md:flex-row gap-4">
			<div class="flex-1 relative">
				<div
					class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-5 w-5"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z"
							clip-rule="evenodd"
						/>
					</svg>
				</div>
				<input
					id="searchInput"
					type="text"
					bind:value={searchQuery}
					placeholder="상품명으로 검색... (Ctrl/Cmd + K)"
					class="w-full pl-10 pr-4 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 transition-shadow"
					aria-label="상품명 검색"
				/>
				{#if searchQuery}
					<button
						type="button"
						class="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
						onclick={() => (searchQuery = "")}
						aria-label="검색어 지우기"
					>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							class="h-5 w-5"
							viewBox="0 0 20 20"
							fill="currentColor"
						>
							<path
								fill-rule="evenodd"
								d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
								clip-rule="evenodd"
							/>
						</svg>
					</button>
				{/if}
			</div>
			<div class="relative">
				<select
					bind:value={selectedFilter}
					class="w-full md:w-auto pl-4 pr-10 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 notion-text-primary appearance-none cursor-pointer transition-shadow"
					aria-label="필터 선택"
				>
					<option value="all">전체</option>
					<option value="recent">최근 7일</option>
					<option value="this-month">이번 달</option>
				</select>
				<div
					class="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400"
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-5 w-5"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
							clip-rule="evenodd"
						/>
					</svg>
				</div>
			</div>
		</div>
	</div>

	<!-- Date Range Bar -->
	<div class="notion-card mb-6">
		<div class="flex flex-col md:flex-row md:items-end gap-4">
			<div>
				<label
					for="startDate"
					class="block text-sm font-medium notion-text-secondary mb-1"
					>시작일</label
				>
				<input
					id="startDate"
					type="date"
					bind:value={startDate}
					onchange={onDateChange}
					oninput={onDateInput}
					class="px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 w-44 md:w-52"
				/>
			</div>
			<div>
				<label
					for="endDate"
					class="block text-sm font-medium notion-text-secondary mb-1"
					>종료일</label
				>
				<input
					id="endDate"
					type="date"
					bind:value={endDate}
					onchange={onDateChange}
					oninput={onDateInput}
					class="px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 w-44 md:w-52"
				/>
			</div>
			<div class="flex-1"></div>
			<div class="flex flex-wrap gap-2">
				<button
					type="button"
					class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50"
					onclick={() => quickSet(1)}
					aria-label="최근 1개월">1개월</button
				>
				<button
					type="button"
					class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50"
					onclick={() => quickSet(3)}
					aria-label="최근 3개월">3개월</button
				>
				<button
					type="button"
					class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50"
					onclick={() => quickSet(6)}
					aria-label="최근 6개월">6개월</button
				>
				<button
					type="button"
					class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50"
					onclick={() => quickSet(12)}
					aria-label="최근 1년">1년</button
				>
				<button
					type="button"
					class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50"
					onclick={applyCurrentRange}
					aria-label="기간 적용">적용</button
				>
				<button
					type="button"
					class="px-3 py-2 text-sm border notion-border rounded-md hover:bg-gray-50"
					onclick={resetToDefault}
					aria-label="기간 초기화">초기화</button
				>
			</div>
		</div>
	</div>

	<!-- Transaction Type Filter Tabs -->
	<div class="flex gap-2 mb-6">
		<button
			type="button"
			class="px-4 py-2 rounded-md text-sm font-medium transition-colors {typeFilter ===
			'all'
				? 'bg-gray-800 text-white'
				: 'bg-gray-100 hover:bg-gray-200 text-gray-700'}"
			onclick={() => changeTypeFilter("all")}
		>
			전체 ({stats.total?.count || 0})
		</button>
		<button
			type="button"
			class="px-4 py-2 rounded-md text-sm font-medium transition-colors {typeFilter ===
			'incoming'
				? 'bg-green-600 text-white'
				: 'bg-green-50 hover:bg-green-100 text-green-700'}"
			onclick={() => changeTypeFilter("incoming")}
		>
			📥 입고 ({stats.incoming?.count || 0})
		</button>
		<button
			type="button"
			class="px-4 py-2 rounded-md text-sm font-medium transition-colors {typeFilter ===
			'outgoing'
				? 'bg-orange-500 text-white'
				: 'bg-orange-50 hover:bg-orange-100 text-orange-700'}"
			onclick={() => changeTypeFilter("outgoing")}
		>
			📤 출고 ({stats.outgoing?.count || 0})
		</button>
	</div>

	<!-- Summary Stats -->
	<div class="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 mb-8">
		<!-- 입고 총계 -->
		<div
			class="notion-card text-center hover:shadow-md transition-shadow border-l-4 border-green-500"
		>
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">📥</span>
			</div>
			<div class="text-2xl font-bold text-green-600 mb-1">
				{formatWeight(stats.incoming?.netWeight || 0)} kg
			</div>
			{#if stats.incoming?.deduction > 0}
				<div class="text-xs text-green-600 mb-1">
					(총 {formatWeight(stats.incoming?.weight || 0)} - 감량 {formatWeight(
						stats.incoming?.deduction || 0,
					)})
				</div>
			{/if}
			<div class="text-sm text-green-700 font-medium mb-1">
				{formatPrice(stats.incoming?.value || 0)}
			</div>
			<div class="notion-text-secondary text-sm">
				입고 ({stats.incoming?.count || 0}건)
			</div>
		</div>
		<!-- 출고 총계 -->
		<div
			class="notion-card text-center hover:shadow-md transition-shadow border-l-4 border-orange-500"
		>
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">📤</span>
			</div>
			<div class="text-2xl font-bold text-orange-600 mb-1">
				{formatWeight(stats.outgoing?.netWeight || 0)} kg
			</div>
			{#if stats.outgoing?.deduction > 0}
				<div class="text-xs text-orange-600 mb-1">
					(총 {formatWeight(stats.outgoing?.weight || 0)} - 감량 {formatWeight(
						stats.outgoing?.deduction || 0,
					)})
				</div>
			{/if}
			<div class="text-sm text-orange-700 font-medium mb-1">
				{formatPrice(stats.outgoing?.value || 0)}
			</div>
			<div class="notion-text-secondary text-sm">
				출고 ({stats.outgoing?.count || 0}건)
			</div>
		</div>
		<!-- 순 재고 (입고 - 출고) -->
		<div
			class="notion-card text-center hover:shadow-md transition-shadow border-l-4 border-blue-500"
		>
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">⚖️</span>
			</div>
			<div
				class="text-2xl font-bold {(stats.net?.weight || 0) >= 0
					? 'text-blue-600'
					: 'text-red-600'} mb-1"
			>
				{formatWeight(stats.net?.weight || 0)} kg
			</div>
			<div class="notion-text-secondary text-sm">순 재고 (실중량)</div>
		</div>
		<!-- 순이익 (출고 - 입고) -->
		<div
			class="notion-card text-center hover:shadow-md transition-shadow border-l-4 border-purple-500"
		>
			<div class="flex items-center justify-center mb-2">
				<span class="text-3xl">💰</span>
			</div>
			<div
				class="text-2xl font-bold {(stats.net?.profit || 0) >= 0
					? 'text-purple-600'
					: 'text-red-600'} mb-1"
			>
				{formatPrice(stats.net?.profit || 0)}
			</div>
			<div class="notion-text-secondary text-sm">순이익</div>
		</div>
	</div>

	<!-- Incoming Items Table -->
	<div class="notion-card overflow-hidden">
		<div class="overflow-x-auto">
			<table class="w-full">
				<thead class="bg-gray-50 border-b border-gray-100">
					<tr>
						<th class="px-2 py-3 text-center w-10">
							<input
								type="checkbox"
								checked={allSelected}
								onchange={toggleSelectAll}
								class="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
								aria-label="전체 선택"
							/>
						</th>
						<th
							class="px-4 md:px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider"
						>
							거래일
						</th>
						<th
							class="px-4 md:px-6 py-3 text-center text-xs font-medium notion-text-secondary uppercase tracking-wider"
						>
							유형
						</th>
						<th
							class="px-4 md:px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider"
						>
							상품명
						</th>
						<th
							class="hidden sm:table-cell px-4 md:px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider"
						>
							거래처
						</th>
						<th
							class="hidden sm:table-cell px-4 md:px-6 py-3 text-left text-xs font-medium notion-text-secondary uppercase tracking-wider"
						>
							차량번호
						</th>
						<th
							class="px-4 md:px-6 py-3 text-right text-xs font-medium notion-text-secondary uppercase tracking-wider"
						>
							중량 (kg)
						</th>
						<th
							class="hidden lg:table-cell px-6 py-3 text-right text-xs font-medium notion-text-secondary uppercase tracking-wider"
						>
							감량 (kg)
						</th>
						<th
							class="hidden md:table-cell px-6 py-3 text-right text-xs font-medium notion-text-secondary uppercase tracking-wider"
						>
							단가 (원/kg)
						</th>
						<th
							class="px-4 md:px-6 py-3 text-right text-xs font-medium notion-text-secondary uppercase tracking-wider"
						>
							총 금액
						</th>
						<th
							class="px-4 md:px-6 py-3 text-center text-xs font-medium notion-text-secondary uppercase tracking-wider"
						>
							작업
						</th>
					</tr>
				</thead>
				<tbody class="bg-white divide-y divide-gray-100">
					{#each filteredItems as item (item.id)}
						<tr class="hover:bg-gray-50 transition-colors">
							<td class="px-2 py-4 text-center">
								<input
									type="checkbox"
									checked={selectedIds.has(item.id)}
									onchange={() => toggleSelectItem(item.id)}
									class="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
									aria-label="{item.item_name || '항목'} 선택"
								/>
							</td>
							<td
								class="px-4 md:px-6 py-4 whitespace-nowrap text-sm notion-text-primary"
							>
								{formatDate(item.incoming_date)}
							</td>
							<td
								class="px-4 md:px-6 py-4 whitespace-nowrap text-center"
							>
								<div class="flex flex-col items-center gap-1">
									{#if item.transaction_type === "outgoing"}
										<span
											class="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-orange-100 text-orange-800"
										>
											📤 출고
										</span>
									{:else}
										<span
											class="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800"
										>
											📥 입고
										</span>
									{/if}
									<!-- 상태 배지 -->
									{#if item.status === "pending"}
										<span
											class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800"
										>
											⏳ 대기중
										</span>
									{/if}
								</div>
							</td>
							<td
								class="px-4 md:px-6 py-4 max-w-[150px] md:max-w-[200px]"
							>
								<div
									class="text-sm font-medium notion-text-primary whitespace-nowrap overflow-hidden text-ellipsis"
									title={item.item_name || ""}
								>
									{#if item.item_name}
										{item.item_name}
									{:else}
										<span class="text-gray-400 italic"
											>(미입력)</span
										>
									{/if}
								</div>
							</td>
							<td
								class="hidden sm:table-cell px-4 md:px-6 py-4 whitespace-nowrap text-sm notion-text-tertiary"
							>
								{item.vendor_name || "-"}
							</td>
							<td
								class="hidden sm:table-cell px-4 md:px-6 py-4 whitespace-nowrap text-sm notion-text-tertiary"
							>
								{item.vehicle_number || "-"}
							</td>
							<td
								class="px-4 md:px-6 py-4 whitespace-nowrap text-sm notion-text-primary text-right font-medium"
							>
								{formatWeight(item.weight_kg)}
								{#if item.deduction_kg && item.deduction_kg > 0}
									<div class="text-xs notion-text-tertiary">
										(실: {formatWeight(
											item.weight_kg - item.deduction_kg,
										)})
									</div>
								{/if}
							</td>
							<td
								class="hidden lg:table-cell px-6 py-4 whitespace-nowrap text-sm notion-text-tertiary text-right"
							>
								{#if item.deduction_kg && item.deduction_kg > 0}
									-{formatWeight(item.deduction_kg)}
								{:else}
									-
								{/if}
							</td>
							<td
								class="hidden md:table-cell px-6 py-4 whitespace-nowrap text-sm notion-text-secondary text-right"
							>
								{formatPrice(item.unit_price)}
							</td>
							<td
								class="px-4 md:px-6 py-4 whitespace-nowrap text-sm font-semibold notion-text-primary text-right"
							>
								{formatPrice(item.total_price)}
							</td>
							<td
								class="px-4 md:px-6 py-4 whitespace-nowrap text-center text-sm"
							>
								<div class="relative inline-flex justify-center">
										<button
											type="button"
											class="inline-flex h-9 w-9 items-center justify-center rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-colors"
											onclick={(event) =>
												toggleActionMenu(item.id, event)}
											aria-label="{item.item_name || '거래'} 작업 메뉴 열기"
											aria-expanded={openActionMenuId === item.id}
											aria-haspopup="menu"
										>
											<svg
												xmlns="http://www.w3.org/2000/svg"
												class="h-5 w-5"
												viewBox="0 0 20 20"
												fill="currentColor"
											>
												<path
													fill-rule="evenodd"
													d="M6 10a2 2 0 114 0 2 2 0 01-4 0zm5 0a2 2 0 114 0 2 2 0 01-4 0zM1 10a2 2 0 114 0 2 2 0 01-4 0z"
													clip-rule="evenodd"
												/>
											</svg>
										</button>

										{#if openActionMenuId === item.id}
											<div
												class="absolute right-0 top-10 z-30 w-48 overflow-hidden rounded-md border border-gray-200 bg-white py-1 text-left shadow-lg"
												role="menu"
												aria-label="{item.item_name || '거래'} 작업 메뉴"
											>
												<button
													type="button"
													class="flex w-full items-center gap-3 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
													onclick={() => {
														closeActionMenu();
														openCertificate(item);
													}}
													role="menuitem"
												>
													<svg
														xmlns="http://www.w3.org/2000/svg"
														class="h-4 w-4 text-gray-500"
														viewBox="0 0 20 20"
														fill="currentColor"
													>
														<path
															fill-rule="evenodd"
															d="M5 4v3H4a2 2 0 00-2 2v3a2 2 0 002 2h1v2a2 2 0 002 2h6a2 2 0 002-2v-2h1a2 2 0 002-2V9a2 2 0 00-2-2h-1V4a2 2 0 00-2-2H7a2 2 0 00-2 2zm8 0H7v3h6V4zm0 8H7v4h6v-4z"
															clip-rule="evenodd"
														/>
													</svg>
													<span>계량확인서</span>
												</button>

												<a
													href={getCashbookUrl(item)}
													class="flex items-center gap-3 px-3 py-2 text-sm hover:bg-gray-50 {item.transaction_type ===
													'outgoing'
														? 'text-green-700'
														: 'text-orange-700'}"
													onclick={closeActionMenu}
													role="menuitem"
												>
													<svg
														xmlns="http://www.w3.org/2000/svg"
														class="h-4 w-4"
														viewBox="0 0 20 20"
														fill="currentColor"
													>
														{#if item.transaction_type === "outgoing"}
															<path
																d="M4 4a2 2 0 00-2 2v4a2 2 0 002 2V6h10a2 2 0 00-2-2H4z"
															/>
															<path
																fill-rule="evenodd"
																d="M6 10a2 2 0 012-2h8a2 2 0 012 2v4a2 2 0 01-2 2H8a2 2 0 01-2-2v-4zm5 2a1 1 0 11-2 0 1 1 0 012 0z"
																clip-rule="evenodd"
															/>
														{:else}
															<path
																fill-rule="evenodd"
																d="M4 4a2 2 0 00-2 2v4a2 2 0 002 2V6h10a2 2 0 00-2-2H4zm2 6a2 2 0 012-2h8a2 2 0 012 2v4a2 2 0 01-2 2H8a2 2 0 01-2-2v-4zm6 4a2 2 0 100-4 2 2 0 000 4z"
																clip-rule="evenodd"
															/>
														{/if}
													</svg>
													<span
														>{item.transaction_type === "outgoing"
															? "입금 등록"
															: "출금 등록"}</span
													>
												</a>

												<a
													href="/admin/incoming/{item.id}"
													class="flex items-center gap-3 px-3 py-2 text-sm text-blue-700 hover:bg-blue-50"
													onclick={closeActionMenu}
													role="menuitem"
												>
													<svg
														xmlns="http://www.w3.org/2000/svg"
														class="h-4 w-4"
														viewBox="0 0 20 20"
														fill="currentColor"
													>
														<path
															d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z"
														/>
													</svg>
													<span>수정</span>
												</a>

												<button
													type="button"
													class="flex w-full items-center gap-3 px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
													onclick={() =>
														openDeleteConfirm(item.id)}
													disabled={isSubmitting}
													role="menuitem"
												>
													<svg
														xmlns="http://www.w3.org/2000/svg"
														class="h-4 w-4"
														viewBox="0 0 20 20"
														fill="currentColor"
													>
														<path
															fill-rule="evenodd"
															d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z"
															clip-rule="evenodd"
														/>
													</svg>
													<span>삭제</span>
												</button>
											</div>
										{/if}
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<!-- Empty State -->
		{#if filteredItems.length === 0}
			<div class="text-center py-16">
				{#if searchQuery}
					<div class="text-6xl mb-4">🔍</div>
					<p class="notion-text-secondary mb-2 text-lg">
						'{searchQuery}'에 대한 검색 결과가 없습니다.
					</p>
					<p class="notion-text-tertiary text-sm">
						다른 키워드로 검색해보세요.
					</p>
				{:else}
					<div class="text-6xl mb-4">📦</div>
					<p class="notion-text-secondary mb-2 text-lg">
						{#if typeFilter === "incoming"}
							등록된 입고 내역이 없습니다.
						{:else if typeFilter === "outgoing"}
							등록된 출고 내역이 없습니다.
						{:else}
							등록된 입출고 내역이 없습니다.
						{/if}
					</p>
					<p class="notion-text-tertiary text-sm mb-6">
						첫 거래를 등록해보세요.
					</p>
					<div class="flex justify-center gap-3">
						<a href="/admin/incoming/new?type=incoming">
							<button
								class="inline-flex items-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-md transition-colors"
							>
								<svg
									xmlns="http://www.w3.org/2000/svg"
									class="h-5 w-5"
									viewBox="0 0 20 20"
									fill="currentColor"
								>
									<path
										fill-rule="evenodd"
										d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z"
										clip-rule="evenodd"
									/>
								</svg>
								<span>📥 입고 등록</span>
							</button>
						</a>
						<a href="/admin/incoming/new?type=outgoing">
							<button
								class="inline-flex items-center gap-2 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-md transition-colors"
							>
								<svg
									xmlns="http://www.w3.org/2000/svg"
									class="h-5 w-5"
									viewBox="0 0 20 20"
									fill="currentColor"
								>
									<path
										fill-rule="evenodd"
										d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z"
										clip-rule="evenodd"
									/>
								</svg>
								<span>📤 출고 등록</span>
							</button>
						</a>
					</div>
				{/if}
			</div>
		{/if}
	</div>

	<!-- 삭제 확인 모달 -->
	{#if deleteConfirmId}
		<div
			class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50 animate-fade-in"
			role="dialog"
			aria-modal="true"
			aria-labelledby="delete-dialog-title"
			tabindex="-1"
		>
			<!-- 모달 배경 클릭으로 닫기 -->
			<button
				type="button"
				class="absolute inset-0 w-full h-full cursor-default"
				aria-label="닫기"
				onclick={closeDeleteConfirm}
			></button>
			<div
				class="bg-white rounded-lg shadow-xl max-w-md w-full p-6 animate-slide-up relative z-10"
				role="document"
			>
				<div class="flex items-start gap-4">
					<div class="flex-shrink-0">
						<div
							class="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-6 w-6 text-red-600"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									stroke-width="2"
									d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
								/>
							</svg>
						</div>
					</div>
					<div class="flex-1">
						<h3
							id="delete-dialog-title"
							class="text-lg font-semibold notion-text-primary mb-2"
						>
							거래 기록 삭제
						</h3>
						<p class="notion-text-secondary mb-6">
							정말로 이 거래 기록을 삭제하시겠습니까? 이 작업은
							되돌릴 수 없습니다.
						</p>
						<div class="flex justify-end gap-3">
							<button
								type="button"
								class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded-md transition-colors"
								onclick={closeDeleteConfirm}
							>
								취소
							</button>
							<button
								type="button"
								class="px-4 py-2 text-sm bg-red-600 text-white hover:bg-red-700 rounded-md transition-colors"
								onclick={() => {
									handleDeleteItem(deleteConfirmId);
									closeDeleteConfirm();
								}}
								disabled={isSubmitting}
							>
								삭제
							</button>
						</div>
					</div>
				</div>
			</div>
		</div>
	{/if}

	<!-- 액션 메시지 표시 (Toast) -->
	{#if actionMessage}
		<div class="fixed bottom-4 right-4 z-50 animate-slide-up" role="alert">
			<div
				class="flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg {actionMessage.type ===
				'success'
					? 'bg-green-50 border border-green-200'
					: actionMessage.type === 'error'
						? 'bg-red-50 border border-red-200'
						: 'bg-blue-50 border border-blue-200'}"
			>
				{#if actionMessage.type === "success"}
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-5 w-5 text-green-600"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
							clip-rule="evenodd"
						/>
					</svg>
					<p class="text-green-800 font-medium">
						{actionMessage.text}
					</p>
				{:else if actionMessage.type === "error"}
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-5 w-5 text-red-600"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
							clip-rule="evenodd"
						/>
					</svg>
					<p class="text-red-800 font-medium">{actionMessage.text}</p>
				{:else}
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-5 w-5 text-blue-600"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
							clip-rule="evenodd"
						/>
					</svg>
					<p class="text-blue-800 font-medium">
						{actionMessage.text}
					</p>
				{/if}
			</div>
		</div>
	{/if}

	<!-- 선택 항목 액션 바 -->
	{#if selectedItems.length > 0}
		<div class="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 animate-slide-up">
			<div
				class="flex items-center gap-4 px-6 py-3 bg-gray-800 text-white rounded-full shadow-xl"
			>
				<span class="text-sm font-medium">
					{selectedItems.length}건 선택됨
				</span>
				<button
					type="button"
					class="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-full text-sm font-medium transition-colors"
					onclick={openBatchEstimate}
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-4 w-4"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M5 4v3H4a2 2 0 00-2 2v3a2 2 0 002 2h1v2a2 2 0 002 2h6a2 2 0 002-2v-2h1a2 2 0 002-2V9a2 2 0 00-2-2h-1V4a2 2 0 00-2-2H7a2 2 0 00-2 2zm8 0H7v3h6V4zm0 8H7v4h6v-4z"
							clip-rule="evenodd"
						/>
					</svg>
					견적서 출력
				</button>
				<button
					type="button"
					class="p-1 hover:bg-gray-700 rounded-full transition-colors"
					onclick={clearSelection}
					aria-label="선택 해제"
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-4 w-4"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
							clip-rule="evenodd"
						/>
					</svg>
				</button>
			</div>
		</div>
	{/if}

	<!-- 일괄 견적서 모달 -->
	{#if showBatchEstimate}
		<BatchEstimate items={selectedItems} onClose={closeBatchEstimate} />
	{/if}

	<!-- 계량확인서 모달 -->
	{#if certificateItem}
		<WeightCertificate
			item={certificateItem}
			onClose={closeCertificate}
			sequenceNumber={filteredItems.indexOf(certificateItem) + 1}
		/>
	{/if}
</div>

<style>
	@keyframes fade-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes slide-up {
		from {
			transform: translateY(10px);
			opacity: 0;
		}
		to {
			transform: translateY(0);
			opacity: 1;
		}
	}

	.animate-fade-in {
		animation: fade-in 0.2s ease-out;
	}

	.animate-slide-up {
		animation: slide-up 0.3s ease-out;
	}
</style>
