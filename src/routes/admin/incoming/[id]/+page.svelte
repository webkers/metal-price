<script>
	import { goto } from "$app/navigation";
	import { enhance } from "$app/forms";

	// 서버에서 전달받은 데이터
	let { data } = $props();
	let item = $state(data.item);
	let items = $state(data.items || []);
	let prices = $state(data.prices || []);

	// 거래 유형 관련
	let transactionType = $derived(item.transaction_type || "incoming");
	let isOutgoing = $derived(transactionType === "outgoing");
	let typeLabel = $derived(isOutgoing ? "출고" : "입고");
	let typeEmoji = $derived(isOutgoing ? "📤" : "📥");
	let themeColor = $derived(isOutgoing ? "orange" : "green");

	// 폼 상태 관리 (상탃 관리 기능 지원 - null 처리)
	let incomingDate = $state(item.incoming_date);
	let itemName = $state(item.item_name || "");
	let selectedItemId = $state(item.item_id || null);
	let weightKg = $state(item.weight_kg?.toString() || "");
	let deductionKg = $state((item.deduction_kg || 0).toString());
	let unitPrice = $state(item.unit_price?.toString() || "");
	let notes = $state(item.notes || "");
	let vendorName = $state(item.vendor_name || "");
	let vehicleNumber = $state(item.vehicle_number || "");
	let currentStatus = $state(item.status || "pending");

	// 차량 무게 상태
	let weight1 = $state(item.vehicle_weight_in?.toString() || "");
	let weight2 = $state(item.vehicle_weight_out?.toString() || "");
	let isManualWeight = $state(false);

	// UI 상태
	let isSubmitting = $state(false);
	let errors = $state({});
	let focusedField = $state("");
	let showDeleteConfirm = $state(false);
	let showItemDialog = $state(false);
	let hasChanges = $state(false);

	// 차량 무게 기반 중량 자동 계산
	$effect(() => {
		if (weight1 && weight2 && !isManualWeight) {
			const w1 = parseFloat(weight1) || 0;
			const w2 = parseFloat(weight2) || 0;
			const calculated = isOutgoing ? w2 - w1 : w1 - w2;

			if (calculated > 0) {
				weightKg = calculated.toFixed(2);
			}
		}
	});

	// 변경 감지
	$effect(() => {
		hasChanges =
			incomingDate !== item.incoming_date ||
			itemName !== (item.item_name || "") ||
			selectedItemId !== (item.item_id || null) ||
			weightKg !== (item.weight_kg?.toString() || "") ||
			deductionKg !== (item.deduction_kg || 0).toString() ||
			unitPrice !== (item.unit_price?.toString() || "") ||
			notes !== (item.notes || "") ||
			vendorName !== (item.vendor_name || "") ||
			vehicleNumber !== (item.vehicle_number || "") ||
			weight1 !== (item.vehicle_weight_in?.toString() || "") ||
			weight2 !== (item.vehicle_weight_out?.toString() || "");
	});

	// 수동 중량 입력 감지
	function handleWeightManualInput() {
		isManualWeight = true;
	}

	// 차량 무게 초기화
	function resetVehicleWeights() {
		weight1 = "";
		weight2 = "";
		isManualWeight = false;
	}

	function openItemDialog() {
		showItemDialog = true;
	}
	function closeItemDialog() {
		showItemDialog = false;
	}
	function selectItem(it) {
		selectedItemId = it.id;
		itemName = it.item_name;
		closeItemDialog();
	}

	// 실중량 계산 (총 중량 - 감량)
	let netWeightKg = $derived(() => {
		const weight = parseFloat(weightKg) || 0;
		const deduction = parseFloat(deductionKg) || 0;
		return Math.max(0, weight - deduction);
	});

	// 총 금액 계산 (실중량 × 단가)
	let totalPrice = $derived(() => {
		const price = parseFloat(unitPrice) || 0;
		return Math.round(netWeightKg() * price);
	});

	// 원본 총 금액
	let originalTotalPrice = item.total_price;

	// 필수 정보 완성도 확인 (상태 미리보기용)
	let isComplete = $derived(() => {
		const itemNameStr = String(itemName || "").trim();
		const weightKgStr = String(weightKg || "").trim();
		const unitPriceStr = String(unitPrice || "").trim();

		const hasItemName = itemNameStr.length >= 2;
		const hasWeight =
			weightKgStr !== "" &&
			!isNaN(parseFloat(weightKgStr)) &&
			parseFloat(weightKgStr) > 0;
		const hasPrice =
			unitPriceStr !== "" &&
			!isNaN(parseFloat(unitPriceStr)) &&
			parseFloat(unitPriceStr) >= 0;
		return hasItemName && hasWeight && hasPrice;
	});

	// 폼 검증 (날짜만 필수, 나머지는 유효성 검사만)
	function validateForm() {
		const newErrors = {};

		// 날짜는 필수
		if (!incomingDate) {
			newErrors.incomingDate = `${typeLabel}일을 선택해주세요.`;
		}

		// 상품명이 입력된 경우 길이 검증
		const itemNameStr = String(itemName || "").trim();
		if (itemNameStr && itemNameStr.length < 2) {
			newErrors.itemName = "상품명은 2자 이상이어야 합니다.";
		}

		// 중량이 입력된 경우에만 검증
		const weightKgStr = String(weightKg || "").trim();
		const weight = parseFloat(weightKgStr);
		if (weightKgStr !== "") {
			if (isNaN(weight) || weight <= 0) {
				newErrors.weightKg = "중량은 0보다 큰 값이어야 합니다.";
			} else if (weight > 100000) {
				newErrors.weightKg = "중량은 100,000kg 이하여야 합니다.";
			}
		}

		// 감량 검증 (감량이 입력된 경우)
		const deduction = parseFloat(deductionKg) || 0;
		if (deduction < 0) {
			newErrors.deductionKg = "감량은 0 이상이어야 합니다.";
		} else if (deduction > 100000) {
			newErrors.deductionKg = "감량은 100,000kg 이하여야 합니다.";
		} else if (weight > 0 && deduction >= weight) {
			newErrors.deductionKg = "감량은 총 중량보다 작아야 합니다.";
		}

		// 단가가 입력된 경우에만 검증
		const unitPriceStr = String(unitPrice || "").trim();
		const price = parseFloat(unitPriceStr);
		if (unitPriceStr !== "") {
			if (isNaN(price) || price < 0) {
				newErrors.unitPrice = "단가는 0 이상이어야 합니다.";
			} else if (price > 10000000) {
				newErrors.unitPrice = "단가는 10,000,000원 이하여야 합니다.";
			}
		}

		errors = newErrors;
		return Object.keys(newErrors).length === 0;
	}

	// 실시간 검증
	function validateField(fieldName) {
		const newErrors = { ...errors };
		delete newErrors[fieldName];

		switch (fieldName) {
			case "itemName":
				if (itemName.trim() && itemName.trim().length < 2) {
					newErrors.itemName = "상품명은 2자 이상이어야 합니다.";
				}
				break;
			case "weightKg":
				const weight = parseFloat(weightKg);
				if (weightKg && (isNaN(weight) || weight <= 0)) {
					newErrors.weightKg = "중량은 0보다 큰 값이어야 합니다.";
				} else if (weight > 100000) {
					newErrors.weightKg = "중량은 100,000kg 이하여야 합니다.";
				}
				// 중량 변경 시 감량 검증도 다시 실행
				const deductionForWeight = parseFloat(deductionKg) || 0;
				if (deductionForWeight >= weight && weight > 0) {
					newErrors.deductionKg = "감량은 총 중량보다 작아야 합니다.";
				}
				break;
			case "deductionKg":
				const deduction = parseFloat(deductionKg) || 0;
				const weightForDeduction = parseFloat(weightKg) || 0;
				if (deduction < 0) {
					newErrors.deductionKg = "감량은 0 이상이어야 합니다.";
				} else if (deduction > 100000) {
					newErrors.deductionKg = "감량은 100,000kg 이하여야 합니다.";
				} else if (
					deduction >= weightForDeduction &&
					weightForDeduction > 0
				) {
					newErrors.deductionKg = "감량은 총 중량보다 작아야 합니다.";
				}
				break;
			case "unitPrice":
				const price = parseFloat(unitPrice);
				if (unitPrice && (isNaN(price) || price < 0)) {
					newErrors.unitPrice = "단가는 0 이상이어야 합니다.";
				} else if (price > 10000000) {
					newErrors.unitPrice =
						"단가는 10,000,000원 이하여야 합니다.";
				}
				break;
		}

		errors = newErrors;
	}

	import { auth } from "$lib/stores/auth";

	// 폼 제출
	async function handleSubmit() {
		if (!validateForm()) {
			// 첫 번째 에러 필드로 포커스
			const firstError = Object.keys(errors)[0];
			if (firstError) {
				document.getElementById(firstError)?.focus();
			}
			return;
		}

		if (!hasChanges) {
			errors.submit = "변경된 내용이 없습니다.";
			return;
		}

		isSubmitting = true;
		delete errors.submit;

		try {
			const formData = new FormData();
			formData.append("incoming_date", incomingDate);
			// 빈 값도 명시적으로 전송하여 서버에서 null 처리할 수 있도록 함
			formData.append("item_name", itemName.trim());
			if (selectedItemId) {
				formData.append("item_id", selectedItemId);
			}
			// 빈 값은 빈 문자열로 명시적 전송 (null/undefined/"null" 방지)
			const weightKgValue = (weightKg !== null && weightKg !== undefined && String(weightKg).trim() !== "")
				? String(weightKg) : "";
			const unitPriceValue = (unitPrice !== null && unitPrice !== undefined && String(unitPrice).trim() !== "")
				? String(unitPrice) : "";
			formData.append("weight_kg", weightKgValue);
			formData.append("deduction_kg", deductionKg || "0");
			formData.append("unit_price", unitPriceValue);

			console.log("🔵 [CLIENT] 전송 데이터:", { weightKg, weightKgValue, unitPrice, unitPriceValue });
			// notes, vendor_name, vehicle_number 전송 (빈 값이면 서버에서 null 처리)
			formData.append("notes", notes.trim());
			formData.append("vendor_name", vendorName.trim());
			formData.append("vehicle_number", vehicleNumber.trim());
			// 차량 무게 전송 (숫자 또는 문자열 모두 처리)
			if (weight1 !== "" && weight1 !== null && weight1 !== undefined) {
				formData.append("vehicle_weight_in", weight1.toString());
			}
			if (weight2 !== "" && weight2 !== null && weight2 !== undefined) {
				formData.append("vehicle_weight_out", weight2.toString());
			}

			const response = await fetch("?/update", {
				method: "POST",
				body: formData,
				headers: {
					"x-sveltekit-action": "true",
				},
			});

			const result = await response.json();
			console.log("🔵 [CLIENT] 서버 응답:", result);

			// SvelteKit form action 응답 처리
			if (result.type === "redirect") {
				// 리다이렉트 성공 - 목록 페이지로 이동
				await goto(result.location || "/admin/incoming");
			} else if (result.type === "success") {
				// 성공 시 목록 페이지로 이동
				await goto("/admin/incoming");
			} else if (result.type === "failure") {
				// result.data가 문자열일 경우 파싱 시도
				let errorData = result.data;
				if (typeof errorData === "string") {
					try {
						errorData = JSON.parse(errorData);
					} catch {
						// 파싱 실패 시 그대로 사용
					}
				}
				const errorMsg =
					errorData?.error ||
					(typeof errorData === "string" ? errorData : null) ||
					"거래 기록 수정에 실패했습니다.";
				errors.submit = errorMsg;
				console.log("❌ [CLIENT] 에러:", errorMsg, errorData);
			} else {
				errors.submit = "거래 기록 수정에 실패했습니다.";
			}
		} catch (error) {
			console.error("거래 기록 수정 실패:", error);
			errors.submit = "서버 오류가 발생했습니다.";
		} finally {
			isSubmitting = false;
		}
	}

	// 삭제 처리
	async function handleDelete() {
		isSubmitting = true;

		try {
			const formData = new FormData();
			const response = await fetch("?/delete", {
				method: "POST",
				body: formData,
				headers: {
					"x-sveltekit-action": "true",
				},
			});

			const result = await response.json();

			// SvelteKit form action 응답 처리
			if (result.type === "redirect") {
				// 리다이렉트 성공 - 목록 페이지로 이동
				await goto(result.location || "/admin/incoming");
			} else if (result.type === "success") {
				// 성공 시 목록 페이지로 이동
				await goto("/admin/incoming");
			} else if (result.type === "failure") {
				errors.submit =
					result.data?.error || "거래 기록 삭제에 실패했습니다.";
			} else {
				errors.submit = "거래 기록 삭제에 실패했습니다.";
			}
		} catch (error) {
			console.error("거래 기록 삭제 실패:", error);
			errors.submit = "서버 오류가 발생했습니다.";
		} finally {
			isSubmitting = false;
			showDeleteConfirm = false;
		}
	}

	function formatPrice(price) {
		return new Intl.NumberFormat("ko-KR", {
			style: "currency",
			currency: "KRW",
			minimumFractionDigits: 0,
		}).format(price || 0);
	}

	function formatDate(dateString) {
		const date = new Date(dateString);
		return new Intl.DateTimeFormat("ko-KR", {
			year: "numeric",
			month: "long",
			day: "numeric",
			hour: "2-digit",
			minute: "2-digit",
		}).format(date);
	}

	// 키보드 단축키
	function handleKeydown(event) {
		// ESC로 삭제 모달 닫기
		if (event.key === "Escape" && showDeleteConfirm) {
			showDeleteConfirm = false;
		}
		// Ctrl/Cmd + S로 저장
		if ((event.ctrlKey || event.metaKey) && event.key === "s") {
			event.preventDefault();
			handleSubmit();
		}
	}

	// 변경 사항 버리기 확인
	function handleCancel() {
		if (hasChanges) {
			if (
				confirm(
					"변경 사항이 저장되지 않았습니다. 정말 취소하시겠습니까?",
				)
			) {
				goto("/admin/incoming");
			}
		} else {
			goto("/admin/incoming");
		}
	}
