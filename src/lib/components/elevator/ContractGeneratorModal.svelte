<script>
	import { browser } from "$app/environment";
	import { marked } from "marked";

	/**
	 * 계약서 생성 모달
	 *
	 * @typedef {Object} WinningCompany
	 * @property {number} rank - 순위
	 * @property {string} company_name - 업체명
	 * @property {number} bid_amount - 낙찰 금액
	 */

	/**
	 * @typedef {Object} Props
	 * @property {boolean} show - 모달 표시 여부
	 * @property {string} bidId - 입찰 ID
	 * @property {WinningCompany | null} winningCompany - 선택된 낙찰업체
	 * @property {() => void} onClose - 닫기 콜백
	 * @property {(contract: any) => void} [onSuccess] - 성공 콜백
	 */

	/** @type {Props} */
	let {
		show = $bindable(false),
		bidId = "",
		winningCompany = null,
		onClose = () => {},
		onSuccess = () => {},
	} = $props();

	// 상태
	let step = $state(1); // 1: 템플릿 선택, 2: 생성 중, 3: 결과, 4: 편집
	let templates = $state([]);
	let selectedTemplateId = $state("");
	let isLoading = $state(false);
	let error = $state("");
	let generatedContract = $state(null);

	// 기존 계약서 관련 상태
	let existingContracts = $state([]);
	let isLoadingExisting = $state(false);

	// 편집 모드 상태
	let isEditMode = $state(false);
	let editContent = $state("");
	let activeTab = $state("edit"); // 'edit' | 'preview'
	let isSaving = $state(false);

	// 금액 포맷팅
	function formatCurrency(value) {
		if (!value && value !== 0) return "0";
		return new Intl.NumberFormat("ko-KR").format(value);
	}

	// 날짜 포맷팅
	function formatDate(dateString) {
		if (!dateString) return "-";
		const date = new Date(dateString);
		return new Intl.DateTimeFormat("ko-KR", {
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
		}).format(date);
	}

	// 템플릿 목록 로드
	async function loadTemplates() {
		isLoading = true;
		error = "";

		try {
			const response = await fetch("/api/contracts");
			const result = await response.json();

			if (result.success) {
				templates = result.data;
				if (templates.length > 0) {
					selectedTemplateId = templates[0].id;
				}
			} else {
				error = result.error || "템플릿 목록을 불러올 수 없습니다.";
			}
		} catch (e) {
			console.error("템플릿 로드 오류:", e);
			error = "템플릿 목록을 불러오는 중 오류가 발생했습니다.";
		} finally {
			isLoading = false;
		}
	}

	// 기존 계약서 목록 로드
	async function loadExistingContracts() {
		if (!bidId) return;

		isLoadingExisting = true;
		try {
			const response = await fetch(
				`/api/elevator-bids/${bidId}/generated-contracts`,
			);
			const result = await response.json();

			if (result.success) {
				existingContracts = result.data || [];
			} else {
				console.error("기존 계약서 로드 오류:", result.error);
				existingContracts = [];
			}
		} catch (e) {
			console.error("기존 계약서 로드 오류:", e);
			existingContracts = [];
		} finally {
			isLoadingExisting = false;
		}
	}

	// 모달 열릴 때 초기화
	$effect(() => {
		if (show && browser) {
			step = 1;
			error = "";
			generatedContract = null;
			selectedTemplateId = "";
			isEditMode = false;
			editContent = "";
			activeTab = "edit";
			loadTemplates();
			loadExistingContracts();
		}
	});

	// 기존 계약서 보기
	async function viewContract(contract) {
		isLoading = true;
		error = "";

		try {
			const response = await fetch(
				`/api/generated-contracts/${contract.id}`,
			);
			const result = await response.json();

			if (result.success) {
				generatedContract = result.data;
				isEditMode = false;
				step = 3;
			} else {
				error = result.error || "계약서를 불러올 수 없습니다.";
			}
		} catch (e) {
			console.error("계약서 로드 오류:", e);
			error = "계약서를 불러오는 중 오류가 발생했습니다.";
		} finally {
			isLoading = false;
		}
	}

	// 편집 모드 진입
	function startEdit() {
		if (!generatedContract?.generated_content) return;
		editContent = generatedContract.generated_content;
		isEditMode = true;
		activeTab = "edit";
		step = 4;
	}

	// 편집 취소
	function cancelEdit() {
		isEditMode = false;
		editContent = "";
		step = 3;
	}

	// 계약서 저장
	async function saveContract() {
		if (!generatedContract?.id || !editContent.trim()) return;

		isSaving = true;
		error = "";

		try {
			const response = await fetch(
				`/api/generated-contracts/${generatedContract.id}`,
				{
					method: "PUT",
					headers: {
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						generated_content: editContent,
					}),
				},
			);

			const result = await response.json();

			if (result.success) {
				generatedContract = result.data;
				isEditMode = false;
				step = 3;
				// 목록 새로고침
				loadExistingContracts();
			} else {
				error = result.error || "계약서 저장에 실패했습니다.";
			}
		} catch (e) {
			console.error("계약서 저장 오류:", e);
			error = "계약서 저장 중 오류가 발생했습니다.";
		} finally {
			isSaving = false;
		}
	}

	// 계약서 생성
	async function generateContract() {
		if (!selectedTemplateId || !winningCompany) return;

		step = 2;
		isLoading = true;
		error = "";

		try {
			const response = await fetch(
				"/api/elevator-bids/generate-contract",
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
					},
					body: JSON.stringify({
						bid_id: bidId,
						contract_template_id: selectedTemplateId,
						winning_rank: winningCompany.rank,
					}),
				},
			);

			const result = await response.json();

			if (result.success) {
				generatedContract = result.data;
				step = 3;
				onSuccess?.(result.data);
				// 목록 새로고침
				loadExistingContracts();
			} else {
				error = result.error || "계약서 생성에 실패했습니다.";
				step = 1;
			}
		} catch (e) {
			console.error("계약서 생성 오류:", e);
			error = "계약서 생성 중 오류가 발생했습니다.";
			step = 1;
		} finally {
			isLoading = false;
		}
	}

	// PDF 다운로드
	async function downloadPdf() {
		const content = isEditMode
			? editContent
			: generatedContract?.generated_content;
		if (!content || !browser) return;

		try {
			// 동적 import (클라이언트 사이드에서만)
			const html2pdf = (await import("html2pdf.js")).default;

			// 마크다운을 HTML로 변환
			const htmlContent = marked.parse(content);

			// PDF 생성용 컨테이너
			const element = document.createElement("div");
			element.innerHTML = `
				<style>
					* { font-family: 'Noto Sans KR', 'Malgun Gothic', sans-serif; font-size: 12pt; color: #000; }
					h1 { text-align: center; font-size: 24pt; font-weight: bold; margin: 1.5em 0 2em 0; border-bottom: 2px solid #000; padding-bottom: 0.5em; }
					h2 { font-size: 14pt; font-weight: bold; margin: 1.5em 0 0.5em 0; }
					h3 { font-size: 12pt; font-weight: bold; margin: 1em 0 0.5em 0; }
					p { margin: 0.8em 0; line-height: 1.8; text-align: justify; }
					ul, ol { margin: 0.5em 0; padding-left: 2em; }
					li { margin: 0.3em 0; line-height: 1.6; }
					table { width: 100%; border-collapse: collapse; margin: 1em 0; }
					th, td { border: 1px solid #333; padding: 10px; text-align: left; vertical-align: top; }
					th { background-color: #f5f5f5; font-weight: bold; }
					.contract-content { padding: 15mm; max-width: 210mm; margin: 0 auto; background: #fff; }
					strong { font-weight: bold; }
					/* 서명란 스타일 */
					hr { margin: 2em 0; border: none; border-top: 1px solid #ccc; }
				</style>
				<div class="contract-content">${htmlContent}</div>
			`;

			// 파일명 생성
			const filename = `계약서_${generatedContract?.company_name || "계약서"}_${new Date().toISOString().split("T")[0]}.pdf`;

			// PDF 생성 및 다운로드
			await html2pdf()
				.set({
					margin: [15, 15, 15, 15],
					filename: filename,
					image: { type: "jpeg", quality: 0.98 },
					html2canvas: {
						scale: 2,
						useCORS: true,
						letterRendering: true,
					},
					jsPDF: {
						unit: "mm",
						format: "a4",
						orientation: "portrait",
					},
					pagebreak: { mode: "avoid-all" },
				})
				.from(element)
				.save();
		} catch (e) {
			console.error("PDF 다운로드 오류:", e);
			error = "PDF 다운로드 중 오류가 발생했습니다.";
		}
	}

	// DOCX 다운로드
	async function downloadDocx() {
		const content = isEditMode
			? editContent
			: generatedContract?.generated_content;
		if (!content || !browser) return;

		try {
			// 동적 import (클라이언트 사이드에서만)
			const { markdownToDocx, downloadDocxFile } = await import(
				"$lib/utils/markdownToDocx.js"
			);

			// 마크다운을 docx Document로 변환
			const doc = markdownToDocx(content);

			// 파일명 생성
			const filename = `계약서_${generatedContract?.company_name || "계약서"}_${new Date().toISOString().split("T")[0]}.docx`;

			// 다운로드
			await downloadDocxFile(doc, filename);
		} catch (e) {
			console.error("DOCX 다운로드 오류:", e);
			error = "DOCX 다운로드 중 오류가 발생했습니다.";
		}
	}

	// 모달 닫기
	function handleClose() {
		show = false;
		onClose();
	}

	// 다시 생성 (템플릿 선택으로)
	function regenerate() {
		step = 1;
		generatedContract = null;
		error = "";
		isEditMode = false;
		editContent = "";
	}

	// 현재 업체와 일치하는 계약서만 필터링
	let filteredContracts = $derived(
		existingContracts.filter((c) => c.winning_rank === winningCompany?.rank),
	);
