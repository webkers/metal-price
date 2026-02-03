<script>
	import { goto } from "$app/navigation";

	// 서버에서 전달받은 데이터
	let { data } = $props();

	// 거래 유형 (incoming: 입고, outgoing: 출고)
	let transactionType = $state(data.transactionType || "incoming");

	// 거래 유형에 따른 동적 레이블/색상
	let isOutgoing = $derived(transactionType === "outgoing");
	let typeLabel = $derived(isOutgoing ? "출고" : "입고");
	let typeEmoji = $derived(isOutgoing ? "📤" : "📥");
	let themeColor = $derived(isOutgoing ? "orange" : "green");

	// 폼 상태 관리
	let incomingDate = $state(new Date().toISOString().split("T")[0]); // 오늘 날짜
	let itemName = $state("");
	let weightKg = $state("");
	let deductionKg = $state(""); // 감량 (선택)
	let unitPrice = $state("");
	let notes = $state("");
	let vendorName = $state(""); // 거래처명(선택)
	let vehicleNumber = $state(""); // 차량번호(선택)

	// 차량 무게 상태
	let weight1 = $state(""); // 입고 차량 무게
	let weight2 = $state(""); // 출고 차량 무게
	let isManualWeight = $state(false); // 수동 입력 모드 여부

	// 상품 선택 상태
	let selectedItem = $state(null); // 선택된 상품 객체
	let showItemDialog = $state(false); // 상품 선택 Dialog 표시 여부
	let metalComposition = $state([]); // 금속 구성 정보 [{metal: '동', ratio: 0.086, price: 13000}, ...]
	let calculatedUnitPrice = $state(0); // 계산된 단가

	// UI 상태
	let isSubmitting = $state(false);
	let errors = $state({});
	let focusedField = $state("");

	// 실중량 계산 (총중량 - 감량)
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

	// 차량 무게 기반 중량 자동 계산
	// 입고: 입고차량(weight1) - 출고차량(weight2) = 입고 중량
	// 출고: 출고차량(weight2) - 입고차량(weight1) = 출고 중량
	$effect(() => {
		if (weight1 && weight2 && !isManualWeight) {
			const w1 = parseFloat(weight1) || 0;
			const w2 = parseFloat(weight2) || 0;
			// 입고: 입고차량 - 출고차량, 출고: 출고차량 - 입고차량
			const calculated = isOutgoing ? w2 - w1 : w1 - w2;

			if (calculated > 0) {
				weightKg = calculated.toFixed(2);
			}
		}
	});

	// 상품 선택 시 자동 단가 계산
	$effect(() => {
		if (selectedItem && selectedItem.composition) {
			calculateUnitPrice();
		}
	});

	// 상품 선택 버튼 클릭
	function openItemDialog() {
		showItemDialog = true;
	}

	// Dialog 닫기
	function closeItemDialog() {
		showItemDialog = false;
	}

	// 상품 선택
	function selectItem(item) {
		selectedItem = item;
		itemName = item.item_name;

		// composition 파싱 및 금속 구성 정보 생성
		parseComposition(item.composition);

		// Dialog 닫기
		closeItemDialog();
	}

	// composition 파싱 함수
	function parseComposition(composition) {
		if (!composition || typeof composition !== "object") {
			metalComposition = [];
			return;
		}

		const pricesMap = {};
		data.prices.forEach((price) => {
			pricesMap[price.metal_name] = parseFloat(price.price_per_kg) || 0;
		});

		const compositionArray = [];
		for (const [metal, ratio] of Object.entries(composition)) {
			const metalPrice = pricesMap[metal] || 0;
			compositionArray.push({
				metal: metal,
				ratio: parseFloat(ratio) || 0,
				price: metalPrice,
			});
		}

		metalComposition = compositionArray;
	}

	// 자동 단가 계산 함수
	function calculateUnitPrice() {
		let total = 0;

		metalComposition.forEach((item) => {
			total += item.ratio * item.price;
		});

		calculatedUnitPrice = Math.round(total);
		unitPrice = calculatedUnitPrice.toString();
	}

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

		// 감량 검증 (감량이 입력된 경우)
		const deduction = parseFloat(deductionKg) || 0;
		if (deduction < 0) {
			newErrors.deductionKg = "감량은 0 이상이어야 합니다.";
		} else if (weight > 0 && deduction >= weight) {
			newErrors.deductionKg = "감량은 총 중량보다 작아야 합니다.";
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
			case "deductionKg":
				const deduction = parseFloat(deductionKg) || 0;
				const weightVal = parseFloat(weightKg) || 0;
				if (deduction < 0) {
					newErrors.deductionKg = "감량은 0 이상이어야 합니다.";
				} else if (deduction >= weightVal && weightVal > 0) {
					newErrors.deductionKg = "감량은 총 중량보다 작아야 합니다.";
				}
				break;
		}

		errors = newErrors;
	}

	// 폼 제출
	import { auth } from "$lib/stores/auth";

	async function handleSubmit() {
		console.log(`🚀 [SUBMIT] ${typeLabel} 등록 시작`);

		console.log("📋 [SUBMIT] 폼 검증 시작");
		if (!validateForm()) {
			console.error("❌ [SUBMIT] 폼 검증 실패:", errors);
			// 첫 번째 에러 필드로 포커스
			const firstError = Object.keys(errors)[0];
			if (firstError) {
				console.log(
					"🎯 [SUBMIT] 첫 번째 에러 필드로 포커스:",
					firstError,
				);
				document.getElementById(firstError)?.focus();
			}
			errors.submit = "입력 정보를 확인해주세요.";
			return;
		}
		console.log("✅ [SUBMIT] 폼 검증 통과");

		isSubmitting = true;
		delete errors.submit;

		try {
			console.log("📦 [SUBMIT] FormData 생성 중...");
			const formData = new FormData();
			formData.append("transaction_type", transactionType);
			formData.append("incoming_date", incomingDate);
			formData.append("item_name", itemName.trim());
			// 선택된 상품이 있으면 item_id를 함께 전송하여 DB에 참조를 기록
			if (selectedItem?.id) {
				formData.append("item_id", selectedItem.id);
				console.log("🔗 [SUBMIT] 선택된 상품 ID:", selectedItem.id);
			}
			// 빈 값은 빈 문자열로 명시적 전송 (null/undefined/"null" 방지)
			const weightKgValue = (weightKg !== null && weightKg !== undefined && String(weightKg).trim() !== "")
				? String(weightKg) : "";
			const unitPriceValue = (unitPrice !== null && unitPrice !== undefined && String(unitPrice).trim() !== "")
				? String(unitPrice) : "";
			formData.append("weight_kg", weightKgValue);
			formData.append("deduction_kg", deductionKg || "0");
			formData.append("unit_price", unitPriceValue);
			if (notes.trim()) {
				formData.append("notes", notes.trim());
			}
			if (vendorName.trim()) {
				formData.append("vendor_name", vendorName.trim());
			}
			if (vehicleNumber.trim()) {
				formData.append("vehicle_number", vehicleNumber.trim());
			}
			// 차량 무게 전송 (숫자 또는 문자열 모두 처리)
			if (weight1 !== "" && weight1 !== null && weight1 !== undefined) {
				formData.append("vehicle_weight_in", weight1.toString());
			}
			if (weight2 !== "" && weight2 !== null && weight2 !== undefined) {
				formData.append("vehicle_weight_out", weight2.toString());
			}

			console.log("🌐 [SUBMIT] 서버 요청 전송 중...", {
				transaction_type: transactionType,
				incoming_date: incomingDate,
				item_name: itemName.trim(),
				item_id: selectedItem?.id || null,
				weight_kg: weightKg,
				unit_price: unitPrice,
				vendor_name: vendorName.trim() || null,
			});

			const response = await fetch("?/create", {
				method: "POST",
				body: formData,
			});

			console.log(
				"📥 [SUBMIT] 서버 응답 수신:",
				response.status,
				response.statusText,
			);

			if (response.ok) {
				console.log("✅ [SUBMIT] 등록 성공, 목록으로 이동 준비...");
				// 서버가 성공 JSON을 반환 -> 약간 대기 후 캐시 우회를 위해 ts 파라미터를 붙여 이동
				try {
					const result = await response.json();
					console.log("📄 [SUBMIT] 응답 본문:", result);
				} catch (e) {
					console.log("⚠️ [SUBMIT] 응답 파싱 실패(무시):", e);
				}
				await new Promise((r) => setTimeout(r, 400));
				const ts = Date.now();
				console.log(
					"🔄 [SUBMIT] 페이지 이동:",
					`/admin/incoming?ts=${ts}`,
				);
				await goto(`/admin/incoming?ts=${ts}`);
			} else {
				console.error("❌ [SUBMIT] 서버 응답 오류:", response.status);
				try {
					const result = await response.json();
					console.error("📄 [SUBMIT] 에러 응답 본문:", result);
					// SvelteKit form action response 형식 처리
					const errorMsg =
						result?.data?.error || result?.error || result?.message;
					errors.submit =
						typeof errorMsg === "string"
							? errorMsg
							: "입고 등록에 실패했습니다.";

					// 401 세션 만료 시 로그인 페이지로 안내
					if (response.status === 401) {
						errors.submit =
							errorMsg ||
							"세션이 만료되었습니다. 다시 로그인해주세요.";
						// 3초 후 자동으로 로그인 페이지로 이동
						setTimeout(() => {
							window.location.href =
								"/login?redirectTo=" +
								encodeURIComponent(window.location.pathname);
						}, 3000);
					}
				} catch (parseError) {
					console.error("💥 [SUBMIT] 응답 파싱 실패:", parseError);
					errors.submit =
						response.status === 401
							? "세션이 만료되었습니다. 다시 로그인해주세요."
							: `서버 오류 (HTTP ${response.status})`;
				}
			}
		} catch (error) {
			console.error("💥 [SUBMIT] 예외 발생:", error);
			errors.submit = "서버 오류가 발생했습니다.";
		} finally {
			isSubmitting = false;
			console.log("🏁 [SUBMIT] 처리 완료, isSubmitting:", isSubmitting);
		}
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
		}).format(parseFloat(weight) || 0);
	}

	// 키보드 단축키
	function handleKeydown(event) {
		// Ctrl/Cmd + Enter로 폼 제출
		if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
			event.preventDefault();
			handleSubmit();
		}
	}
