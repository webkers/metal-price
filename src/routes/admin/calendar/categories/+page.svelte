<script>
	import { enhance } from '$app/forms';

	let { data, form } = $props();

	// 카테고리 데이터
	let categories = $state(data.categories || []);

	// 모달 상태
	let showModal = $state(false);
	let editingCategory = $state(null);

	// 폼 상태
	let categoryForm = $state({
		name: '',
		color: '#3B82F6',
		description: '',
		sort_order: 0,
		is_active: true
	});

	// 프리셋 색상
	const presetColors = [
		'#3B82F6', // blue
		'#10B981', // green
		'#EF4444', // red
		'#F59E0B', // amber
		'#8B5CF6', // violet
		'#EC4899', // pink
		'#06B6D4', // cyan
		'#84CC16', // lime
		'#6B7280', // gray
		'#F97316'  // orange
	];

	// 모달 열기 (새 카테고리)
	function openCreateModal() {
		editingCategory = null;
		categoryForm = {
			name: '',
			color: '#3B82F6',
			description: '',
			sort_order: categories.length,
			is_active: true
		};
		showModal = true;
	}

	// 모달 열기 (수정)
	function openEditModal(category) {
		editingCategory = category;
		categoryForm = {
			name: category.name || '',
			color: category.color || '#3B82F6',
			description: category.description || '',
			sort_order: category.sort_order || 0,
			is_active: category.is_active ?? true
		};
		showModal = true;
	}

	// 모달 닫기
	function closeModal() {
		showModal = false;
		editingCategory = null;
	}

	// 폼 제출 핸들러
	function handleSubmit() {
		return async ({ result, update }) => {
			if (result.type === 'success') {
				closeModal();
				await update();
				categories = data.categories || [];
			}
		};
	}

	// form 결과에 따른 처리
	$effect(() => {
		if (form?.success) {
			showModal = false;
			editingCategory = null;
		}
	});

	// 데이터 동기화
	$effect(() => {
		categories = data.categories || [];
	});
</script>

