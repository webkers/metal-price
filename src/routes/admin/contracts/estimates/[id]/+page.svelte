<script>
	import { enhance, deserialize } from '$app/forms';
	import { goto, invalidateAll } from '$app/navigation';

	let { data, form } = $props();

	let statement = $state(data.statement);
	let downloadUrl = $state(data.downloadUrl);
	let overlays = $state(data.overlays || []);
	let templateTokens = $state(data.templateTokens || []);
	let templateDefaults = $state({ ...(data.templateDefaults || {}) });

	// 메타 폼
	let title = $state(statement.title || '');
	let companyName = $state(statement.company_name || '');
	let documentDate = $state(statement.document_date || '');
	let notes = $state(statement.notes || '');
	let status = $state(statement.status || 'active');

	// UI
	let isSavingMeta = $state(false);
	let isReanalyzing = $state(false);
	let isDeleting = $state(false);
	let isSavingHtml = $state(false);
	let isSavingOverlays = $state(false);
	let isUploadingOverlay = $state(false);
	let actionMessage = $state('');
	let deleteConfirm = $state(false);
	let showBindHighlight = $state(false);
	let viewMode = $state('preview'); // 'preview' | 'source'
	let isSavingDefaults = $state(false);
	let applyDefaultsPreview = $state(false); // 고정값 적용 미리보기
	let htmlSource = $state(statement.extracted_html || '');
	let renderedHtml = $state(statement.extracted_html || '');

	// 오버레이 편집
	let containerRef = $state(null);
	let docRef = $state(null);
	let selectedOverlayId = $state(null);
	let dragState = $state(null); // { id, startX, startY, originX, originY, mode: 'move'|'resize' }
	let overlayInputRef = $state(null);
	let overlaysDirty = $state(false);

	// data 프롭스가 갱신될 때만 동기화 (effect 내부에서 자기 상태를 다시 읽지 않도록 data에서만 읽음)
	$effect(() => {
		const next = data.statement;
		const nextOverlays = data.overlays || [];
		const nextDownload = data.downloadUrl;
		const nextTokens = data.templateTokens || [];
		const nextDefaults = data.templateDefaults || {};
		statement = next;
		downloadUrl = nextDownload;
		overlays = nextOverlays;
		renderedHtml = next?.extracted_html || '';
		htmlSource = next?.extracted_html || '';
		templateTokens = nextTokens;
		templateDefaults = { ...nextDefaults };
		overlaysDirty = false;
	});

	function showMessage(text, type = 'success') {
		actionMessage = { text, type };
		setTimeout(() => { actionMessage = ''; }, 3000);
	}

	// ----- 메타 정보 저장 -----
	function handleUpdate() {
		isSavingMeta = true;
		return async ({ result, update }) => {
			isSavingMeta = false;
			if (result.type === 'success') {
				showMessage(result.data?.message || '저장되었습니다', 'success');
				await update();
			} else if (result.type === 'failure') {
				showMessage(result.data?.error || '저장에 실패했습니다', 'error');
			}
		};
	}

	// ----- AI 재분석 -----
	function handleReanalyze() {
		isReanalyzing = true;
		return async ({ result }) => {
			isReanalyzing = false;
			if (result.type === 'success') {
				showMessage(result.data?.message || '재분석 완료', 'success');
				await invalidateAll();
			} else if (result.type === 'failure') {
				showMessage(result.data?.error || '재분석 실패', 'error');
			}
		};
	}

	// ----- 삭제 -----
	function handleDelete() {
		isDeleting = true;
		return async ({ result }) => {
			isDeleting = false;
			deleteConfirm = false;
			if (result.type === 'redirect') {
				await goto(result.location);
			} else if (result.type === 'failure') {
				showMessage(result.data?.error || '삭제 실패', 'error');
			}
		};
	}

	// ----- HTML 저장 -----
	// preview 모드는 renderedHtml(상태) 그대로, source 모드는 textarea 내용 사용
	function captureCurrentHtml() {
		return viewMode === 'source' ? htmlSource : renderedHtml;
	}

	async function saveHtml() {
		isSavingHtml = true;
		try {
			const formData = new FormData();
			formData.append('html', captureCurrentHtml());
			const res = await fetch('?/saveHtml', {
				method: 'POST',
				body: formData,
				headers: { 'x-sveltekit-action': 'true' }
			});
			const result = deserialize(await res.text());
			if (result.type === 'success') {
				showMessage(result.data?.message || 'HTML 저장됨', 'success');
				await invalidateAll();
			} else {
				showMessage(result.data?.error || 'HTML 저장 실패', 'error');
			}
		} catch (err) {
			showMessage('서버 오류: ' + err.message, 'error');
		} finally {
			isSavingHtml = false;
		}
	}

	function applySourceToPreview() {
		renderedHtml = htmlSource;
		viewMode = 'preview';
		showMessage('소스를 프리뷰에 적용했습니다 (저장 버튼을 눌러 영구 저장)', 'success');
	}

	function switchToSource() {
		htmlSource = captureCurrentHtml();
		viewMode = 'source';
	}

	// ----- 템플릿 변수 고정값 -----
	async function saveTemplateDefaults() {
		isSavingDefaults = true;
		try {
			const formData = new FormData();
			formData.append('defaults', JSON.stringify(templateDefaults));
			const res = await fetch('?/saveTemplateDefaults', {
				method: 'POST',
				body: formData,
				headers: { 'x-sveltekit-action': 'true' }
			});
			const result = deserialize(await res.text());
			if (result.type === 'success') {
				showMessage(result.data?.message || '고정값 저장 완료', 'success');
			} else {
				showMessage(result.data?.error || '저장 실패', 'error');
			}
		} catch (err) {
			showMessage('서버 오류: ' + err.message, 'error');
		} finally {
			isSavingDefaults = false;
		}
	}

	function clearDefault(bind) {
		const next = { ...templateDefaults };
		delete next[bind];
		templateDefaults = next;
	}

	function clearAllDefaults() {
		if (!confirm('모든 고정값을 초기화하시겠습니까? (저장 버튼을 눌러야 영구 적용됨)')) return;
		templateDefaults = {};
	}

	/**
	 * 미리보기용: HTML의 .template-token을 templateDefaults 값으로 치환.
	 * 클라이언트 전용 (DOMParser 사용).
	 */
	function applyDefaultsToHtml(html, defaults) {
		if (!html || typeof window === 'undefined') return html;
		const parser = new window.DOMParser();
		const doc = parser.parseFromString(`<div id="__r">${html}</div>`, 'text/html');
		const root = doc.getElementById('__r');
		if (!root) return html;
		root.querySelectorAll('.template-token').forEach((el) => {
			const bind = el.getAttribute('data-template-bind') || '';
			const def = defaults[bind];
			if (def != null && String(def).trim() !== '') {
				const text = doc.createTextNode(String(def));
				el.replaceWith(text);
			}
		});
		return root.innerHTML;
	}

	// 화면 표시용 HTML — 미리보기 토글 시 고정값 치환
	let displayHtml = $derived(
		applyDefaultsPreview ? applyDefaultsToHtml(renderedHtml, templateDefaults) : renderedHtml
	);

	// ----- 오버레이: 업로드 -----
	async function handleOverlayUpload(event) {
		const file = event.target.files?.[0];
		if (!file) return;
		isUploadingOverlay = true;
		try {
			const formData = new FormData();
			formData.append('file', file);
			const res = await fetch('?/uploadOverlay', {
				method: 'POST',
				body: formData,
				headers: { 'x-sveltekit-action': 'true' }
			});
			// SvelteKit 폼 액션 응답은 devalue 직렬화 → deserialize 필요
			const result = deserialize(await res.text());
			if (result.type === 'success' && result.data?.overlay) {
				overlays = [...overlays, result.data.overlay];
				overlaysDirty = true;
				showMessage('이미지가 추가되었습니다', 'success');
			} else if (result.type === 'failure') {
				showMessage(result.data?.error || '업로드 실패', 'error');
			} else {
				showMessage('업로드 응답을 해석할 수 없습니다', 'error');
				console.warn('[uploadOverlay] unexpected result:', result);
			}
		} catch (err) {
			console.error('[uploadOverlay] error:', err);
			showMessage('서버 오류: ' + err.message, 'error');
		} finally {
			isUploadingOverlay = false;
			if (overlayInputRef) overlayInputRef.value = '';
		}
	}

	// ----- 오버레이: 위치 저장 -----
	async function saveOverlays() {
		isSavingOverlays = true;
		try {
			const cleaned = overlays.map((o) => ({
				id: o.id,
				storage_path: o.storage_path,
				x: Math.round(o.x),
				y: Math.round(o.y),
				width: Math.round(o.width),
				height: Math.round(o.height),
				z: o.z ?? 10
			}));
			const formData = new FormData();
			formData.append('overlays', JSON.stringify(cleaned));
			const res = await fetch('?/saveOverlays', {
				method: 'POST',
				body: formData,
				headers: { 'x-sveltekit-action': 'true' }
			});
			const result = deserialize(await res.text());
			if (result.type === 'success') {
				overlaysDirty = false;
				showMessage('오버레이 위치가 저장되었습니다', 'success');
			} else {
				showMessage(result.data?.error || '저장 실패', 'error');
			}
		} catch (err) {
			showMessage('서버 오류: ' + err.message, 'error');
		} finally {
			isSavingOverlays = false;
		}
	}

	// ----- 오버레이: 삭제 -----
	async function deleteOverlay(id) {
		if (!confirm('이 이미지를 삭제하시겠습니까?')) return;
		try {
			const formData = new FormData();
			formData.append('id', id);
			const res = await fetch('?/deleteOverlay', {
				method: 'POST',
				body: formData,
				headers: { 'x-sveltekit-action': 'true' }
			});
			const result = deserialize(await res.text());
			if (result.type === 'success') {
				overlays = overlays.filter((o) => o.id !== id);
				selectedOverlayId = null;
				showMessage(result.data?.message || '삭제되었습니다', 'success');
			} else {
				showMessage(result.data?.error || '삭제 실패', 'error');
			}
		} catch (err) {
			showMessage('서버 오류: ' + err.message, 'error');
		}
	}

	// ----- 오버레이: 드래그/리사이즈 -----
	function startMove(event, id) {
		if (event.button !== 0) return;
		const overlay = overlays.find((o) => o.id === id);
		if (!overlay) return;
		event.preventDefault();
		event.stopPropagation();
		selectedOverlayId = id;
		dragState = {
			id,
			mode: 'move',
			startX: event.clientX,
			startY: event.clientY,
			originX: overlay.x,
			originY: overlay.y
		};
		window.addEventListener('mousemove', onDragMove);
		window.addEventListener('mouseup', endDrag);
	}

	function startResize(event, id) {
		if (event.button !== 0) return;
		const overlay = overlays.find((o) => o.id === id);
		if (!overlay) return;
		event.preventDefault();
		event.stopPropagation();
		selectedOverlayId = id;
		dragState = {
			id,
			mode: 'resize',
			startX: event.clientX,
			startY: event.clientY,
			originW: overlay.width,
			originH: overlay.height
		};
		window.addEventListener('mousemove', onDragMove);
		window.addEventListener('mouseup', endDrag);
	}

	function onDragMove(event) {
		if (!dragState) return;
		const dx = event.clientX - dragState.startX;
		const dy = event.clientY - dragState.startY;
		overlays = overlays.map((o) => {
			if (o.id !== dragState.id) return o;
			if (dragState.mode === 'move') {
				return { ...o, x: dragState.originX + dx, y: dragState.originY + dy };
			}
			if (dragState.mode === 'resize') {
				return {
					...o,
					width: Math.max(20, dragState.originW + dx),
					height: Math.max(20, dragState.originH + dy)
				};
			}
			return o;
		});
		overlaysDirty = true;
	}

	function endDrag() {
		dragState = null;
		window.removeEventListener('mousemove', onDragMove);
		window.removeEventListener('mouseup', endDrag);
	}

	// ----- 유틸 -----
	function formatDateTime(value) {
		if (!value) return '-';
		const d = new Date(value);
		return new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(d);
	}

	function formatBytes(bytes) {
		if (!bytes) return '-';
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
	}

	function getFileIcon(type) {
		switch (type?.toLowerCase()) {
			case 'pdf': return '📕';
			case 'xlsx':
			case 'xls': return '📗';
			default: return '📄';
		}
	}

	function printDocument() {
		window.print();
	}

	// 컨테이너 클릭 시 선택 해제
	function onContainerClick(event) {
		if (event.target === containerRef || event.target === docRef) {
			selectedOverlayId = null;
		}
	}