</script>

{#if show}
	<div class="modal modal-open">
		<div class="modal-box max-w-4xl max-h-[90vh] flex flex-col">
			<!-- 헤더 -->
			<div class="flex items-center justify-between mb-4">
				<h3 class="font-bold text-lg">
					{#if step === 1}
						계약서 생성 - 템플릿 선택
					{:else if step === 2}
						계약서 생성 중...
					{:else if step === 3}
						계약서 미리보기
					{:else if step === 4}
						계약서 편집
					{/if}
				</h3>
				<button
					class="btn btn-sm btn-circle btn-ghost"
					onclick={handleClose}>✕</button
				>
			</div>

			<!-- 낙찰업체 정보 -->
			{#if winningCompany}
				<div class="bg-base-200 rounded-lg p-3 mb-4">
					<div class="flex items-center gap-4 text-sm">
						<div class="badge badge-primary">
							{winningCompany.rank}순위
						</div>
						<div class="font-semibold">
							{winningCompany.company_name}
						</div>
						<div class="text-gray-500">
							낙찰금액: <span class="font-medium text-primary"
								>{formatCurrency(
									winningCompany.bid_amount,
								)}원</span
							>
						</div>
					</div>
				</div>
			{/if}

			<!-- 에러 메시지 -->
			{#if error}
				<div class="alert alert-error mb-4">
					<svg
						xmlns="http://www.w3.org/2000/svg"
						class="stroke-current shrink-0 h-5 w-5"
						fill="none"
						viewBox="0 0 24 24"
					>
						<path
							stroke-linecap="round"
							stroke-linejoin="round"
							stroke-width="2"
							d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z"
						/>
					</svg>
					<span>{error}</span>
				</div>
			{/if}

			<!-- Step 1: 템플릿 선택 -->
			{#if step === 1}
				<div class="flex-1 overflow-auto">
					{#if isLoading}
						<div class="flex items-center justify-center py-8">
							<span class="loading loading-spinner loading-lg"
							></span>
						</div>
					{:else if templates.length === 0}
						<div class="text-center py-8">
							<p class="text-gray-500 mb-4">
								등록된 계약서 템플릿이 없습니다.
							</p>
							<a
								href="/admin/contracts"
								class="btn btn-primary btn-sm"
							>
								계약서 관리로 이동
							</a>
						</div>
					{:else}
						<!-- 기존 계약서 목록 -->
						{#if filteredContracts.length > 0}
							<div class="mb-6">
								<h4
									class="text-sm font-semibold text-gray-700 mb-3"
								>
									기존 생성된 계약서 ({filteredContracts.length}개)
								</h4>
								<div
									class="border rounded-lg divide-y max-h-48 overflow-y-auto"
								>
									{#each filteredContracts as contract}
										<div
											class="p-3 flex items-center justify-between hover:bg-base-200"
										>
											<div class="flex-1 min-w-0">
												<div
													class="flex items-center gap-2"
												>
													<span
														class="text-sm font-medium truncate"
													>
														{contract.contracts
															?.title ||
															"계약서"}
													</span>
													<span
														class="badge badge-sm badge-ghost"
													>
														{contract.contracts
															?.company_name ||
															"-"}
													</span>
												</div>
												<div
													class="text-xs text-gray-500 mt-1"
												>
													생성:
													{formatDate(
														contract.created_at,
													)}
													{#if contract.updated_at && contract.updated_at !== contract.created_at}
														<span class="mx-1"
															>|</span
														>
														수정:
														{formatDate(
															contract.updated_at,
														)}
													{/if}
												</div>
											</div>
											<div class="flex gap-2">
												<button
													class="btn btn-xs btn-ghost"
													onclick={() =>
														viewContract(contract)}
												>
													보기
												</button>
											</div>
										</div>
									{/each}
								</div>
							</div>
						{:else if isLoadingExisting}
							<div class="mb-6">
								<div
									class="flex items-center gap-2 text-sm text-gray-500"
								>
									<span
										class="loading loading-spinner loading-xs"
									></span>
									기존 계약서 확인 중...
								</div>
							</div>
						{/if}

						<!-- 새 계약서 생성 -->
						<div
							class="border-t pt-4 {filteredContracts.length > 0
								? 'mt-4'
								: ''}"
						>
							<h4
								class="text-sm font-semibold text-gray-700 mb-3"
							>
								새 계약서 생성
							</h4>
							<div class="form-control">
								<label class="label" for="template-select">
									<span class="label-text"
										>계약서 템플릿 선택 *</span
									>
								</label>
								<select
									id="template-select"
									class="select select-bordered w-full"
									bind:value={selectedTemplateId}
								>
									{#each templates as template}
										<option value={template.id}>
											{template.title} ({template.company_name})
										</option>
									{/each}
								</select>
								<label class="label">
									<span class="label-text-alt text-gray-500">
										선택한 템플릿을 기반으로 AI가 계약서를
										생성합니다.
									</span>
								</label>
							</div>
						</div>
					{/if}
				</div>

				<div class="modal-action">
					<button class="btn btn-ghost" onclick={handleClose}
						>취소</button
					>
					<button
						class="btn btn-primary"
						onclick={generateContract}
						disabled={!selectedTemplateId || isLoading}
					>
						새 계약서 생성
					</button>
				</div>
			{/if}

			<!-- Step 2: 생성 중 -->
			{#if step === 2}
				<div
					class="flex-1 flex flex-col items-center justify-center py-12"
				>
					<span
						class="loading loading-spinner loading-lg text-primary mb-4"
					></span>
					<p class="text-gray-600">
						AI가 계약서를 생성하고 있습니다...
					</p>
					<p class="text-sm text-gray-400 mt-2">
						잠시만 기다려주세요.
					</p>
				</div>
			{/if}

			<!-- Step 3: 결과 (미리보기) -->
			{#if step === 3 && generatedContract}
				<div class="flex-1 overflow-hidden flex flex-col">
					<!-- 미리보기 영역 -->
					<div
						class="flex-1 overflow-auto bg-white border rounded-lg p-8 contract-preview"
					>
						{@html marked.parse(
							generatedContract.generated_content,
						)}
					</div>
				</div>

				<div class="modal-action">
					<button class="btn btn-ghost" onclick={regenerate}>
						다시 생성
					</button>
					<button class="btn btn-outline" onclick={startEdit}>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							class="h-5 w-5 mr-1"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
							/>
						</svg>
						편집
					</button>
					<button class="btn btn-primary" onclick={downloadPdf}>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							class="h-5 w-5 mr-1"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
							/>
						</svg>
						PDF
					</button>
					<button class="btn btn-secondary" onclick={downloadDocx}>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							class="h-5 w-5 mr-1"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
							/>
						</svg>
						DOCX
					</button>
					<button class="btn btn-ghost" onclick={handleClose}
						>닫기</button
					>
				</div>
			{/if}

			<!-- Step 4: 편집 -->
			{#if step === 4}
				<div class="flex-1 overflow-hidden flex flex-col">
					<!-- 탭 -->
					<div class="tabs tabs-boxed mb-4">
						<button
							class="tab {activeTab === 'edit'
								? 'tab-active'
								: ''}"
							onclick={() => (activeTab = "edit")}
						>
							편집
						</button>
						<button
							class="tab {activeTab === 'preview'
								? 'tab-active'
								: ''}"
							onclick={() => (activeTab = "preview")}
						>
							미리보기
						</button>
					</div>

					<!-- 편집/미리보기 영역 -->
					{#if activeTab === "edit"}
						<div class="flex-1 min-h-[60vh]">
							<textarea
								bind:value={editContent}
								class="w-full h-full min-h-[60vh] p-4 border rounded-lg font-mono text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary"
								placeholder="마크다운 형식으로 계약서 내용을 편집하세요"
							></textarea>
						</div>
						<p class="text-xs text-gray-500 mt-2 text-right">
							{editContent.length.toLocaleString()}자
						</p>
					{:else}
						<div
							class="flex-1 overflow-auto bg-white border rounded-lg p-8 contract-preview"
						>
							{@html marked.parse(editContent || "")}
						</div>
					{/if}
				</div>

				<div class="modal-action">
					<button
						class="btn btn-ghost"
						onclick={cancelEdit}
						disabled={isSaving}
					>
						취소
					</button>
					<button class="btn btn-outline" onclick={downloadPdf}>
						<svg
							xmlns="http://www.w3.org/2000/svg"
							class="h-5 w-5 mr-1"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
						>
							<path
								stroke-linecap="round"
								stroke-linejoin="round"
								stroke-width="2"
								d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
							/>
						</svg>
						PDF
					</button>
					<button
						class="btn btn-primary"
						onclick={saveContract}
						disabled={isSaving || !editContent.trim()}
					>
						{#if isSaving}
							<span class="loading loading-spinner loading-sm"
							></span>
							저장 중...
						{:else}
							저장
						{/if}
					</button>
				</div>
			{/if}
		</div>
		<div class="modal-backdrop" onclick={handleClose}></div>
	</div>
{/if}

<style>
	.contract-preview :global(h1) {
		text-align: center;
		font-size: 1.5rem;
		font-weight: bold;
		margin: 1em 0 1.5em 0;
		border-bottom: 2px solid #333;
		padding-bottom: 0.5em;
	}
	.contract-preview :global(h2) {
		font-size: 1.1rem;
		font-weight: bold;
		margin: 1.5em 0 0.5em 0;
	}
	.contract-preview :global(h3) {
		font-size: 1rem;
		font-weight: bold;
		margin: 1em 0 0.5em 0;
	}
	.contract-preview :global(p) {
		margin: 0.8em 0;
		line-height: 1.8;
		text-align: justify;
	}
	.contract-preview :global(table) {
		width: 100%;
		border-collapse: collapse;
		margin: 1em 0;
	}
	.contract-preview :global(th),
	.contract-preview :global(td) {
		border: 1px solid #333;
		padding: 8px;
		text-align: left;
		vertical-align: top;
	}
	.contract-preview :global(th) {
		background-color: #f5f5f5;
		font-weight: bold;
	}
	.contract-preview :global(ul),
	.contract-preview :global(ol) {
		margin: 0.5em 0;
		padding-left: 2em;
	}
	.contract-preview :global(li) {
		margin: 0.3em 0;
		line-height: 1.6;
	}
	.contract-preview :global(hr) {
		margin: 2em 0;
		border: none;
		border-top: 1px solid #ccc;
	}
</style>