</script>

<svelte:head>
	<title>신규 {typeLabel} 등록 - Metal Price Admin</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<div class="max-w-4xl">
	<!-- Header -->
	<div
		class="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8"
	>
		<div>
			<h1 class="text-2xl font-bold notion-text-primary mb-2">
				{typeEmoji} 신규 {typeLabel} 등록
			</h1>
			<p class="notion-text-secondary">
				고철 {typeLabel} 내역을 입력하세요.
			</p>
		</div>
		<a href="/admin/incoming">
			<button class="notion-button-secondary flex items-center gap-2">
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
		</a>
	</div>

	<!-- 거래 유형 선택 -->
	<div class="mb-8">
		<div class="grid grid-cols-2 gap-4">
			<button
				type="button"
				onclick={() => (transactionType = "incoming")}
				class="p-4 rounded-lg border-2 transition-all duration-200 flex items-center justify-center gap-3 {transactionType ===
				'incoming'
					? 'border-green-500 bg-green-50 text-green-700'
					: 'border-gray-200 hover:border-green-300 hover:bg-green-50/50'}"
			>
				<span class="text-2xl">📥</span>
				<div class="text-left">
					<div class="font-semibold">입고</div>
					<div class="text-xs opacity-75">고철 매입</div>
				</div>
			</button>
			<button
				type="button"
				onclick={() => (transactionType = "outgoing")}
				class="p-4 rounded-lg border-2 transition-all duration-200 flex items-center justify-center gap-3 {transactionType ===
				'outgoing'
					? 'border-orange-500 bg-orange-50 text-orange-700'
					: 'border-gray-200 hover:border-orange-300 hover:bg-orange-50/50'}"
			>
				<span class="text-2xl">📤</span>
				<div class="text-left">
					<div class="font-semibold">출고</div>
					<div class="text-xs opacity-75">고철 판매</div>
				</div>
			</button>
		</div>
	</div>

	<!-- 진행 단계 표시 -->
	<div class="mb-8">
		<div class="flex items-center justify-between max-w-2xl mx-auto">
			<div class="flex flex-col items-center flex-1">
				<div
					class="w-10 h-10 {isOutgoing
						? 'bg-orange-600'
						: 'bg-green-600'} text-white rounded-full flex items-center justify-center font-semibold mb-2"
				>
					1
				</div>
				<span class="text-sm notion-text-primary font-medium"
					>{typeLabel} 정보</span
				>
			</div>
			<div class="flex-1 h-1 bg-gray-200 -mt-8"></div>
			<div class="flex flex-col items-center flex-1">
				<div
					class="w-10 h-10 bg-gray-200 text-gray-500 rounded-full flex items-center justify-center font-semibold mb-2"
				>
					2
				</div>
				<span class="text-sm notion-text-tertiary">확인</span>
			</div>
		</div>
	</div>

	<!-- 등록 폼 -->
	<form
		onsubmit={(e) => {
			e.preventDefault();
			handleSubmit();
		}}
		class="space-y-6"
	>
		<!-- 기본 정보 섹션 -->
		<div class="notion-card">
			<div class="flex items-center gap-2 mb-6">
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
			</div>

			<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
				<!-- 입고일/출고일 -->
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
							class="w-full pl-10 pr-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 {isOutgoing
								? 'focus:ring-orange-500'
								: 'focus:ring-green-500'} transition-all"
							class:border-red-500={errors.incomingDate}
							class:ring-2={focusedField === "incomingDate"}
							class:ring-green-200={focusedField ===
								"incomingDate" && !isOutgoing}
							class:ring-orange-200={focusedField ===
								"incomingDate" && isOutgoing}
							required
							aria-required="true"
							aria-invalid={!!errors.incomingDate}
							aria-describedby={errors.incomingDate
								? "incomingDate-error"
								: undefined}
						/>
					</div>
					{#if errors.incomingDate}
						<p
							id="incomingDate-error"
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
							aria-describedby={errors.itemName
								? "itemName-error"
								: "itemName-hint"}
						/>
					</div>
					{#if errors.itemName}
						<p
							id="itemName-error"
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
					{:else}
						<p
							id="itemName-hint"
							class="mt-1.5 text-sm notion-text-tertiary"
						>
							고철 품목의 이름을 입력하세요.
						</p>
					{/if}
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
				<!-- 첫 번째 차량 무게: 항상 입고 차량 -->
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

				<!-- 두 번째 차량 무게: 항상 출고 차량 -->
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
								{formatWeight(weight2)} kg - {formatWeight(
									weight1,
								)} kg =
								<span class="font-bold text-orange-900"
									>{formatWeight(
										(parseFloat(weight2) || 0) -
											(parseFloat(weight1) || 0),
									)} kg</span
								>
							{:else}
								{formatWeight(weight1)} kg - {formatWeight(
									weight2,
								)} kg =
								<span class="font-bold text-blue-900"
									>{formatWeight(
										(parseFloat(weight1) || 0) -
											(parseFloat(weight2) || 0),
									)} kg</span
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

		<!-- 중량 입력 섹션 -->
		<div class="notion-card">
			<div class="flex items-center gap-2 mb-6">
				<svg
					xmlns="http://www.w3.org/2000/svg"
					class="h-6 w-6 {isOutgoing
						? 'text-orange-600'
						: 'text-green-600'}"
					viewBox="0 0 20 20"
					fill="currentColor"
				>
					<path
						d="M2 11a1 1 0 011-1h2a1 1 0 011 1v5a1 1 0 01-1 1H3a1 1 0 01-1-1v-5zM8 7a1 1 0 011-1h2a1 1 0 011 1v9a1 1 0 01-1 1H9a1 1 0 01-1-1V7zM14 4a1 1 0 011-1h2a1 1 0 011 1v12a1 1 0 01-1 1h-2a1 1 0 01-1-1V4z"
					/>
				</svg>
				<h2 class="text-lg font-semibold notion-text-primary">
					중량 및 단가 정보
				</h2>
			</div>

			<!-- 거래처 입력(선택) -->
			<div class="mb-6">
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
					class="w-full px-4 py-2.5 border notion-border rounded-md focus:outline-none focus:ring-2 {isOutgoing
						? 'focus:ring-orange-500'
						: 'focus:ring-green-500'} transition-all"
				/>
				<datalist id="vendor-options">
					{#if data.vendorNames}
						{#each data.vendorNames as name}
							<option value={name}></option>
						{/each}
					{/if}
				</datalist>
			</div>

			<!-- 상품 선택 버튼 -->
			<div class="mb-6">
				<button
					type="button"
					onclick={openItemDialog}
					class="w-full md:w-auto notion-button-secondary flex items-center justify-center gap-2"
				>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-5 w-5"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							d="M3 12v3c0 1.657 3.134 3 7 3s7-1.343 7-3v-3c0 1.657-3.134 3-7 3s-7-1.343-7-3z"
						/>
						<path
							d="M3 7v3c0 1.657 3.134 3 7 3s7-1.343 7-3V7c0 1.657-3.134 3-7 3S3 8.657 3 7z"
						/>
						<path
							d="M17 5c0 1.657-3.134 3-7 3S3 6.657 3 5s3.134-3 7-3 7 1.343 7 3z"
						/>
					</svg>
					<span>상품 데이터 선택</span>
				</button>
			</div>

			<!-- 선택된 상품 정보 표시 -->
			{#if selectedItem}
				<div
					class="mb-6 p-4 bg-blue-50 border-2 border-blue-300 rounded-lg"
				>
					<div class="flex items-start justify-between mb-3">
						<div class="flex items-center gap-2">
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-5 w-5 text-blue-600"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									fill-rule="evenodd"
									d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
									clip-rule="evenodd"
								/>
							</svg>
							<span class="font-semibold text-blue-900"
								>선택된 상품: {selectedItem.item_name}</span
							>
						</div>
						<button
							type="button"
							onclick={() => {
								selectedItem = null;
								metalComposition = [];
								unitPrice = "";
							}}
							class="text-blue-600 hover:text-blue-800 transition-colors"
							aria-label="상품 선택 해제"
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-5 w-5"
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

					{#if selectedItem.description}
						<p class="text-sm text-blue-700 mb-3">
							{selectedItem.description}
						</p>
					{/if}

					<!-- 금속 구성 표시 -->
					{#if metalComposition.length > 0}
						<div class="bg-white rounded-md p-3">
							<h4
								class="text-sm font-semibold text-gray-700 mb-2"
							>
								금속 구성 정보
							</h4>
							<div class="grid grid-cols-1 md:grid-cols-2 gap-2">
								{#each metalComposition as { metal, ratio, price }}
									<div
										class="flex items-center justify-between text-sm bg-gray-50 px-3 py-2 rounded"
									>
										<span class="font-medium text-gray-700"
											>{metal}</span
										>
										<div class="flex items-center gap-2">
											<span
												class="text-blue-600 font-mono"
												>{(ratio * 100).toFixed(
													1,
												)}%</span
											>
											<span class="text-gray-400">×</span>
											<span
												class="text-green-600 font-mono"
												>{formatPrice(price)}</span
											>
										</div>
									</div>
								{/each}
							</div>

							<!-- 단가 계산 과정 -->
							<div class="mt-3 pt-3 border-t border-gray-200">
								<div
									class="flex items-center justify-between text-sm"
								>
									<span class="font-semibold text-gray-700"
										>계산된 단가 (1kg당)</span
									>
									<div class="flex items-center gap-2">
										{#each metalComposition as { ratio, price }, index}
											{#if index > 0}
												<span class="text-gray-400"
													>+</span
												>
											{/if}
											<span
												class="text-xs text-gray-500 font-mono"
											>
												{(ratio * 100).toFixed(1)}% × {formatPrice(
													price,
												)}
											</span>
										{/each}
										<span class="text-gray-400">=</span>
										<span
											class="font-bold text-green-700 text-base"
											>{formatPrice(
												calculatedUnitPrice,
											)}</span
										>
									</div>
								</div>
							</div>
						</div>
					{/if}
				</div>
			{/if}

			<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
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
							aria-describedby={errors.weightKg
								? "weightKg-error"
								: "weightKg-hint"}
						/>
						<span
							class="absolute right-3 top-1/2 -translate-y-1/2 notion-text-tertiary text-sm font-medium pointer-events-none"
							>kg</span
						>
					</div>
					{#if errors.weightKg}
						<p
							id="weightKg-error"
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
					{:else}
						<p
							id="weightKg-hint"
							class="mt-1.5 text-sm notion-text-tertiary flex items-center gap-1"
						>
							{#if isManualWeight}
								<svg
									xmlns="http://www.w3.org/2000/svg"
									class="h-4 w-4 text-blue-600"
									viewBox="0 0 20 20"
									fill="currentColor"
								>
									<path
										d="M13.586 3.586a2 2 0 112.828 2.828l-.793.793-2.828-2.828.793-.793zM11.379 5.793L3 14.172V17h2.828l8.38-8.379-2.83-2.828z"
									/>
								</svg>
								<span class="text-blue-600 font-medium"
									>수동 입력 모드</span
								>
							{:else if weight1 && weight2}
								<svg
									xmlns="http://www.w3.org/2000/svg"
									class="h-4 w-4 {isOutgoing
										? 'text-orange-600'
										: 'text-green-600'}"
									viewBox="0 0 20 20"
									fill="currentColor"
								>
									<path
										fill-rule="evenodd"
										d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
										clip-rule="evenodd"
									/>
								</svg>
								<span
									class="{isOutgoing
										? 'text-orange-600'
										: 'text-green-600'} font-medium"
									>차량 무게로 자동 계산됨</span
								>
							{:else}
								직접 입력하거나 위의 차량 무게를 입력하세요.
							{/if}
						</p>
					{/if}
				</div>

				<!-- 감량 -->
				<div>
					<label
						for="deductionKg"
						class="block text-sm font-medium notion-text-secondary mb-2"
					>
						감량 (kg) <span
							class="text-gray-400 text-xs font-normal"
							>(선택)</span
						>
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
								"deductionKg" && !isOutgoing}
							class:ring-orange-200={focusedField ===
								"deductionKg" && isOutgoing}
							aria-describedby={errors.deductionKg
								? "deductionKg-error"
								: "deductionKg-hint"}
						/>
						<span
							class="absolute right-3 top-1/2 -translate-y-1/2 notion-text-tertiary text-sm font-medium pointer-events-none"
							>kg</span
						>
					</div>
					{#if errors.deductionKg}
						<p
							id="deductionKg-error"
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
							불순물, 물기, 포장재 무게 등 제외할 중량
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
							aria-describedby={errors.unitPrice
								? "unitPrice-error"
								: "unitPrice-hint"}
						/>
						<span
							class="absolute right-3 top-1/2 -translate-y-1/2 notion-text-tertiary text-sm font-medium pointer-events-none"
							>원/kg</span
						>
					</div>
					{#if errors.unitPrice}
						<p
							id="unitPrice-error"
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
					{:else}
						<p
							id="unitPrice-hint"
							class="mt-1.5 text-sm notion-text-tertiary"
						>
							kg당 매입 단가를 입력하세요.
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
							aria-describedby="notes-hint"
						></textarea>
					</div>
					<p
						id="notes-hint"
						class="mt-1.5 text-sm notion-text-tertiary"
					>
						특이사항이나 참고할 내용을 자유롭게 작성하세요.
					</p>
				</div>
			</div>
		</div>

		<!-- 총 금액 표시 -->
		<div
			class="notion-card bg-gradient-to-br {isOutgoing
				? 'from-orange-50 to-yellow-50 border-orange-200'
				: 'from-green-50 to-blue-50 border-green-200'} shadow-sm"
		>
			<div class="flex items-center justify-between mb-3">
				<div class="flex items-center gap-2">
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-6 w-6 {isOutgoing
							? 'text-orange-600'
							: 'text-green-600'}"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path d="M4 4a2 2 0 00-2 2v1h16V6a2 2 0 00-2-2H4z" />
						<path
							fill-rule="evenodd"
							d="M18 9H2v5a2 2 0 002 2h12a2 2 0 002-2V9zM4 13a1 1 0 011-1h1a1 1 0 110 2H5a1 1 0 01-1-1zm5-1a1 1 0 100 2h1a1 1 0 100-2H9z"
							clip-rule="evenodd"
						/>
					</svg>
					<span
						class="text-lg font-medium {isOutgoing
							? 'text-orange-900'
							: 'text-green-900'}">총 {typeLabel} 금액</span
					>
				</div>
				<span
					class="text-3xl font-bold {isOutgoing
						? 'text-orange-900'
						: 'text-green-900'}"
				>
					{formatPrice(totalPrice())}
				</span>
			</div>
			<div
				class="text-sm {isOutgoing
					? 'text-orange-700'
					: 'text-green-700'} bg-white bg-opacity-60 rounded-md p-3 space-y-1"
			>
				<div class="flex items-center gap-2">
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="h-4 w-4 flex-shrink-0"
						viewBox="0 0 20 20"
						fill="currentColor"
					>
						<path
							fill-rule="evenodd"
							d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
							clip-rule="evenodd"
						/>
					</svg>
					<span class="font-medium">중량 계산</span>
				</div>
				<div class="pl-6 space-y-0.5 font-mono text-xs">
					<div class="flex justify-between">
						<span>총 중량</span>
						<span>{formatWeight(parseFloat(weightKg) || 0)} kg</span
						>
					</div>
					{#if parseFloat(deductionKg) > 0}
						<div class="flex justify-between text-red-600">
							<span>감량</span>
							<span
								>- {formatWeight(parseFloat(deductionKg) || 0)} kg</span
							>
						</div>
						<div
							class="border-t border-current opacity-30 my-1"
						></div>
						<div class="flex justify-between font-semibold">
							<span>실중량</span>
							<span>{formatWeight(netWeightKg())} kg</span>
						</div>
					{/if}
				</div>
				<div
					class="pt-2 border-t {isOutgoing
						? 'border-orange-200'
						: 'border-green-200'}"
				>
					<span class="font-medium">
						계산: {formatWeight(netWeightKg())} kg × {formatPrice(
							parseFloat(unitPrice) || 0,
						)} = {formatPrice(totalPrice())}
					</span>
				</div>
			</div>
		</div>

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

		<!-- 액션 버튼 -->
		<div class="flex flex-col-reverse md:flex-row justify-end gap-3">
			<a href="/admin/incoming" class="block">
				<button
					type="button"
					class="w-full md:w-auto notion-button-secondary"
				>
					취소
				</button>
			</a>
			<button
				type="submit"
				class="w-full md:w-auto {isOutgoing
					? 'bg-orange-600 hover:bg-orange-700 text-white font-semibold py-2.5 px-6 rounded-lg transition-colors'
					: 'notion-button'}"
				disabled={isSubmitting}
			>
				{#if isSubmitting}
					<div class="flex items-center justify-center gap-2">
						<div
							class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"
						></div>
						<span>등록 중...</span>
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
									fill-rule="evenodd"
									d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
									clip-rule="evenodd"
								/>
							</svg>
							<span>{typeLabel} 등록 (완료)</span>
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
							<span>{typeLabel} 등록 (대기중)</span>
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
							>Ctrl/Cmd + Enter</kbd
						> : 폼 제출
					</p>
				</div>
			</div>
		</div>
	</form>

	<!-- 상품 선택 Dialog (DaisyUI Modal) -->
	{#if showItemDialog}
		<div class="modal modal-open">
			<div class="modal-box max-w-4xl">
				<!-- Dialog 헤더 -->
				<div class="flex items-center justify-between mb-6">
					<h3
						class="text-xl font-bold notion-text-primary flex items-center gap-2"
					>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							class="h-6 w-6 text-green-600"
							viewBox="0 0 20 20"
							fill="currentColor"
						>
							<path
								d="M3 12v3c0 1.657 3.134 3 7 3s7-1.343 7-3v-3c0 1.657-3.134 3-7 3s-7-1.343-7-3z"
							/>
							<path
								d="M3 7v3c0 1.657 3.134 3 7 3s7-1.343 7-3V7c0 1.657-3.134 3-7 3S3 8.657 3 7z"
							/>
							<path
								d="M17 5c0 1.657-3.134 3-7 3S3 6.657 3 5s3.134-3 7-3 7 1.343 7 3z"
							/>
						</svg>
						<span>상품 선택</span>
					</h3>
					<button
						type="button"
						onclick={closeItemDialog}
						class="btn btn-sm btn-circle btn-ghost"
						aria-label="닫기"
					>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							class="h-5 w-5"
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

				<!-- 상품 목록 -->
				<div class="space-y-3 max-h-96 overflow-y-auto">
					{#if data.items && data.items.length > 0}
						{#each data.items as item}
							<button
								type="button"
								onclick={() => selectItem(item)}
								class="w-full text-left p-4 border-2 notion-border rounded-lg hover:border-green-500 hover:bg-green-50 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-green-500"
							>
								<div class="flex items-start gap-4">
									<!-- 상품 이미지 -->
									{#if item.image_url}
										<div class="flex-shrink-0">
											<img
												src={item.image_url}
												alt={item.item_name}
												class="w-20 h-20 object-cover rounded-md border notion-border"
											/>
										</div>
									{:else}
										<div
											class="flex-shrink-0 w-20 h-20 bg-gray-100 rounded-md flex items-center justify-center border notion-border"
										>
											<svg
												xmlns="http://www.w3.org/2000/svg"
												class="h-10 w-10 text-gray-400"
												viewBox="0 0 20 20"
												fill="currentColor"
											>
												<path
													fill-rule="evenodd"
													d="M4 3a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V5a2 2 0 00-2-2H4zm12 12H4l4-8 3 6 2-4 3 6z"
													clip-rule="evenodd"
												/>
											</svg>
										</div>
									{/if}

									<!-- 상품 정보 -->
									<div class="flex-1">
										<h4
											class="font-semibold notion-text-primary text-lg mb-1"
										>
											{item.item_name}
										</h4>
										{#if item.description}
											<p
												class="text-sm notion-text-secondary mb-2"
											>
												{item.description}
											</p>
										{/if}

										<!-- 금속 구성 미리보기 -->
										{#if item.composition}
											<div
												class="flex flex-wrap gap-2 mt-2"
											>
												{#each Object.entries(item.composition) as [metal, ratio]}
													<span
														class="inline-flex items-center px-2 py-1 bg-blue-100 text-blue-700 text-xs font-medium rounded"
													>
														{metal}: {(
															parseFloat(ratio) *
															100
														).toFixed(1)}%
													</span>
												{/each}
											</div>
										{/if}

										<!-- 예상 단가 -->
										{#if item.estimated_value_per_kg}
											<div class="mt-2 text-sm">
												<span
													class="notion-text-tertiary"
													>예상 단가:</span
												>
												<span
													class="font-semibold text-green-600 ml-1"
													>{formatPrice(
														item.estimated_value_per_kg,
													)}/kg</span
												>
											</div>
										{/if}
									</div>
								</div>
							</button>
						{/each}
					{:else}
						<div class="text-center py-12">
							<svg
								xmlns="http://www.w3.org/2000/svg"
								class="h-16 w-16 text-gray-300 mx-auto mb-4"
								viewBox="0 0 20 20"
								fill="currentColor"
							>
								<path
									fill-rule="evenodd"
									d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z"
									clip-rule="evenodd"
								/>
							</svg>
							<p class="notion-text-secondary text-lg">
								등록된 상품이 없습니다.
							</p>
							<p class="notion-text-tertiary text-sm mt-2">
								먼저 상품을 등록해주세요.
							</p>
						</div>
					{/if}
				</div>

				<!-- Dialog 액션 -->
				<div class="modal-action">
					<button
						type="button"
						onclick={closeItemDialog}
						class="btn btn-ghost"
					>
						닫기
					</button>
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
</div>
