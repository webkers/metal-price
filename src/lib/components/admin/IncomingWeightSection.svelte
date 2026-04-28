<script>
	let {
		transactionType = 'incoming',
		weightMode = $bindable('vehicle'),
		weightKg = $bindable(''),
		deductionKg = $bindable(''),
		vehicleWeightIn = $bindable(''),
		vehicleWeightOut = $bindable(''),
		vehicleNumber = $bindable(''),
		focusedField = $bindable(''),
		errors = {},
		wrapperClass = '',
		onValidateField = () => {}
	} = $props();

	let isOutgoing = $derived(transactionType === 'outgoing');
	let typeLabel = $derived(isOutgoing ? '출고' : '입고');
	let grossWeight = $derived(toNumber(weightKg) || 0);
	let deductionWeight = $derived(toNumber(deductionKg) || 0);
	let netWeight = $derived(Math.max(grossWeight - deductionWeight, 0));
	let vehicleCalculatedWeight = $derived(calculateVehicleWeight());
	let vehicleWeightInvalid = $derived(
		weightMode === 'vehicle' &&
			toNumber(vehicleWeightIn) !== null &&
			toNumber(vehicleWeightOut) !== null &&
			vehicleCalculatedWeight <= 0
	);

	function toNumber(value) {
		if (value === null || value === undefined || value === '') return null;
		const parsed = Number.parseFloat(value);
		return Number.isFinite(parsed) ? parsed : null;
	}

	function formatWeight(value) {
		const number = toNumber(value) || 0;
		return new Intl.NumberFormat('ko-KR', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		}).format(number);
	}

	function roundWeight(value) {
		return Math.round(value * 100) / 100;
	}

	function calculateVehicleWeight() {
		const inWeight = toNumber(vehicleWeightIn);
		const outWeight = toNumber(vehicleWeightOut);
		if (inWeight === null || outWeight === null) return 0;
		return isOutgoing ? outWeight - inWeight : inWeight - outWeight;
	}

	function updateVehicleWeight(shouldValidate = true) {
		if (weightMode !== 'vehicle') return;

		const inWeight = toNumber(vehicleWeightIn);
		const outWeight = toNumber(vehicleWeightOut);
		if (inWeight === null || outWeight === null) {
			if (weightKg !== '') {
				weightKg = '';
			}
			return;
		}

		const calculated = calculateVehicleWeight();
		const nextWeight = calculated > 0 ? roundWeight(calculated).toString() : '';
		if (weightKg !== nextWeight) {
			weightKg = nextWeight;
		}
		if (shouldValidate) {
			onValidateField('weightKg');
		}
	}

	function setWeightMode(mode) {
		weightMode = mode;
		if (mode === 'vehicle') {
			updateVehicleWeight(false);
		}
		onValidateField('weightKg');
		onValidateField('deductionKg');
	}

	function handleManualWeightInput() {
		weightMode = 'manual';
		onValidateField('weightKg');
	}

	function resetVehicleWeights() {
		vehicleWeightIn = '';
		vehicleWeightOut = '';
		if (weightMode === 'vehicle') {
			weightKg = '';
		}
		onValidateField('weightKg');
	}

	$effect(() => {
		transactionType;
		vehicleWeightIn;
		vehicleWeightOut;
		weightMode;
		updateVehicleWeight(false);
	});
</script>