<div class="space-y-6">
	<!-- 헤더 -->
	<div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
		<div>
			<div class="flex items-center gap-2 mb-1">
				<a href="/admin/calendar" class="text-blue-600 hover:text-blue-800 text-sm">
					← 캘린더로 돌아가기
				</a>
			</div>
			<h1 class="text-2xl font-bold notion-text-primary">일정 카테고리 관리</h1>
			<p class="notion-text-secondary text-sm mt-1">일정 카테고리를 추가하고 색상을 지정합니다</p>
		</div>
		<button
			onclick={openCreateModal}
			class="notion-button text-sm"
		>
			+ 카테고리 추가
		</button>
	</div>

	<!-- 카테고리 목록 -->
	<div class="notion-card overflow-hidden">
		<div class="overflow-x-auto">
			<table class="w-full">
				<thead>
					<tr class="border-b notion-border bg-gray-50">
						<th class="text-left py-3 px-4 text-sm font-medium notion-text-secondary">색상</th>
						<th class="text-left py-3 px-4 text-sm font-medium notion-text-secondary">카테고리명</th>
						<th class="text-left py-3 px-4 text-sm font-medium notion-text-secondary">설명</th>
						<th class="text-center py-3 px-4 text-sm font-medium notion-text-secondary">순서</th>
						<th class="text-center py-3 px-4 text-sm font-medium notion-text-secondary">상태</th>
						<th class="text-center py-3 px-4 text-sm font-medium notion-text-secondary">작업</th>
					</tr>
				</thead>
				<tbody>
					{#if categories.length === 0}
						<tr>
							<td colspan="6" class="py-12 text-center notion-text-tertiary">
								등록된 카테고리가 없습니다
							</td>
						</tr>
					{:else}
						{#each categories as category}
							<tr class="border-b notion-border hover:bg-gray-50 transition-colors">
								<td class="py-3 px-4">
									<div
										class="w-8 h-8 rounded-lg border"
										style="background-color: {category.color};"
									></div>
								</td>
								<td class="py-3 px-4">
									<span class="font-medium notion-text-primary">{category.name}</span>
								</td>
								<td class="py-3 px-4">
									<span class="text-sm notion-text-secondary">
										{category.description || '-'}
									</span>
								</td>
								<td class="py-3 px-4 text-center">
									<span class="text-sm notion-text-secondary">{category.sort_order}</span>
								</td>
								<td class="py-3 px-4 text-center">
									{#if category.is_active}
										<span class="px-2 py-1 bg-green-100 text-green-700 rounded-full text-xs">활성</span>
									{:else}
										<span class="px-2 py-1 bg-gray-100 text-gray-500 rounded-full text-xs">비활성</span>
									{/if}
								</td>
								<td class="py-3 px-4">
									<div class="flex justify-center gap-2">
										<button
											onclick={() => openEditModal(category)}
											class="px-3 py-1 text-sm border rounded-lg hover:bg-gray-50 transition-colors"
										>
											수정
										</button>
										<form method="POST" action="?/delete" use:enhance>
											<input type="hidden" name="id" value={category.id} />
											<button
												type="submit"
												class="px-3 py-1 text-sm border border-red-200 text-red-600 rounded-lg hover:bg-red-50 transition-colors"
												onclick={(e) => {
													if (!confirm(`'${category.name}' 카테고리를 삭제하시겠습니까?`)) {
														e.preventDefault();
													}
												}}
											>
												삭제
											</button>
										</form>
									</div>
								</td>
							</tr>
						{/each}
					{/if}
				</tbody>
			</table>
		</div>
	</div>

	<!-- 안내 메시지 -->
	<div class="notion-card p-4 bg-blue-50 border-blue-200">
		<h3 class="font-medium text-blue-900 mb-2">카테고리 사용 안내</h3>
		<ul class="text-sm text-blue-800 space-y-1 list-disc list-inside">
			<li>카테고리별로 색상을 지정하여 캘린더에서 일정을 구분할 수 있습니다</li>
			<li>순서를 조정하여 드롭다운 목록에서의 표시 순서를 변경할 수 있습니다</li>
			<li>비활성화된 카테고리는 새 일정 등록 시 선택 목록에 표시되지 않습니다</li>
			<li>해당 카테고리를 사용하는 일정이 있으면 삭제할 수 없습니다</li>
		</ul>
	</div>
</div>

<!-- 카테고리 모달 -->
{#if showModal}
	<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
		<div class="notion-card max-w-md w-full p-6">
			<div class="flex justify-between items-center mb-4">
				<h3 class="text-lg font-bold notion-text-primary">
					{editingCategory ? '카테고리 수정' : '새 카테고리'}
				</h3>
				<button onclick={closeModal} class="p-1 hover:bg-gray-100 rounded">
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>

			<form
				method="POST"
				action={editingCategory ? '?/update' : '?/create'}
				use:enhance={handleSubmit}
				class="space-y-4"
			>
				{#if editingCategory}
					<input type="hidden" name="id" value={editingCategory.id} />
				{/if}

				<div>
					<label class="block text-sm font-medium notion-text-primary mb-1">카테고리명 *</label>
					<input
						type="text"
						name="name"
						bind:value={categoryForm.name}
						class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
						placeholder="카테고리 이름"
						required
					/>
				</div>

				<div>
					<label class="block text-sm font-medium notion-text-primary mb-2">색상 *</label>
					<div class="space-y-3">
						<!-- 프리셋 색상 -->
						<div class="flex flex-wrap gap-2">
							{#each presetColors as color}
								<button
									type="button"
									onclick={() => categoryForm.color = color}
									class="w-8 h-8 rounded-lg border-2 transition-transform hover:scale-110
										{categoryForm.color === color ? 'ring-2 ring-blue-500 ring-offset-2' : 'border-gray-200'}"
									style="background-color: {color};"
								></button>
							{/each}
						</div>
						<!-- 커스텀 색상 -->
						<div class="flex items-center gap-2">
							<input
								type="color"
								name="color"
								bind:value={categoryForm.color}
								class="w-10 h-10 rounded cursor-pointer"
							/>
							<input
								type="text"
								bind:value={categoryForm.color}
								class="flex-1 px-3 py-2 border rounded-lg text-sm font-mono uppercase"
								placeholder="#000000"
							/>
						</div>
					</div>
				</div>

				<div>
					<label class="block text-sm font-medium notion-text-primary mb-1">설명</label>
					<input
						type="text"
						name="description"
						bind:value={categoryForm.description}
						class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
						placeholder="카테고리 설명 (선택)"
					/>
				</div>

				<div class="grid grid-cols-2 gap-4">
					<div>
						<label class="block text-sm font-medium notion-text-primary mb-1">표시 순서</label>
						<input
							type="number"
							name="sort_order"
							bind:value={categoryForm.sort_order}
							min="0"
							class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
						/>
					</div>
					<div>
						<label class="block text-sm font-medium notion-text-primary mb-1">상태</label>
						<select
							name="is_active"
							bind:value={categoryForm.is_active}
							class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
						>
							<option value={true}>활성</option>
							<option value={false}>비활성</option>
						</select>
					</div>
				</div>

				<!-- 미리보기 -->
				<div class="p-3 bg-gray-50 rounded-lg">
					<label class="block text-sm font-medium notion-text-secondary mb-2">미리보기</label>
					<div class="flex items-center gap-3">
						<div
							class="w-4 h-4 rounded-full"
							style="background-color: {categoryForm.color};"
						></div>
						<span class="font-medium">{categoryForm.name || '카테고리명'}</span>
					</div>
					<div
						class="mt-2 text-sm px-2 py-1 rounded inline-block"
						style="background-color: {categoryForm.color}20; border-left: 3px solid {categoryForm.color};"
					>
						이벤트 예시
					</div>
				</div>

				{#if form?.error}
					<div class="p-3 bg-red-50 text-red-600 rounded-lg text-sm">
						{form.error}
					</div>
				{/if}

				<div class="flex gap-2 pt-4">
					<button
						type="button"
						onclick={closeModal}
						class="flex-1 py-2 border rounded-lg hover:bg-gray-50 transition-colors"
					>
						취소
					</button>
					<button
						type="submit"
						class="flex-1 py-2 notion-button"
					>
						{editingCategory ? '수정' : '생성'}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