</script>

<svelte:head>
	<title>{statement.title} - 산출 내역서</title>
</svelte:head>

<div class="max-w-5xl mx-auto print:max-w-none">
	<!-- 상단 액션바 -->
	<div class="mb-6 print:hidden">
		<a href="/admin/contracts?tab=estimates" class="inline-flex items-center gap-2 text-sm notion-text-secondary hover:notion-text-primary mb-4">
			<svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
				<path fill-rule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clip-rule="evenodd" />
			</svg>
			목록으로
		</a>
		<div class="flex items-center justify-between flex-wrap gap-4">
			<div class="flex items-center gap-3">
				<span class="text-3xl">{getFileIcon(statement.source_file_type)}</span>
				<div>
					<h1 class="text-2xl font-bold notion-text-primary">{statement.title}</h1>
					<p class="text-sm notion-text-tertiary">
						등록 {formatDateTime(statement.created_at)} · {statement.source_file_type?.toUpperCase()} · {formatBytes(statement.source_file_size)}
						{#if statement.analysis_model}· AI: {statement.analysis_model}{/if}
					</p>
				</div>
			</div>
			<div class="flex gap-2 flex-wrap">
				{#if downloadUrl}
					<a href={downloadUrl} target="_blank" rel="noopener" class="inline-flex items-center gap-1 px-3 py-2 text-sm border notion-border hover:bg-gray-50 rounded-md">
						⬇ 원본 다운로드
					</a>
				{/if}
				<button onclick={printDocument} class="inline-flex items-center gap-1 px-3 py-2 text-sm border notion-border hover:bg-gray-50 rounded-md">
					🖨️ 인쇄
				</button>
				<form method="POST" action="?/reanalyze" use:enhance={handleReanalyze} class="inline">
					<button type="submit" disabled={isReanalyzing} class="inline-flex items-center gap-1 px-3 py-2 text-sm bg-amber-100 hover:bg-amber-200 text-amber-800 rounded-md disabled:opacity-50">
						{isReanalyzing ? '재분석 중...' : '🔄 AI 재분석'}
					</button>
				</form>
				<button onclick={() => (deleteConfirm = true)} class="inline-flex items-center gap-1 px-3 py-2 text-sm bg-red-50 hover:bg-red-100 text-red-700 rounded-md">
					🗑️ 삭제
				</button>
			</div>
		</div>
	</div>

	<!-- 메타 정보 폼 -->
	<details class="notion-card mb-6 print:hidden">
		<summary class="cursor-pointer text-base font-semibold notion-text-primary">📋 기본 정보 편집</summary>
		<form method="POST" action="?/update" use:enhance={handleUpdate} class="mt-4">
			<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
				<div class="md:col-span-2">
					<label for="title" class="block text-sm font-medium notion-text-primary mb-1">제목 <span class="text-red-500">*</span></label>
					<input type="text" id="title" name="title" bind:value={title} required maxlength="200" class="w-full px-3 py-2 border notion-border rounded-md" />
				</div>
				<div>
					<label for="company_name" class="block text-sm font-medium notion-text-primary mb-1">공급 업체명</label>
					<input type="text" id="company_name" name="company_name" bind:value={companyName} maxlength="200" class="w-full px-3 py-2 border notion-border rounded-md" />
				</div>
				<div>
					<label for="document_date" class="block text-sm font-medium notion-text-primary mb-1">문서 작성일</label>
					<input type="date" id="document_date" name="document_date" bind:value={documentDate} class="w-full px-3 py-2 border notion-border rounded-md" />
				</div>
				<div>
					<label for="status" class="block text-sm font-medium notion-text-primary mb-1">상태</label>
					<select id="status" name="status" bind:value={status} class="w-full px-3 py-2 border notion-border rounded-md">
						<option value="active">활성</option>
						<option value="archived">보관</option>
					</select>
				</div>
				<div class="md:col-span-2">
					<label for="notes" class="block text-sm font-medium notion-text-primary mb-1">메모</label>
					<textarea id="notes" name="notes" bind:value={notes} rows="2" maxlength="2000" class="w-full px-3 py-2 border notion-border rounded-md resize-none"></textarea>
				</div>
			</div>
			<div class="mt-4 flex justify-end">
				<button type="submit" disabled={isSavingMeta} class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md disabled:opacity-50">
					{isSavingMeta ? '저장 중...' : '정보 저장'}
				</button>
			</div>
		</form>
	</details>

	{#if statement.analysis_warnings && statement.analysis_warnings.length > 0}
		<div class="mb-6 p-4 bg-yellow-50 border border-yellow-200 rounded-lg print:hidden">
			<p class="font-medium text-yellow-800 mb-2">⚠️ AI 분석 경고</p>
			<ul class="text-sm text-yellow-700 list-disc pl-5 space-y-1">
				{#each statement.analysis_warnings as warning}
					<li>{warning}</li>
				{/each}
			</ul>
		</div>
	{/if}

	<!-- 문서 편집 영역 -->
	<div class="notion-card print:shadow-none print:border-0 print:p-0">
		<!-- 툴바 (인쇄 시 숨김) -->
		<div class="flex items-center justify-between mb-4 print:hidden flex-wrap gap-2">
			<div class="flex items-center gap-2">
				<div class="join">
					<button
						type="button"
						class="join-item btn btn-sm {viewMode === 'preview' ? 'btn-primary' : 'btn-ghost border'}"
						onclick={() => (viewMode === 'source' ? applySourceToPreview() : (viewMode = 'preview'))}
					>
						📝 프리뷰 (편집)
					</button>
					<button
						type="button"
						class="join-item btn btn-sm {viewMode === 'source' ? 'btn-primary' : 'btn-ghost border'}"
						onclick={switchToSource}
					>
						&lt;/&gt; HTML 소스
					</button>
				</div>
				<label class="inline-flex items-center gap-2 text-sm cursor-pointer ml-2">
					<input type="checkbox" bind:checked={showBindHighlight} class="checkbox checkbox-sm" />
					<span class="notion-text-secondary">변수 강조</span>
				</label>
				<label class="inline-flex items-center gap-2 text-sm cursor-pointer ml-2">
					<input type="checkbox" bind:checked={applyDefaultsPreview} class="checkbox checkbox-sm" />
					<span class="notion-text-secondary">고정값 적용 미리보기</span>
				</label>
			</div>
			<div class="flex items-center gap-2">
				<input
					bind:this={overlayInputRef}
					type="file"
					accept="image/png,image/jpeg,image/webp,image/gif"
					onchange={handleOverlayUpload}
					class="hidden"
				/>
				<button
					type="button"
					onclick={() => overlayInputRef?.click()}
					disabled={isUploadingOverlay}
					class="inline-flex items-center gap-1 px-3 py-1.5 text-sm border notion-border hover:bg-gray-50 rounded-md"
				>
					{isUploadingOverlay ? '업로드 중...' : '🖼️ 이미지 추가'}
				</button>
				{#if overlaysDirty}
					<button
						type="button"
						onclick={saveOverlays}
						disabled={isSavingOverlays}
						class="inline-flex items-center gap-1 px-3 py-1.5 text-sm bg-emerald-600 hover:bg-emerald-700 text-white rounded-md disabled:opacity-50"
					>
						{isSavingOverlays ? '저장 중...' : '📍 위치 저장'}
					</button>
				{/if}
				<button
					type="button"
					onclick={saveHtml}
					disabled={isSavingHtml}
					class="inline-flex items-center gap-1 px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-md disabled:opacity-50"
				>
					{isSavingHtml ? '저장 중...' : '💾 HTML 저장'}
				</button>
			</div>
		</div>

		<!-- 본문 컨테이너 (오버레이 위치 기준) -->
		<div
			bind:this={containerRef}
			class="estimate-html-container relative bg-white p-4 rounded {showBindHighlight ? 'show-binds' : ''}"
			onclick={onContainerClick}
		>
			{#if viewMode === 'source'}
				<!-- HTML 소스 편집 모드 -->
				<div class="space-y-2">
					<p class="text-xs notion-text-tertiary print:hidden">
						HTML을 직접 편집한 뒤 "프리뷰" 탭으로 돌아가면 결과가 적용됩니다. "HTML 저장" 버튼을 눌러야 영구 저장됩니다.
					</p>
					<textarea
						bind:value={htmlSource}
						rows="24"
						class="w-full px-3 py-2 border notion-border rounded-md font-mono text-xs leading-relaxed"
						spellcheck="false"
					></textarea>
				</div>
			{:else}
				<!-- 프리뷰 + 오버레이 -->
				<div bind:this={docRef} class="estimate-doc">
					{#if displayHtml}
						{@html displayHtml}
					{:else}
						<p class="text-center py-12 notion-text-tertiary">분석된 HTML이 없습니다. AI 재분석을 시도해 보세요.</p>
					{/if}
				</div>

				<!-- 오버레이 이미지 레이어 -->
				{#each overlays as overlay (overlay.id)}
					{@const isSelected = selectedOverlayId === overlay.id}
					<div
						role="button"
						tabindex="0"
						class="overlay-item {isSelected ? 'selected' : ''}"
						style="left:{overlay.x}px; top:{overlay.y}px; width:{overlay.width}px; height:{overlay.height}px; z-index:{overlay.z ?? 10};"
						onmousedown={(e) => startMove(e, overlay.id)}
						onclick={(e) => { e.stopPropagation(); selectedOverlayId = overlay.id; }}
					>
						{#if overlay.url}
							<img src={overlay.url} alt="overlay" draggable="false" />
						{:else}
							<div class="overlay-placeholder">이미지 로드 실패</div>
						{/if}
						{#if isSelected}
							<button
								type="button"
								class="overlay-delete print:hidden"
								onclick={(e) => { e.stopPropagation(); deleteOverlay(overlay.id); }}
								title="삭제"
							>
								×
							</button>
							<div
								class="overlay-resize print:hidden"
								role="button"
								tabindex="0"
								onmousedown={(e) => startResize(e, overlay.id)}
								title="크기 조정"
							></div>
						{/if}
					</div>
				{/each}
			{/if}
		</div>
	</div>

	<!-- 템플릿 변수 고정값 패널 -->
	{#if templateTokens.length > 0}
		<div class="notion-card mt-6 print:hidden">
			<div class="flex items-center justify-between flex-wrap gap-2 mb-4">
				<div>
					<h2 class="text-lg font-semibold notion-text-primary">📌 템플릿 변수 고정값</h2>
					<p class="text-xs notion-text-tertiary mt-1">
						각 변수에 고정값을 입력하고 저장하세요. "고정값 적용 미리보기" 토글로 결과를 확인할 수 있습니다.
						비워두면 토큰({'{'}{'{'} 변수명 {'}'}{'}'})으로 표시됩니다.
					</p>
				</div>
				<div class="flex gap-2">
					<button
						type="button"
						onclick={clearAllDefaults}
						class="px-3 py-1.5 text-sm border notion-border hover:bg-gray-50 rounded-md"
					>
						모두 초기화
					</button>
					<button
						type="button"
						onclick={saveTemplateDefaults}
						disabled={isSavingDefaults}
						class="px-3 py-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-md disabled:opacity-50"
					>
						{isSavingDefaults ? '저장 중...' : '💾 고정값 저장'}
					</button>
				</div>
			</div>

			<div class="overflow-x-auto">
				<table class="w-full text-sm">
					<thead class="bg-gray-50 border-b border-gray-200">
						<tr>
							<th class="px-3 py-2 text-left font-medium notion-text-secondary uppercase tracking-wider text-xs w-32">라벨</th>
							<th class="px-3 py-2 text-left font-medium notion-text-secondary uppercase tracking-wider text-xs">변수 식별자</th>
							<th class="px-3 py-2 text-left font-medium notion-text-secondary uppercase tracking-wider text-xs w-40">AI 추출 원본</th>
							<th class="px-3 py-2 text-left font-medium notion-text-secondary uppercase tracking-wider text-xs">고정값 (입찰별 변경 가능)</th>
							<th class="px-3 py-2 text-center font-medium notion-text-secondary uppercase tracking-wider text-xs w-12"></th>
						</tr>
					</thead>
					<tbody class="divide-y divide-gray-100">
						{#each templateTokens as token (token.bind)}
							<tr class="hover:bg-gray-50">
								<td class="px-3 py-2">
									<span class="inline-block px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-xs font-mono">
										{token.label}
									</span>
								</td>
								<td class="px-3 py-2 font-mono text-xs notion-text-tertiary truncate max-w-[200px]" title={token.bind}>
									{token.bind}
								</td>
								<td class="px-3 py-2 text-xs notion-text-tertiary truncate max-w-[160px]" title={token.originalValue}>
									{token.originalValue || '(없음)'}
								</td>
								<td class="px-3 py-2">
									<input
										type="text"
										bind:value={templateDefaults[token.bind]}
										placeholder="고정값 입력 (비워두면 토큰 유지)"
										class="w-full px-2 py-1 border notion-border rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
									/>
								</td>
								<td class="px-3 py-2 text-center">
									{#if templateDefaults[token.bind]}
										<button
											type="button"
											onclick={() => clearDefault(token.bind)}
											class="text-red-500 hover:text-red-700 text-sm"
											title="이 값만 비우기"
										>
											×
										</button>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{/if}

	<!-- 삭제 확인 모달 -->
	{#if deleteConfirm}
		<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50 print:hidden" role="dialog" aria-modal="true">
			<button type="button" class="absolute inset-0 w-full h-full cursor-default" onclick={() => (deleteConfirm = false)}></button>
			<div class="bg-white rounded-lg shadow-xl max-w-md w-full p-6 relative z-10">
				<div class="flex items-start gap-4">
					<div class="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center flex-shrink-0">
						<svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
							<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
						</svg>
					</div>
					<div class="flex-1">
						<h3 class="text-lg font-semibold notion-text-primary mb-2">산출 내역서 삭제</h3>
						<p class="notion-text-secondary mb-6">원본 파일·오버레이 이미지·분석 결과가 모두 삭제됩니다.</p>
						<div class="flex justify-end gap-3">
							<button type="button" class="px-4 py-2 text-sm border notion-border hover:bg-gray-50 rounded-md" onclick={() => (deleteConfirm = false)}>
								취소
							</button>
							<form method="POST" action="?/delete" use:enhance={handleDelete}>
								<button type="submit" class="px-4 py-2 text-sm bg-red-600 text-white hover:bg-red-700 rounded-md" disabled={isDeleting}>
									{isDeleting ? '삭제 중...' : '삭제'}
								</button>
							</form>
						</div>
					</div>
				</div>
			</div>
		</div>
	{/if}

	<!-- 토스트 -->
	{#if actionMessage}
		<div class="fixed bottom-4 right-4 z-50 print:hidden" role="alert">
			<div class="flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg {actionMessage.type === 'success' ? 'bg-green-50 border border-green-200 text-green-800' : 'bg-red-50 border border-red-200 text-red-800'}">
				<p class="font-medium">{actionMessage.text}</p>
			</div>
		</div>
	{/if}
</div>

<style>
	/* ===== 본문 보존 스타일 ===== */
	:global(.estimate-faithful) {
		font-family: 'Pretendard', -apple-system, BlinkMacSystemFont, sans-serif;
		color: #1f2937;
	}
	:global(.estimate-faithful .estimate-sheet) {
		margin-bottom: 1.5rem;
	}
	:global(.estimate-faithful .estimate-sheet-title) {
		font-size: 0.875rem;
		font-weight: 600;
		color: #6b7280;
		margin-bottom: 0.5rem;
		padding-bottom: 0.25rem;
		border-bottom: 1px solid #e5e7eb;
	}
	:global(.estimate-faithful table) {
		border-collapse: collapse;
		width: 100%;
		margin-bottom: 0.75rem;
		background: #fff;
	}
	:global(.estimate-faithful td),
	:global(.estimate-faithful th) {
		border: 1px solid #cbd5e1;
		padding: 6px 10px;
		vertical-align: middle;
		font-size: 0.875rem;
		line-height: 1.4;
	}
	:global(.estimate-faithful th) {
		background: #f1f5f9;
		font-weight: 600;
		color: #334155;
		text-align: center;
	}
	:global(.estimate-faithful td[data-t='n']) {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	:global(.estimate-faithful td[data-t='d']) {
		text-align: center;
	}

	/* ===== 템플릿 변수 토큰 ({{ 단가#1 }} 형태) ===== */
	:global(.estimate-faithful .template-token) {
		display: inline-block;
		padding: 1px 6px;
		background: rgba(59, 130, 246, 0.1);
		color: #1d4ed8;
		border: 1px dashed rgba(59, 130, 246, 0.5);
		border-radius: 4px;
		font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
		font-size: 0.78125rem;
		font-weight: 500;
		line-height: 1.3;
		white-space: nowrap;
		letter-spacing: -0.01em;
		cursor: help;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		vertical-align: middle;
	}
	:global(.estimate-faithful .template-token:hover) {
		background: rgba(59, 130, 246, 0.2);
		border-style: solid;
	}
	/* 숫자 셀(data-t='n')의 토큰은 셀 우측 정렬 컨텍스트에 맞게 배치 */
	:global(.estimate-faithful td[data-t='n']),
	:global(.estimate-faithful th[data-t='n']) {
		text-align: right;
	}

	/* ===== 데이터 바인딩 시각화 (토글) ===== */
	.estimate-html-container.show-binds :global(td[data-bind]),
	.estimate-html-container.show-binds :global(th[data-bind]) {
		background: rgba(56, 189, 248, 0.18) !important;
		outline: 1px dashed rgba(2, 132, 199, 0.6);
	}

	/* ===== 오버레이 이미지 ===== */
	.estimate-html-container { min-height: 200px; }
	:global(.overlay-item) {
		position: absolute;
		cursor: move;
		user-select: none;
		border: 1px dashed transparent;
	}
	:global(.overlay-item.selected) {
		border-color: rgb(59, 130, 246);
		box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
	}
	:global(.overlay-item img) {
		width: 100%;
		height: 100%;
		object-fit: contain;
		pointer-events: none;
	}
	:global(.overlay-placeholder) {
		width: 100%;
		height: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		background: #fee;
		color: #c00;
		font-size: 0.75rem;
	}
	:global(.overlay-delete) {
		position: absolute;
		top: -10px;
		right: -10px;
		width: 22px;
		height: 22px;
		background: #ef4444;
		color: white;
		border-radius: 50%;
		border: 2px solid white;
		font-size: 14px;
		line-height: 1;
		font-weight: bold;
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 100;
	}
	:global(.overlay-resize) {
		position: absolute;
		bottom: -6px;
		right: -6px;
		width: 14px;
		height: 14px;
		background: rgb(59, 130, 246);
		border: 2px solid white;
		cursor: nwse-resize;
		z-index: 100;
	}

	/* ===== 인쇄 ===== */
	@media print {
		:global(body) { background: white; }
		.estimate-html-container { font-size: 11pt; }
		.estimate-html-container :global(td[data-bind]),
		.estimate-html-container :global(th[data-bind]) {
			background: transparent !important;
			outline: none !important;
		}
		/* 인쇄 시 템플릿 토큰의 dashed 테두리만 제거 (실제 출력엔 변수 표기가 그대로 보임) */
		:global(.estimate-faithful .template-token) {
			border-color: transparent !important;
			background: transparent !important;
			padding: 0 !important;
			color: inherit !important;
		}
		:global(.overlay-item) { border-color: transparent !important; box-shadow: none !important; }
		:global(.overlay-delete),
		:global(.overlay-resize) { display: none !important; }
	}
</style>
