<script>
  import { enhance } from '$app/forms';
  let { data } = $props();
  // data가 갱신되면 자동 반영되도록 파생 상태 사용
  let categories = $derived(data.categories || []);
  let name = $state('');
  let slug = $state('');
  let description = $state('');
  let sortOrder = $state(0);
  let errorMsg = $state('');

  function resetForm() {
    name = '';
    slug = '';
    description = '';
    sortOrder = 0;
  }
</script>

<svelte:head>
  <title>카테고리 관리 - Metal Price Admin</title>
</svelte:head>

<div class="max-w-5xl">
  <div class="flex items-center justify-between mb-8">
    <div>
      <h1 class="text-2xl font-bold notion-text-primary mb-2">카테고리 관리</h1>
      <p class="notion-text-secondary">상품을 분류할 카테고리를 추가/수정하세요.</p>
    </div>
    <a href="/admin/items">
      <button class="notion-button-secondary">← 상품 관리</button>
    </a>
  </div>

  <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
    <!-- 새 카테고리 추가 -->
    <form
      method="POST"
      action="?/create"
      use:enhance={({ form, data, cancel, submitter }) => {
        return async ({ result, update }) => {
          if (result.type === 'success') {
            await update();
            resetForm();
            errorMsg = '';
          } else if (result.type === 'failure') {
            errorMsg = result.data?.error || '저장 중 오류가 발생했습니다';
          }
        };
      }}
      class="notion-card"
    >
      <h2 class="text-lg font-semibold notion-text-primary mb-4">새 카테고리</h2>

      <div class="space-y-4">
        <div>
          <label class="block text-sm font-medium notion-text-secondary mb-1">이름 *</label>
          <input name="name" bind:value={name} class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="예: 전선류" required />
        </div>
        <div>
          <label class="block text-sm font-medium notion-text-secondary mb-1">슬러그</label>
          <input name="slug" bind:value={slug} class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="예: cables" />
        </div>
        <div>
          <label class="block text-sm font-medium notion-text-secondary mb-1">설명</label>
          <textarea name="description" bind:value={description} rows="3" class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="카테고리 설명" />
        </div>
        <div>
          <label class="block text-sm font-medium notion-text-secondary mb-1">표시 순서</label>
          <input type="number" name="sort_order" bind:value={sortOrder} class="w-full px-3 py-2 border notion-border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" />
        </div>
        {#if errorMsg}
          <p class="text-sm text-red-600">{errorMsg}</p>
        {/if}
        <div class="flex justify-end">
          <button type="submit" class="notion-button">추가</button>
        </div>
      </div>
    </form>

    <!-- 카테고리 목록 -->
    <div class="notion-card">
      <h2 class="text-lg font-semibold notion-text-primary mb-4">카테고리 목록</h2>
      {#if categories.length === 0}
        <p class="notion-text-secondary">등록된 카테고리가 없습니다.</p>
      {:else}
        <div class="space-y-2">
          {#each categories as c}
            <div class="flex items-center justify-between p-3 border rounded-md notion-border">
              <div>
                <div class="font-medium notion-text-primary">{c.name}</div>
                <div class="text-xs notion-text-tertiary">{c.slug || '-'} · 정렬 {c.sort_order}</div>
              </div>
              <div class="flex items-center gap-2">
                <form method="POST" action="?/toggle" use:enhance={() => ({ result, update }) => update() }>
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="next" value={!c.is_active} />
                  {#if c.is_active}
                    <button class="px-3 py-1 text-xs border border-gray-300 rounded-md hover:bg-gray-50">비활성화</button>
                  {:else}
                    <button class="px-3 py-1 text-xs border border-blue-300 text-blue-700 rounded-md hover:bg-blue-50">활성화</button>
                  {/if}
                </form>
                <form
                  method="POST"
                  action="?/delete"
                  use:enhance={() => ({ result, update }) => update() }
                  on:submit|preventDefault={(e) => {
                  if (confirm(`'${c.name}' 카테고리를 삭제하시겠습니까?\n(연결된 상품의 카테고리는 비워집니다)`)) {
                    e.currentTarget.submit();
                  }
                }}
                >
                  <input type="hidden" name="id" value={c.id} />
                  <button class="px-3 py-1 text-xs border border-red-300 text-red-700 rounded-md hover:bg-red-50">삭제</button>
                </form>
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</div>
