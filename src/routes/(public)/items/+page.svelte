<script>
  /** @type {import('./$types').PageData} */
  let { data } = $props();

  let searchTerm = $state('');
  let sortBy = $state('name');
  let selectedCategoryId = $state('');

  let items = $derived(data?.items || []);
  let categories = $derived(data?.categories || []);

  $effect(() => {
    console.log('📊 클라이언트 data 확인:', data);
    console.log('📦 items 데이터:', items);
  });

  let filteredItems = $state([]);

  function updateFilteredItems() {
    let result = items.filter((item) => {
      const matchesSearch =
        !searchTerm ||
        (item.item_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.description || '').toLowerCase().includes(searchTerm.toLowerCase());

      const matchesCategory = !selectedCategoryId || item.category_id === selectedCategoryId;

      return matchesSearch && matchesCategory;
    });

    switch (sortBy) {
      case 'name':
        result.sort((a, b) => (a.item_name || '').localeCompare(b.item_name || ''));
        break;
      case 'created_at':
        result.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        break;
      case 'composition':
        result.sort((a, b) => {
          const aMetals = Object.keys(a.composition || {}).length;
          const bMetals = Object.keys(b.composition || {}).length;
          return bMetals - aMetals;
        });
        break;
    }

    filteredItems = result;
  }

  $effect(() => {
    updateFilteredItems();
  });

  let statistics = $derived(() => {
    const totalItems = items.length;
    const filteredCount = filteredItems.length;
    const metalCounts = {};

    items.forEach((item) => {
      if (item.composition) {
        Object.keys(item.composition).forEach((metal) => {
          if (metal !== 'plastic' && metal !== 'others') {
            metalCounts[metal] = (metalCounts[metal] || 0) + 1;
          }
        });
      }
    });

    return {
      totalItems,
      filteredCount,
      metalCounts,
    };
  });

  function clearAllFilters() {
    searchTerm = '';
    selectedCategoryId = '';
    sortBy = 'name';
  }

  function formatDefaultWeight(weight) {
    if (weight === null || weight === undefined) {
      return null;
    }

    const parsed = Number(weight);
    if (Number.isFinite(parsed)) {
      const minimumFractionDigits = parsed % 1 === 0 ? 0 : 1;
      return parsed.toLocaleString('ko-KR', {
        minimumFractionDigits,
        maximumFractionDigits: 2,
      });
    }

    return String(weight);
  }
</script>

<svelte:head>
  <title>고철 목록 - Metal Price</title>
  <meta name="description" content="다양한 고철 품목 정보를 확인해보세요." />
</svelte:head>

<section class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
  <div class="flex justify-between items-start">
    <div>
      <h1 class="text-3xl font-bold text-slate-900 mb-2">고철 품목 목록</h1>
      <p class="text-slate-600">{statistics.totalItems}개의 고철 품목 정보를 확인해보세요</p>
    </div>
    <div class="bg-white border border-gray-200 rounded-2xl p-4 text-center shadow-sm min-w-[200px]">
      <div class="text-2xl font-bold text-blue-600">{statistics.filteredCount}</div>
      <div class="text-sm text-slate-700">검색 결과</div>
      {#if statistics.filteredCount !== statistics.totalItems}
        <div class="text-xs text-slate-500 mt-1">전체 {statistics.totalItems}개</div>
      {/if}
    </div>
  </div>

  <div class="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
    <div class="flex flex-col lg:flex-row gap-4 mb-4">
      <div class="flex-1">
        <div class="relative">
          <input
            type="text"
            bind:value={searchTerm}
            placeholder="고철 품목명이나 설명으로 검색..."
            class="w-full pl-10 pr-4 py-2 rounded-md border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <svg
            class="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>
      </div>

      <div class="lg:w-48">
        <select
          bind:value={sortBy}
          class="w-full py-2 px-3 rounded-md border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="name">이름순</option>
          <option value="created_at">최신순</option>
          <option value="composition">금속 종류순</option>
        </select>
      </div>

      <div class="lg:w-64">
        <select
          bind:value={selectedCategoryId}
          class="w-full py-2 px-3 rounded-md border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="">전체 카테고리</option>
          {#each categories as c}
            <option value={c.id}>{c.name}</option>
          {/each}
        </select>
      </div>
    </div>
  </div>

  {#if filteredItems.length === 0}
    <div class="text-center py-16">
      <div class="rounded-2xl border border-gray-200 bg-white shadow-sm max-w-md mx-auto p-8">
        <div class="text-5xl mb-4">🔍</div>
        <h3 class="text-2xl font-semibold text-slate-900 mb-2">
          {searchTerm || selectedCategoryId ? '검색 결과가 없습니다' : '등록된 고철 품목이 없습니다'}
        </h3>
        <p class="text-slate-600 mb-6">
          {#if searchTerm || selectedCategoryId}
            검색 조건을 변경하거나 필터를 초기화해보세요.
          {:else}
            관리자가 품목을 등록할 때까지 기다려주세요.
          {/if}
        </p>
        {#if searchTerm || selectedCategoryId}
          <div class="flex flex-col sm:flex-row gap-3 justify-center">
            <button class="bg-slate-900 text-white px-4 py-2 rounded-md" onclick={clearAllFilters}>
              모든 필터 초기화
            </button>
            <a href="/" class="border border-gray-300 bg-white hover:bg-gray-50 text-slate-700 rounded-md px-4 py-2">
              메인으로 돌아가기
            </a>
          </div>
        {/if}
      </div>
    </div>
  {:else}
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
      {#each filteredItems as item}
        {@const defaultWeightLabel = formatDefaultWeight(item.default_weight)}
        <article class="group bg-white border border-gray-200 rounded-2xl shadow-sm hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1">
          {#if item.image_url}
            <figure class="px-4 pt-4">
              <img
                src={item.image_url}
                alt={item.item_name}
                class="rounded-xl h-48 w-full object-contain group-hover:scale-105 transition-transform duration-300"
                loading="lazy"
              />
            </figure>
          {:else}
            <figure class="px-4 pt-4">
              <div class="bg-gradient-to-br from-gray-100 to-gray-200 rounded-xl h-48 w-full flex items-center justify-center group-hover:from-blue-50 group-hover:to-blue-100 transition-colors duration-300">
                <svg class="w-16 h-16 text-gray-400 group-hover:text-blue-400 transition-colors duration-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
              </div>
            </figure>
          {/if}

          <div class="p-4 space-y-3">
            <h2 class="text-lg font-semibold text-slate-900 group-hover:text-blue-600 transition-colors duration-300">
              {item.item_name}
            </h2>

            {#if item.description}
              <p class="text-sm text-slate-600 line-clamp-2">
                {item.description}
              </p>
            {/if}

            {#if defaultWeightLabel}
              <div class="flex items-baseline gap-2 text-sm">
                <span class="font-medium text-slate-800">기본 중량</span>
                <span class="text-slate-600">{defaultWeightLabel}kg</span>
              </div>
            {/if}
          </div>
        </article>
      {/each}
    </div>

    <div class="text-center">
      <div class="inline-flex items-center px-4 py-2 bg-white border border-gray-200 rounded-lg shadow-sm text-sm text-slate-600">
        <svg class="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/>
        </svg>
        총 {filteredItems.length}개의 품목
        {#if searchTerm || selectedCategoryId}
          <span class="ml-2 px-2 py-1 bg-blue-50 text-blue-800 rounded-full text-xs border border-blue-200">
            필터 적용됨
          </span>
        {/if}
      </div>
    </div>
  {/if}
</section>