</script>

<svelte:head>
	<title>{typeLabel} 수정: {itemName} - Metal Price Admin</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<div class="max-w-4xl">
	<!-- Header -->
	<div
		class="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8"
	>
		<div>
			<div class="flex items-center gap-3 mb-2">
				<h1 class="text-2xl font-bold notion-text-primary">
					✏️ {typeLabel} 기록 수정
				</h1>
				<span
					class="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium {isOutgoing
						? 'bg-orange-100 text-orange-800'
						: 'bg-green-100 text-green-800'}"
				>
					{typeEmoji}
					{typeLabel}
				</span>
			</div>
			<p class="notion-text-secondary">
				{typeLabel} 내역 정보를 수정하세요.
			</p>
		</div>
		<div class="flex gap-2">
			<button
				type="button"
				class="px-4 py-2 text-sm border border-red-200 text-red-600 hover:bg-red-50 rounded-md transition-colors flex items-center gap-2"
				onclick={() => (showDeleteConfirm = true)}
				disabled={isSubmitting}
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
			<button
				type="button"
				class="notion-button-secondary flex items-center gap-2"
				onclick={handleCancel}
			>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					class="h-5 w-5"
					viewBox="0 0 20 20"
					fill="currentColor"
				>
					<path
						fill-rule="evenodd"
						d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z"
						clip-rule="evenodd"
					/>
				</svg>
				<span>목록으로</span>
			</button>
		</div>
	</div>

	<!-- 변경 상태 표시 -->
	{#if hasChanges}
		<div class="notion-card bg-yellow-50 border-yellow-200 mb-6">
			<div class="flex items-center gap-3">
				<svg
					xmlns="http://www.w3.org/2000/svg"
					class="h-5 w-5 text-yellow-600"
					viewBox="0 0 20 20"
					fill="currentColor"
				>
					<path
						fill-rule="evenodd"
						d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
						clip-rule="evenodd"
					/>
				</svg>
				<div>
					<p class="text-yellow-800 font-medium">
						변경사항이 있습니다.
					</p>
					<p class="text-yellow-700 text-sm">
						변경 내용을 저장하려면 '변경사항 저장' 버튼을
						클릭하세요.
					</p>
				</div>
			</div>
		</div>
	{/if}

	<!-- 수정 폼 -->
	<form
		onsubmit={(e) => {
			e.preventDefault();
			handleSubmit();
		}}
		class="space-y-6"
	>
		<!-- 기본 정보 섹션 -->
		<div
			class="notion-card {isOutgoing
				? 'border-l-4 border-orange-400'
				: 'border-l-4 border-green-400'}"
		>
			<div class="flex items-center justify-between mb-6">
				<svg
					xmlns="http://www.w3.org/2000/svg"
					class="h-6 w-6 {isOutgoing
						? 'text-orange-600'
						: 'text-green-600'}"
					viewBox="0 0 20 20"
					fill="currentColor"
				>
					<path d="M9 2a1 1 0 000 2h2a1 1 0 100-2H9z" />
					<path
						fill-rule="evenodd"
						d="M4 5a2 2 0 012-2 3 3 0 003 3h2a3 3 0 003-3 2 2 0 012 2v11a2 2 0 01-2 2H6a2 2 0 01-2-2V5zm3 4a1 1 0 000 2h.01a1 1 0 100-2H7zm3 0a1 1 0 000 2h3a1 1 0 100-2h-3zm-3 4a1 1 0 100 2h.01a1 1 0 100-2H7zm3 0a1 1 0 100 2h3a1 1 0 100-2h-3z"
						clip-rule="evenodd"
					/>
				</svg>
				<h2 class="text-lg font-semibold notion-text-primary">
					{typeLabel} 정보
				</h2>
				<button
					type="button"
					class="notion-button-secondary"
					onclick={openItemDialog}>상품 변경</button
				>
			</div>
			<!-- 상품 변경 Dialog -->
			{#if showItemDialog}
				<div
					class="modal modal-open"
					role="dialog"
					tabindex="-1"
					aria-modal="true"
				>
					<div class="modal-box max-w-3xl" role="document">
						<div class="flex items-center justify-between mb-4">
							<h3
								class="text-lg font-semibold notion-text-primary"
							>
								상품 선택
							</h3>
							<button
								type="button"
								class="btn btn-sm btn-circle btn-ghost"
								onclick={closeItemDialog}>✕</button
							>
						</div>

						<div class="space-y-2 max-h-96 overflow-y-auto">
							{#if items.length > 0}
								{#each items as it}
									<button
										type="button"
										class="w-full text-left p-3 border-2 notion-border rounded-lg hover:border-green-500 hover:bg-green-50 transition-all"
										onclick={() => selectItem(it)}
									>
										<div
											class="flex items-center justify-between"
										>
											<div
												class="font-medium notion-text-primary"
											>
												{it.item_name}
											</div>
											{#if selectedItemId === it.id}
												<span
													class="text-green-600 text-sm"
													>선택됨</span
												>
											{/if}
										</div>
										{#if it.description}
											<div
												class="text-sm notion-text-tertiary mt-1"
											>
												{it.description}
											</div>
										{/if}
									</button>
								{/each}
							{:else}
								<div
									class="text-center py-8 notion-text-tertiary"
								>
									활성 상품이 없습니다.
								</div>
							{/if}
						</div>

						<div class="modal-action">
							<button
								type="button"
								class="btn"
								onclick={closeItemDialog}>닫기</button
							>
						</div>
					</div>
					<button
						type="button"
						class="modal-backdrop"
						onclick={closeItemDialog}
						aria-label="닫기"
						onkeydown={(e) => {
							if (e.key === "Enter" || e.key === " ") {
								e.preventDefault();
								closeItemDialog();
							}
						}}
					></button>
				</div>
			{/if}

			<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
				<!-- 거래일 -->
				<div>
					<label
						for="incomingDate"
						class="block text-sm font-medium notion-text-secondary mb-2"
					>
						{typeLabel}일
						<span class="text-red-500" aria-label="필수">*</span>
					</label>
					<div class="relative">
						<div
							class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-5 w-5"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									fill-rule="evenodd"
									d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z"
									clip-rule="evenodd"
								/>
							</svg>
						</div>
						<input
							type="date"
							id="incomingDate"
							bind:value={incomingDate}
							onfocus={() => (focusedField = "incomingDate")}
							onblur={() => (focusedField = "")}
							class="w-full pl-10 pr-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 transition-all"
							class:border-red-500={errors.incomingDate}
							class:ring-2={focusedField === "incomingDate"}
							class:ring-green-200={focusedField ===
								"incomingDate"}
							required
							aria-required="true"
							aria-invalid={!!errors.incomingDate}
						/>
					</div>
					{#if errors.incomingDate}
						<p
							class="mt-1.5 text-sm text-red-600 flex items-center gap-1"
							role="alert"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-4 w-4"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									fill-rule="evenodd"
									d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
									clip-rule="evenodd"
								/>
							</svg>
							{errors.incomingDate}
						</p>
					{/if}
				</div>

				<!-- 상품명 -->
				<div>
					<label
						for="itemName"
						class="block text-sm font-medium notion-text-secondary mb-2"
					>
						상품명
					</label>
					<div class="relative">
						<div
							class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-5 w-5"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									fill-rule="evenodd"
									d="M4 4a2 2 0 012-2h4.586A2 2 0 0112 2.586L15.414 6A2 2 0 0116 7.414V16a2 2 0 01-2 2H6a2 2 0 01-2-2V4z"
									clip-rule="evenodd"
								/>
							</svg>
						</div>
						<input
							type="text"
							id="itemName"
							bind:value={itemName}
							oninput={() => validateField("itemName")}
							onfocus={() => (focusedField = "itemName")}
							onblur={() => (focusedField = "")}
							placeholder="예: 폐전선 (소형)"
							class="w-full pl-10 pr-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 transition-all"
							class:border-red-500={errors.itemName}
							class:ring-2={focusedField === "itemName"}
							class:ring-green-200={focusedField === "itemName"}
							aria-invalid={!!errors.itemName}
						/>
					</div>
					{#if errors.itemName}
						<p
							class="mt-1.5 text-sm text-red-600 flex items-center gap-1"
							role="alert"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-4 w-4"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									fill-rule="evenodd"
									d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
									clip-rule="evenodd"
								/>
							</svg>
							{errors.itemName}
						</p>
					{/if}
				</div>

				<!-- 거래처 -->
				<div>
					<label
						for="vendorName"
						class="block text-sm font-medium notion-text-secondary mb-2"
					>
						거래처 (선택)
					</label>
					<input
						type="text"
						id="vendorName"
						list="vendor-options"
						bind:value={vendorName}
						placeholder="예: 00자원, 00상사"
						class="w-full px-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 transition-all"
					/>
					<datalist id="vendor-options">
						{#if data.vendorNames}
							{#each data.vendorNames as name}
								<option value={name}></option>
							{/each}
						{/if}
					</datalist>
				</div>

				<!-- 중량 -->
				<div>
					<label
						for="weightKg"
						class="block text-sm font-medium notion-text-secondary mb-2"
					>
						중량 (kg)
					</label>
					<div class="relative">
						<div
							class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-5 w-5"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									d="M2 11a1 1 0 011-1h2a1 1 0 011 1v5a1 1 0 01-1 1H3a1 1 0 01-1-1v-5zM8 7a1 1 0 011-1h2a1 1 0 011 1v9a1 1 0 01-1 1H9a1 1 0 01-1-1V7zM14 4a1 1 0 011-1h2a1 1 0 011 1v12a1 1 0 01-1 1h-2a1 1 0 01-1-1V4z"
								/>
							</svg>
						</div>
						<input
							type="number"
							id="weightKg"
							bind:value={weightKg}
							oninput={() => {
								validateField("weightKg");
								handleWeightManualInput();
							}}
							onfocus={() => (focusedField = "weightKg")}
							onblur={() => (focusedField = "")}
							step="0.01"
							placeholder="0.00"
							class="w-full pl-10 pr-14 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 transition-all"
							class:border-red-500={errors.weightKg}
							class:ring-2={focusedField === "weightKg"}
							class:ring-green-200={focusedField === "weightKg" &&
								!isOutgoing}
							class:ring-orange-200={focusedField ===
								"weightKg" && isOutgoing}
							class:bg-green-50={!isManualWeight &&
								weight1 &&
								weight2 &&
								!isOutgoing}
							class:bg-orange-50={!isManualWeight &&
								weight1 &&
								weight2 &&
								isOutgoing}
							aria-invalid={!!errors.weightKg}
						/>
						<span
							class="absolute right-3 top-1/2 -translate-y-1/2 notion-text-tertiary text-sm font-medium pointer-events-none"
							>kg</span
						>
					</div>
					{#if errors.weightKg}
						<p
							class="mt-1.5 text-sm text-red-600 flex items-center gap-1"
							role="alert"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-4 w-4"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									fill-rule="evenodd"
									d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
									clip-rule="evenodd"
								/>
							</svg>
							{errors.weightKg}
						</p>
					{/if}
				</div>

				<!-- 감량 -->
				<div>
					<label
						for="deductionKg"
						class="block text-sm font-medium notion-text-secondary mb-2"
					>
						감량 (kg)
					</label>
					<div class="relative">
						<div
							class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-5 w-5"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									fill-rule="evenodd"
									d="M3 10a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z"
									clip-rule="evenodd"
								/>
							</svg>
						</div>
						<input
							type="number"
							id="deductionKg"
							bind:value={deductionKg}
							oninput={() => validateField("deductionKg")}
							onfocus={() => (focusedField = "deductionKg")}
							onblur={() => (focusedField = "")}
							min="0"
							step="0.01"
							placeholder="0.00"
							class="w-full pl-10 pr-14 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 transition-all"
							class:border-red-500={errors.deductionKg}
							class:ring-2={focusedField === "deductionKg"}
							class:ring-green-200={focusedField ===
								"deductionKg"}
							aria-describedby="deductionKg-hint"
							aria-invalid={!!errors.deductionKg}
						/>
						<span
							class="absolute right-3 top-1/2 -translate-y-1/2 notion-text-tertiary text-sm font-medium pointer-events-none"
							>kg</span
						>
					</div>
					{#if errors.deductionKg}
						<p
							class="mt-1.5 text-sm text-red-600 flex items-center gap-1"
							role="alert"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-4 w-4"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									fill-rule="evenodd"
									d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
									clip-rule="evenodd"
								/>
							</svg>
							{errors.deductionKg}
						</p>
					{:else}
						<p
							id="deductionKg-hint"
							class="mt-1.5 text-sm notion-text-tertiary"
						>
							불순물, 물기, 포장재 무게 등 (선택사항, 기본값 0)
						</p>
					{/if}
				</div>

				<!-- 단가 -->
				<div>
					<label
						for="unitPrice"
						class="block text-sm font-medium notion-text-secondary mb-2"
					>
						단가 (원/kg)
					</label>
					<div class="relative">
						<div
							class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-5 w-5"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									d="M8.433 7.418c.155-.103.346-.196.567-.267v1.698a2.305 2.305 0 01-.567-.267C8.07 8.34 8 8.114 8 8c0-.114.07-.34.433-.582zM11 12.849v-1.698c.22.071.412.164.567.267.364.243.433.468.433.582 0 .114-.07.34-.433.582a2.305 2.305 0 01-.567.267z"
								/>
								<path
									fill-rule="evenodd"
									d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-13a1 1 0 10-2 0v.092a4.535 4.535 0 00-1.676.662C6.602 6.234 6 7.009 6 8c0 .99.602 1.765 1.324 2.246.48.32 1.054.545 1.676.662v1.941c-.391-.127-.68-.317-.843-.504a1 1 0 10-1.51 1.31c.562.649 1.413 1.076 2.353 1.253V15a1 1 0 102 0v-.092a4.535 4.535 0 001.676-.662C13.398 13.766 14 12.991 14 12c0-.99-.602-1.765-1.324-2.246A4.535 4.535 0 0011 9.092V7.151c.391.127.68.317.843.504a1 1 0 101.511-1.31c-.563-.649-1.413-1.076-2.354-1.253V5z"
									clip-rule="evenodd"
								/>
							</svg>
						</div>

						<input
							type="number"
							id="unitPrice"
							bind:value={unitPrice}
							oninput={() => validateField("unitPrice")}
							onfocus={() => (focusedField = "unitPrice")}
							onblur={() => (focusedField = "")}
							min="0"
							step="1"
							placeholder="0"
							class="w-full pl-10 pr-20 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 transition-all"
							class:border-red-500={errors.unitPrice}
							class:ring-2={focusedField === "unitPrice"}
							class:ring-green-200={focusedField === "unitPrice"}
							aria-invalid={!!errors.unitPrice}
						/>
						<span
							class="absolute right-3 top-1/2 -translate-y-1/2 notion-text-tertiary text-sm font-medium pointer-events-none"
							>원/kg</span
						>
					</div>
					{#if errors.unitPrice}
						<p
							class="mt-1.5 text-sm text-red-600 flex items-center gap-1"
							role="alert"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-4 w-4"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									fill-rule="evenodd"
									d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
									clip-rule="evenodd"
								/>
							</svg>
							{errors.unitPrice}
						</p>
					{/if}
				</div>

				<!-- 차량번호 -->
				<div>
					<label
						for="vehicleNumber"
						class="block text-sm font-medium notion-text-secondary mb-2"
					>
						차량번호
					</label>
					<div class="relative">
						<input
							type="text"
							id="vehicleNumber"
							bind:value={vehicleNumber}
							onfocus={() => (focusedField = "vehicleNumber")}
							onblur={() => (focusedField = "")}
							placeholder="예: 12가 3456"
							maxlength="20"
							class="w-full px-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 transition-all"
							class:ring-2={focusedField === "vehicleNumber"}
							class:ring-green-200={focusedField === "vehicleNumber"}
						/>
					</div>
				</div>

				<!-- 기타사항 -->
				<div class="lg:col-span-2">
					<label
						for="notes"
						class="block text-sm font-medium notion-text-secondary mb-2"
					>
						기타사항
					</label>
					<div class="relative">
						<textarea
							id="notes"
							bind:value={notes}
							onfocus={() => (focusedField = "notes")}
							onblur={() => (focusedField = "")}
							placeholder="추가 메모나 특이사항을 입력하세요 (선택사항)"
							rows="3"
							class="w-full px-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-green-500 resize-none transition-all"
							class:ring-2={focusedField === "notes"}
							class:ring-green-200={focusedField === "notes"}
						></textarea>
					</div>
				</div>
			</div>
		</div>

		<!-- 차량 무게 계산 섹션 -->
		<div
			class="notion-card {isOutgoing
				? 'bg-orange-50 border-orange-200'
				: 'bg-blue-50 border-blue-200'}"
		>
			<div class="flex items-center justify-between mb-4">
				<div class="flex items-center gap-2">
					<span class="text-2xl">🚛</span>
					<h3 class="text-lg font-semibold notion-text-primary">
						차량 무게 기반 계산
					</h3>
				</div>
				{#if weight1 || weight2}
					<button
						type="button"
						onclick={resetVehicleWeights}
						class="px-3 py-1.5 text-sm {isOutgoing
							? 'text-orange-600 hover:bg-orange-100'
							: 'text-blue-600 hover:bg-blue-100'} rounded-md transition-colors flex items-center gap-1"
					>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							class="h-4 w-4"
							viewBox="0 0 20 20"
							fill="currentColor"
						>
							<path
								fill-rule="evenodd"
								d="M4 2a1 1 0 011 1v2.101a7.002 7.002 0 0111.601 2.566 1 1 0 11-1.885.666A5.002 5.002 0 005.999 7H9a1 1 0 010 2H4a1 1 0 01-1-1V3a1 1 0 011-1zm.008 9.057a1 1 0 011.276.61A5.002 5.002 0 0014.001 13H11a1 1 0 110-2h5a1 1 0 011 1v5a1 1 0 11-2 0v-2.101a7.002 7.002 0 01-11.601-2.566 1 1 0 01.61-1.276z"
								clip-rule="evenodd"
							/>
						</svg>
						초기화
					</button>
				{/if}
			</div>

			<p class="text-sm notion-text-secondary mb-4">
				차량 계근대 측정값을 입력하면 중량이 자동으로 계산됩니다.
				(선택사항)
			</p>

			<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
				<!-- 입고 차량 무게 -->
				<div>
					<label
						for="weight1"
						class="block text-sm font-medium notion-text-secondary mb-2"
					>
						입고 차량 무게 (kg)
					</label>
					<div class="relative">
						<div
							class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
						>
							<span class="text-lg">⚖️</span>
						</div>
						<input
							type="number"
							id="weight1"
							bind:value={weight1}
							onfocus={() => (focusedField = "weight1")}
							onblur={() => (focusedField = "")}
							min="0"
							step="0.01"
							placeholder="0.00"
							class="w-full pl-10 pr-14 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 {isOutgoing
								? 'focus:ring-orange-500'
								: 'focus:ring-blue-500'} transition-all bg-white"
							class:ring-2={focusedField === "weight1"}
							class:ring-blue-200={focusedField === "weight1" &&
								!isOutgoing}
							class:ring-orange-200={focusedField === "weight1" &&
								isOutgoing}
							aria-describedby="weight1-hint"
						/>
						<span
							class="absolute right-3 top-1/2 -translate-y-1/2 notion-text-tertiary text-sm font-medium pointer-events-none"
							>kg</span
						>
					</div>
					<p
						id="weight1-hint"
						class="mt-1.5 text-sm notion-text-tertiary"
					>
						{isOutgoing
							? "빈 입고차량의 무게"
							: "고철을 실은 입고 차량의 무게"}
					</p>
				</div>

				<!-- 출고 차량 무게 -->
				<div>
					<label
						for="weight2"
						class="block text-sm font-medium notion-text-secondary mb-2"
					>
						출고 차량 무게 (kg)
					</label>
					<div class="relative">
						<div
							class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
						>
							<span class="text-lg">⚖️</span>
						</div>
						<input
							type="number"
							id="weight2"
							bind:value={weight2}
							onfocus={() => (focusedField = "weight2")}
							onblur={() => (focusedField = "")}
							min="0"
							step="0.01"
							placeholder="0.00"
							class="w-full pl-10 pr-14 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 {isOutgoing
								? 'focus:ring-orange-500'
								: 'focus:ring-blue-500'} transition-all bg-white"
							class:ring-2={focusedField === "weight2"}
							class:ring-blue-200={focusedField === "weight2" &&
								!isOutgoing}
							class:ring-orange-200={focusedField === "weight2" &&
								isOutgoing}
							aria-describedby="weight2-hint"
						/>
						<span
							class="absolute right-3 top-1/2 -translate-y-1/2 notion-text-tertiary text-sm font-medium pointer-events-none"
							>kg</span
						>
					</div>
					<p
						id="weight2-hint"
						class="mt-1.5 text-sm notion-text-tertiary"
					>
						{isOutgoing
							? "고철을 실은 출고 차량의 무게"
							: "빈 출고 차량의 무게"}
					</p>
				</div>
			</div>

			<!-- 계산 미리보기 -->
			{#if weight1 && weight2}
				<div
					class="mt-4 p-4 bg-white rounded-lg border-2 {isOutgoing
						? 'border-orange-300'
						: 'border-blue-300'} shadow-sm"
				>
					<div class="flex items-center gap-2 mb-2">
						<svg
							xmlns="http://www.w3.org/2000/svg"
							class="h-5 w-5 {isOutgoing
								? 'text-orange-600'
								: 'text-blue-600'}"
							viewBox="0 0 20 20"
							fill="currentColor"
						>
							<path
								fill-rule="evenodd"
								d="M6 2a2 2 0 00-2 2v12a2 2 0 002 2h8a2 2 0 002-2V7.414A2 2 0 0015.414 6L12 2.586A2 2 0 0010.586 2H6zm5 6a1 1 0 10-2 0v3.586l-1.293-1.293a1 1 0 10-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 11.586V8z"
								clip-rule="evenodd"
							/>
						</svg>
						<span
							class="text-sm font-semibold {isOutgoing
								? 'text-orange-900'
								: 'text-blue-900'}"
							>{typeLabel} 중량 계산 결과</span
						>
					</div>
					<div class="text-center py-3">
						<div
							class="text-sm {isOutgoing
								? 'text-orange-700'
								: 'text-blue-700'} mb-2 font-mono"
						>
							{#if isOutgoing}
								{parseFloat(weight2).toLocaleString("ko-KR", {
									minimumFractionDigits: 2,
									maximumFractionDigits: 2,
								})} kg - {parseFloat(weight1).toLocaleString(
									"ko-KR",
									{
										minimumFractionDigits: 2,
										maximumFractionDigits: 2,
									},
								)} kg =
								<span class="font-bold text-orange-900"
									>{(
										(parseFloat(weight2) || 0) -
										(parseFloat(weight1) || 0)
									).toLocaleString("ko-KR", {
										minimumFractionDigits: 2,
										maximumFractionDigits: 2,
									})} kg</span
								>
							{:else}
								{parseFloat(weight1).toLocaleString("ko-KR", {
									minimumFractionDigits: 2,
									maximumFractionDigits: 2,
								})} kg - {parseFloat(weight2).toLocaleString(
									"ko-KR",
									{
										minimumFractionDigits: 2,
										maximumFractionDigits: 2,
									},
								)} kg =
								<span class="font-bold text-blue-900"
									>{(
										(parseFloat(weight1) || 0) -
										(parseFloat(weight2) || 0)
									).toLocaleString("ko-KR", {
										minimumFractionDigits: 2,
										maximumFractionDigits: 2,
									})} kg</span
								>
							{/if}
						</div>
						{#if isOutgoing ? (parseFloat(weight2) || 0) - (parseFloat(weight1) || 0) <= 0 : (parseFloat(weight1) || 0) - (parseFloat(weight2) || 0) <= 0}
							<p
								class="text-xs text-red-600 flex items-center justify-center gap-1"
							>
								<svg
									xmlns="http://www.w3.org/2000/svg"
									class="h-4 w-4"
									viewBox="0 0 20 20"
									fill="currentColor"
								>
									<path
										fill-rule="evenodd"
										d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
										clip-rule="evenodd"
									/>
								</svg>
								{isOutgoing
									? "출고 차량 무게가 입고 차량 무게보다 커야 합니다."
									: "입고 차량 무게가 출고 차량 무게보다 커야 합니다."}
							</p>
						{/if}
					</div>
				</div>
			{/if}
		</div>

		<!-- 총 금액 비교 -->
		<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
			<!-- 원본 금액 -->
			<div class="notion-card bg-gray-50">
				<div class="flex items-center justify-between mb-2">
					<span class="text-sm font-medium notion-text-secondary"
						>원래 금액</span
					>
					<span class="text-xl font-bold notion-text-primary">
						{formatPrice(originalTotalPrice)}
					</span>
				</div>
				<p class="text-xs notion-text-tertiary">
					{#if item.deduction_kg && item.deduction_kg > 0}
						({item.weight_kg} - {item.deduction_kg}) kg × {formatPrice(
							item.unit_price,
						)}
					{:else}
						{item.weight_kg} kg × {formatPrice(item.unit_price)}
					{/if}
				</p>
			</div>

			<!-- 수정 후 금액 -->
			<div
				class="notion-card bg-gradient-to-br from-green-50 to-blue-50 border-green-200"
			>
				<div class="flex items-center justify-between mb-2">
					<span class="text-sm font-medium text-green-900"
						>수정 후 금액</span
					>
					<span class="text-xl font-bold text-green-900">
						{formatPrice(totalPrice())}
					</span>
				</div>
				<div class="text-xs text-green-700 space-y-1">
					{#if parseFloat(deductionKg) > 0}
						<p>총 중량: {weightKg || "0"} kg</p>
						<p>감량: - {deductionKg} kg</p>
						<p class="font-medium">
							실중량: {netWeightKg().toFixed(2)} kg × {formatPrice(
								parseFloat(unitPrice) || 0,
							)}
						</p>
					{:else}
						<p>
							{weightKg || "0"} kg × {formatPrice(
								parseFloat(unitPrice) || 0,
							)}
						</p>
					{/if}
				</div>
				{#if totalPrice() !== originalTotalPrice}
					<div class="mt-2 pt-2 border-t border-green-200">
						<p
							class="text-xs font-medium {totalPrice() >
							originalTotalPrice
								? 'text-green-700'
								: 'text-red-700'}"
						>
							{totalPrice() > originalTotalPrice ? "▲" : "▼"}
							{formatPrice(
								Math.abs(totalPrice() - originalTotalPrice),
							)}
						</p>
					</div>
				{/if}
			</div>
		</div>

		<!-- 수정 이력 -->
		<div class="notion-card bg-gray-50">
			<div class="flex items-center gap-2 mb-3">
				<svg
					xmlns="http://www.w3.org/2000/svg"
					class="h-5 w-5 text-gray-400"
					viewBox="0 0 20 20"
					fill="currentColor"
				>
					<path
						fill-rule="evenodd"
						d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z"
						clip-rule="evenodd"
					/>
				</svg>
				<h3 class="text-sm font-medium notion-text-secondary">
					수정 이력
				</h3>
			</div>
			<div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
				<div class="flex items-center gap-2">
					<span class="notion-text-tertiary">최초 등록일:</span>
					<span class="notion-text-primary font-medium"
						>{formatDate(item.created_at)}</span
					>
				</div>
				<div class="flex items-center gap-2">
					<span class="notion-text-tertiary">최종 수정일:</span>
					<span class="notion-text-primary font-medium"
						>{formatDate(item.updated_at)}</span
					>
				</div>
			</div>
		</div>

		<!-- 상태 미리보기 -->
		{#if !isComplete()}
			<div class="notion-card bg-yellow-50 border-yellow-200">
				<div class="flex items-start gap-3">
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-5 w-5 text-yellow-600 mt-0.5 flex-shrink-0"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z"
							clip-rule="evenodd"
						/>
					</svg>
					<div>
						<p class="text-yellow-800 font-medium">
							⏳ "대기중" 상태로 저장됩니다
						</p>
						<p class="text-yellow-700 text-sm mt-1">
							필수 정보(상품명, 중량, 단가)를 모두 입력하면 "완료"
							상태로 저장됩니다.
						</p>
					</div>
				</div>
			</div>
		{:else}
			<div
				class="notion-card {isOutgoing
					? 'bg-orange-50 border-orange-200'
					: 'bg-green-50 border-green-200'}"
			>
				<div class="flex items-start gap-3">
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-5 w-5 {isOutgoing
							? 'text-orange-600'
							: 'text-green-600'} mt-0.5 flex-shrink-0"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
							clip-rule="evenodd"
						/>
					</svg>
					<div>
						<p
							class="{isOutgoing
								? 'text-orange-800'
								: 'text-green-800'} font-medium"
						>
							✅ "완료" 상태로 저장됩니다
						</p>
						<p
							class="{isOutgoing
								? 'text-orange-700'
								: 'text-green-700'} text-sm mt-1"
						>
							모든 필수 정보가 입력되어 있습니다.
						</p>
					</div>
				</div>
			</div>
		{/if}

		<!-- 에러 메시지 -->
		{#if errors.submit}
			<div class="notion-card bg-red-50 border-red-200" role="alert">
				<div class="flex items-start gap-3">
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-5 w-5 text-red-600 mt-0.5"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
							clip-rule="evenodd"
						/>
					</svg>
					<div>
						<p class="text-red-800 font-medium">{errors.submit}</p>
						<p class="text-red-600 text-sm mt-1">
							다시 시도하거나 관리자에게 문의하세요.
						</p>
					</div>
				</div>
			</div>
		{/if}

		<!-- 액션 버튼 -->
		<div class="flex flex-col-reverse md:flex-row justify-end gap-3">
			<button
				type="button"
				class="w-full md:w-auto notion-button-secondary"
				onclick={handleCancel}
			>
				취소
			</button>
			<button
				type="submit"
				class="w-full md:w-auto notion-button"
				disabled={isSubmitting || !hasChanges}
			>
				{#if isSubmitting}
					<div class="flex items-center justify-center gap-2">
						<div
							class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"
						></div>
						<span>저장 중...</span>
					</div>
				{:else}
					<div class="flex items-center justify-center gap-2">
						{#if isComplete()}
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-5 w-5"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									d="M7.707 10.293a1 1 0 10-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 11.586V6h5a2 2 0 012 2v7a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2h5v5.586l-1.293-1.293zM9 4a1 1 0 012 0v2H9V4z"
								/>
							</svg>
							<span>변경사항 저장 (완료)</span>
						{:else}
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-5 w-5"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									fill-rule="evenodd"
									d="M10 18a8 8 0 100-16 8 8 0 000 16zm1-12a1 1 0 10-2 0v4a1 1 0 00.293.707l2.828 2.829a1 1 0 101.415-1.415L11 9.586V6z"
									clip-rule="evenodd"
								/>
							</svg>
							<span>변경사항 저장 (대기중)</span>
						{/if}
					</div>
				{/if}
			</button>
		</div>

		<!-- 키보드 단축키 힌트 -->
		<div class="notion-card bg-gray-50 border-gray-200">
			<div class="flex items-start gap-3">
				<svg
					xmlns="http://www.w3.org/2000/svg"
					class="h-5 w-5 text-gray-400 mt-0.5"
					viewBox="0 0 20 20"
					fill="currentColor"
				>
					<path
						fill-rule="evenodd"
						d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
						clip-rule="evenodd"
					/>
				</svg>
				<div class="text-sm notion-text-tertiary">
					<p class="font-medium mb-1">단축키 안내</p>
					<p>
						<kbd
							class="px-2 py-1 bg-white border border-gray-300 rounded text-xs"
							>Ctrl/Cmd + S</kbd
						> : 저장
					</p>
					<p>
						<kbd
							class="px-2 py-1 bg-white border border-gray-300 rounded text-xs"
							>ESC</kbd
						> : 삭제 모달 닫기
					</p>
				</div>
			</div>
		</div>
	</form>

	<!-- 삭제 확인 모달 -->
	{#if showDeleteConfirm}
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
				onclick={() => (showDeleteConfirm = false)}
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
							{typeLabel} 기록 삭제
						</h3>
						<p class="notion-text-secondary mb-6">
							정말로 "<span class="font-medium">{itemName}</span>" {typeLabel}
							기록을 삭제하시겠습니까?
							<span class="text-red-600 font-medium"
								>이 작업은 되돌릴 수 없습니다.</span
							>
						</p>
						<div class="flex justify-end gap-3">
							<button
								type="button"
								class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded-md transition-colors"
								onclick={() => (showDeleteConfirm = false)}
							>
								취소
							</button>
							<button
								type="button"
								class="px-4 py-2 text-sm bg-red-600 text-white hover:bg-red-700 rounded-md transition-colors flex items-center gap-2"
								onclick={handleDelete}
								disabled={isSubmitting}
							>
								{#if isSubmitting}
									<div
										class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"
									></div>
								{:else}
									<svg
										xmlns="http://www.w3.org/2000/svg"
										class="h-4 w-4"
										viewBox="0 0 20  20"
										fill="currentColor"
									>
										<path
											fill-rule="evenodd"
											d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z"
											clip-rule="evenodd"
										/>
									</svg>
								{/if}
								<span>삭제</span>
							</button>
						</div>
					</div>
				</div>
			</div>
		</div>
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