<div class={wrapperClass}>
	<div class="notion-card">
		<input type="hidden" name="weight_mode" value={weightMode} />
		<input
			type="hidden"
			name="vehicle_weight_in"
			value={weightMode === 'vehicle' ? vehicleWeightIn : ''}
		/>
		<input
			type="hidden"
			name="vehicle_weight_out"
			value={weightMode === 'vehicle' ? vehicleWeightOut : ''}
		/>
		{#if weightMode !== 'vehicle'}
			<input type="hidden" name="vehicle_number" value="" />
		{/if}

		<div class="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
			<div>
				<h2 class="text-lg font-semibold notion-text-primary">중량 계산</h2>
				<p class="mt-1 text-sm notion-text-tertiary">
					차량 계근값 또는 직접 입력값 중 하나를 총중량 기준으로 사용합니다.
				</p>
			</div>
			{#if vehicleWeightIn || vehicleWeightOut}
				<button
					type="button"
					onclick={resetVehicleWeights}
					class="self-start rounded-md border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50 sm:self-auto"
				>
					차량값 초기화
				</button>
			{/if}
		</div>

		<div class="mb-5 grid grid-cols-2 gap-2" role="tablist" aria-label="중량 입력 방식">
			<button
				type="button"
				role="tab"
				aria-selected={weightMode === 'vehicle'}
				class="rounded-md border px-3 py-3 text-sm font-bold transition-colors {weightMode === 'vehicle'
					? 'border-slate-900 bg-slate-900 text-white'
					: 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}"
				onclick={() => setWeightMode('vehicle')}
			>
				차량 무게 기반
			</button>
			<button
				type="button"
				role="tab"
				aria-selected={weightMode === 'manual'}
				class="rounded-md border px-3 py-3 text-sm font-bold transition-colors {weightMode === 'manual'
					? 'border-slate-900 bg-slate-900 text-white'
					: 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}"
				onclick={() => setWeightMode('manual')}
			>
				직접 입력
			</button>
		</div>

		{#if weightMode === 'vehicle'}
			<div class="mb-5 grid grid-cols-1 gap-4 md:grid-cols-2">
				<div class="md:col-span-2">
					<label for="vehicleNumber" class="mb-2 block text-sm font-medium notion-text-secondary">
						차량번호
					</label>
					<input
						type="text"
						id="vehicleNumber"
						name="vehicle_number"
						bind:value={vehicleNumber}
						onfocus={() => (focusedField = 'vehicleNumber')}
						onblur={() => (focusedField = '')}
						placeholder="예: 12가 3456"
						maxlength="20"
						class="w-full rounded-md border notion-border px-4 py-2.5 transition-all focus:outline-none focus:ring-2 {isOutgoing
							? 'focus:ring-orange-500'
							: 'focus:ring-green-500'}"
						class:ring-2={focusedField === 'vehicleNumber'}
						class:ring-orange-200={focusedField === 'vehicleNumber' && isOutgoing}
						class:ring-green-200={focusedField === 'vehicleNumber' && !isOutgoing}
					/>
				</div>

				<div>
					<label for="vehicleWeightIn" class="mb-2 block text-sm font-medium notion-text-secondary">
						입차 중량 (kg)
					</label>
					<div class="relative">
						<input
							type="number"
							id="vehicleWeightIn"
							bind:value={vehicleWeightIn}
							oninput={updateVehicleWeight}
							onfocus={() => (focusedField = 'vehicleWeightIn')}
							onblur={() => (focusedField = '')}
							min="0"
							step="0.01"
							placeholder="0.00"
							class="w-full rounded-md border notion-border px-4 py-2.5 pr-12 transition-all focus:outline-none focus:ring-2 {isOutgoing
								? 'focus:ring-orange-500'
								: 'focus:ring-green-500'}"
							class:ring-2={focusedField === 'vehicleWeightIn'}
							class:ring-orange-200={focusedField === 'vehicleWeightIn' && isOutgoing}
							class:ring-green-200={focusedField === 'vehicleWeightIn' && !isOutgoing}
						/>
						<span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium notion-text-tertiary">kg</span>
					</div>
					<p class="mt-1.5 text-sm notion-text-tertiary">
						{isOutgoing ? '빈 입차 차량의 무게' : '실은 입차 차량의 무게'}
					</p>
				</div>

				<div>
					<label for="vehicleWeightOut" class="mb-2 block text-sm font-medium notion-text-secondary">
						출차 중량 (kg)
					</label>
					<div class="relative">
						<input
							type="number"
							id="vehicleWeightOut"
							bind:value={vehicleWeightOut}
							oninput={updateVehicleWeight}
							onfocus={() => (focusedField = 'vehicleWeightOut')}
							onblur={() => (focusedField = '')}
							min="0"
							step="0.01"
							placeholder="0.00"
							class="w-full rounded-md border notion-border px-4 py-2.5 pr-12 transition-all focus:outline-none focus:ring-2 {isOutgoing
								? 'focus:ring-orange-500'
								: 'focus:ring-green-500'}"
							class:ring-2={focusedField === 'vehicleWeightOut'}
							class:ring-orange-200={focusedField === 'vehicleWeightOut' && isOutgoing}
							class:ring-green-200={focusedField === 'vehicleWeightOut' && !isOutgoing}
						/>
						<span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium notion-text-tertiary">kg</span>
					</div>
					<p class="mt-1.5 text-sm notion-text-tertiary">
						{isOutgoing ? '실은 출차 차량의 무게' : '빈 출차 차량의 무게'}
					</p>
				</div>
			</div>

			{#if vehicleWeightIn && vehicleWeightOut}
				<div class="mb-5 rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
					<p class="text-sm font-semibold text-slate-600">{typeLabel} 중량 계산식</p>
					<p class="mt-1 font-mono text-sm text-slate-700">
						{#if isOutgoing}
							{formatWeight(vehicleWeightOut)} kg - {formatWeight(vehicleWeightIn)} kg =
						{:else}
							{formatWeight(vehicleWeightIn)} kg - {formatWeight(vehicleWeightOut)} kg =
						{/if}
						<span class="font-bold {vehicleWeightInvalid ? 'text-red-600' : 'text-slate-900'}">
							{formatWeight(vehicleCalculatedWeight)} kg
						</span>
					</p>
					{#if vehicleWeightInvalid}
						<p class="mt-2 text-sm text-red-600">
							{isOutgoing ? '출차 중량이 입차 중량보다 커야 합니다.' : '입차 중량이 출차 중량보다 커야 합니다.'}
						</p>
					{/if}
				</div>
			{/if}
		{/if}

		<div class="grid grid-cols-1 gap-4 md:grid-cols-3">
			<div>
				<label for="weightKg" class="mb-2 block text-sm font-medium notion-text-secondary">
					총중량 (kg)
				</label>
				<div class="relative">
					<input
						type="number"
						id="weightKg"
						name="weight_kg"
						bind:value={weightKg}
						oninput={handleManualWeightInput}
						onfocus={() => (focusedField = 'weightKg')}
						onblur={() => (focusedField = '')}
						step="0.01"
						placeholder="0.00"
						readonly={weightMode === 'vehicle'}
						class="w-full rounded-md border notion-border px-4 py-2.5 pr-12 transition-all focus:outline-none focus:ring-2 {weightMode === 'vehicle'
							? 'bg-slate-50 text-slate-700'
							: 'bg-white'} {isOutgoing ? 'focus:ring-orange-500' : 'focus:ring-green-500'}"
						class:border-red-500={errors.weightKg}
						class:ring-2={focusedField === 'weightKg'}
						class:ring-orange-200={focusedField === 'weightKg' && isOutgoing}
						class:ring-green-200={focusedField === 'weightKg' && !isOutgoing}
						aria-invalid={!!errors.weightKg}
						aria-describedby={errors.weightKg ? 'weightKg-error' : 'weightKg-hint'}
					/>
					<span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium notion-text-tertiary">kg</span>
				</div>
				{#if errors.weightKg}
					<p id="weightKg-error" class="mt-1.5 text-sm text-red-600" role="alert">{errors.weightKg}</p>
				{:else}
					<p id="weightKg-hint" class="mt-1.5 text-sm notion-text-tertiary">
						{weightMode === 'vehicle' ? '차량 무게 기준으로 자동 계산됩니다.' : '총중량을 직접 입력합니다.'}
					</p>
				{/if}
			</div>

			<div>
				<label for="deductionKg" class="mb-2 block text-sm font-medium notion-text-secondary">
					감량 (kg)
				</label>
				<div class="relative">
					<input
						type="number"
						id="deductionKg"
						name="deduction_kg"
						bind:value={deductionKg}
						oninput={() => onValidateField('deductionKg')}
						onfocus={() => (focusedField = 'deductionKg')}
						onblur={() => (focusedField = '')}
						min="0"
						step="0.01"
						placeholder="0.00"
						class="w-full rounded-md border notion-border px-4 py-2.5 pr-12 transition-all focus:outline-none focus:ring-2 {isOutgoing
							? 'focus:ring-orange-500'
							: 'focus:ring-green-500'}"
						class:border-red-500={errors.deductionKg}
						class:ring-2={focusedField === 'deductionKg'}
						class:ring-orange-200={focusedField === 'deductionKg' && isOutgoing}
						class:ring-green-200={focusedField === 'deductionKg' && !isOutgoing}
						aria-invalid={!!errors.deductionKg}
						aria-describedby={errors.deductionKg ? 'deductionKg-error' : 'deductionKg-hint'}
					/>
					<span class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-medium notion-text-tertiary">kg</span>
				</div>
				{#if errors.deductionKg}
					<p id="deductionKg-error" class="mt-1.5 text-sm text-red-600" role="alert">{errors.deductionKg}</p>
				{:else}
					<p id="deductionKg-hint" class="mt-1.5 text-sm notion-text-tertiary">
						불순물, 물기, 포장재 등 제외 중량
					</p>
				{/if}
			</div>

			<div class="rounded-md bg-slate-50 px-4 py-3">
				<p class="text-sm font-semibold text-slate-500">실중량</p>
				<p class="mt-2 text-xl font-bold notion-text-primary">{formatWeight(netWeight)} kg</p>
				<p class="mt-1 text-xs text-slate-500">
					총중량 {formatWeight(grossWeight)} kg - 감량 {formatWeight(deductionWeight)} kg
				</p>
			</div>
		</div>
	</div>
</div>
