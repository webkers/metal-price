<script>
	import { onMount } from 'svelte';

	/**
	 * @typedef {Object} Props
	 * @property {string} sido - 시도
	 * @property {string} sigungu - 시군구
	 * @property {string} eupmyeondong - 읍면동
	 * @property {boolean} [disabled] - 비활성화 여부
	 * @property {boolean} [required] - 필수 여부 (시도, 시군구만)
	 */

	/** @type {Props} */
	let {
		sido = $bindable(''),
		sigungu = $bindable(''),
		eupmyeondong = $bindable(''),
		disabled = false,
		required = true
	} = $props();

	// 목록 상태
	let sidoList = $state([]);
	let sigunguList = $state([]);
	let eupmyeondongList = $state([]);

	// 로딩 상태
	let loadingSido = $state(false);
	let loadingSigungu = $state(false);
	let loadingEupmyeondong = $state(false);
	let loadedSigunguFor = $state('');
	let loadedEupmyeondongFor = $state('');

	// 시도 목록 로드
	async function loadSidoList() {
		loadingSido = true;
		try {
			const res = await fetch('/api/regions?level=sido');
			const json = await res.json();
			if (json.success) {
				sidoList = json.data;
			}
		} catch (error) {
			console.error('시도 목록 로드 실패:', error);
		} finally {
			loadingSido = false;
		}
	}

	// 시군구 목록 로드
	async function loadSigunguList(selectedSido) {
		if (!selectedSido) {
			sigunguList = [];
			return;
		}
		loadingSigungu = true;
		try {
			const res = await fetch(`/api/regions?level=sigungu&sido=${encodeURIComponent(selectedSido)}`);
			const json = await res.json();
			if (json.success) {
				sigunguList = json.data;
			}
		} catch (error) {
			console.error('시군구 목록 로드 실패:', error);
		} finally {
			loadingSigungu = false;
		}
	}

	// 읍면동 목록 로드
	async function loadEupmyeondongList(selectedSido, selectedSigungu) {
		if (!selectedSido || !selectedSigungu) {
			eupmyeondongList = [];
			return;
		}
		loadingEupmyeondong = true;
		try {
			const res = await fetch(`/api/regions?level=eupmyeondong&sido=${encodeURIComponent(selectedSido)}&sigungu=${encodeURIComponent(selectedSigungu)}`);
			const json = await res.json();
			if (json.success) {
				eupmyeondongList = json.data;
			}
		} catch (error) {
			console.error('읍면동 목록 로드 실패:', error);
		} finally {
			loadingEupmyeondong = false;
		}
	}

	// 시도 변경 시
	function handleSidoChange() {
		sigungu = '';
		eupmyeondong = '';
		sigunguList = [];
		eupmyeondongList = [];
		if (sido) {
			loadSigunguList(sido);
		}
	}

	// 시군구 변경 시
	function handleSigunguChange() {
		eupmyeondong = '';
		eupmyeondongList = [];
		if (sido && sigungu) {
			loadEupmyeondongList(sido, sigungu);
		}
	}

	// 컴포넌트 마운트 시 시도 목록 로드
	onMount(() => {
		loadSidoList();

		// 기존 값이 있으면 하위 목록도 로드
		if (sido) {
			loadSigunguList(sido).then(() => {
				if (sigungu) {
					loadEupmyeondongList(sido, sigungu);
				}
			});
		}
	});

	$effect(() => {
		const selectedSido = sido;
		if (!selectedSido) {
			loadedSigunguFor = '';
			sigunguList = [];
			return;
		}
		if (selectedSido !== loadedSigunguFor) {
			loadedSigunguFor = selectedSido;
			loadSigunguList(selectedSido);
		}
	});

	$effect(() => {
		const key = `${sido}|${sigungu}`;
		if (!sido || !sigungu) {
			loadedEupmyeondongFor = '';
			eupmyeondongList = [];
			return;
		}
		if (key !== loadedEupmyeondongFor) {
			loadedEupmyeondongFor = key;
			loadEupmyeondongList(sido, sigungu);
		}
	});
</script>

<div class="grid grid-cols-1 md:grid-cols-3 gap-4">
	<!-- 시도 선택 -->
	<div class="form-control w-full">
		<label class="label" for="region-sido">
			<span class="label-text">시/도 {required ? '*' : ''}</span>
		</label>
		<select
			id="region-sido"
			class="select select-bordered w-full"
			bind:value={sido}
			onchange={handleSidoChange}
			{disabled}
			required={required}
		>
			<option value="">시/도 선택</option>
			{#each sidoList as item (item)}
				<option value={item}>{item}</option>
			{/each}
		</select>
		{#if loadingSido}
			<span class="loading loading-spinner loading-xs mt-1"></span>
		{/if}
	</div>

	<!-- 시군구 선택 -->
	<div class="form-control w-full">
		<label class="label" for="region-sigungu">
			<span class="label-text">시/군/구 {required ? '*' : ''}</span>
		</label>
		<select
			id="region-sigungu"
			class="select select-bordered w-full"
			bind:value={sigungu}
			onchange={handleSigunguChange}
			disabled={disabled || !sido}
			required={required}
		>
			<option value="">시/군/구 선택</option>
			{#each sigunguList as item (item)}
				<option value={item}>{item}</option>
			{/each}
		</select>
		{#if loadingSigungu}
			<span class="loading loading-spinner loading-xs mt-1"></span>
		{/if}
	</div>

	<!-- 읍면동 선택 -->
	<div class="form-control w-full">
		<label class="label" for="region-eupmyeondong">
			<span class="label-text">읍/면/동</span>
		</label>
		<select
			id="region-eupmyeondong"
			class="select select-bordered w-full"
			bind:value={eupmyeondong}
			disabled={disabled || !sigungu || eupmyeondongList.length === 0}
		>
			<option value="">읍/면/동 선택 (선택사항)</option>
			{#each eupmyeondongList as item (item)}
				<option value={item}>{item}</option>
			{/each}
		</select>
		{#if loadingEupmyeondong}
			<span class="loading loading-spinner loading-xs mt-1"></span>
		{/if}
		{#if sigungu && eupmyeondongList.length === 0 && !loadingEupmyeondong}
			<span class="text-xs text-gray-400 mt-1">읍면동 데이터 없음</span>
		{/if}
	</div>
</div>
