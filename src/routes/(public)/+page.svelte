<script>
  import PriceCalculator from '$lib/components/PriceCalculator.svelte';
</script>

<svelte:head>
  <title>NK 나경산업 - 고철 가격 견적 시스템</title>
  <meta name="description" content="신속 수거와 대량 처리 역량을 갖춘 NK 나경산업과 함께 정확하고 투명한 고철 견적을 확인해보세요." />
</svelte:head>

<section class="relative bg-gradient-to-br from-slate-900 via-slate-800 to-blue-900 text-white py-20 lg:py-32">
  <div class="absolute inset-0 bg-black/20"></div>
  <div class="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
    <div class="text-center">
      <h1 class="text-4xl md:text-6xl font-bold mb-6 leading-tight">
        <span class="block">고철 산업의</span>
        <span class="text-sky-400">신뢰할 수 있는 파트너</span>
      </h1>
      <p class="text-xl md:text-2xl text-slate-300 mb-8 max-w-3xl mx-auto leading-relaxed">
        신속한 수거와 대량 처리 역량으로 정확하고 투명한 고철 가격을 제공합니다
      </p>
      <div class="flex flex-col sm:flex-row gap-4 justify-center">
        <a href="#calculator" class="bg-sky-500 hover:bg-sky-600 text-white px-8 py-4 rounded-xl font-semibold text-lg transition-colors shadow-lg">
          문의하기
        </a>
        <a href="/items" class="border-2 border-white text-white hover:bg-white hover:text-slate-900 px-8 py-4 rounded-xl font-semibold text-lg transition-colors">
          제품 둘러보기
        </a>
      </div>
    </div>
  </div>
  <div class="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-gray-50 to-transparent"></div>
</section>

<section class="py-16 lg:py-20">
  <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
    <div class="text-center mb-16">
      <h2 class="text-3xl md:text-4xl font-bold text-slate-900 mb-4">왜 NK 나경산업인가?</h2>
      <p class="text-xl text-slate-600 max-w-2xl mx-auto">
        고철 산업 전문 기업으로서 맞춤형 수거, 대량 처리, 데이터 기반 물류로 최고의 서비스를 제공합니다
      </p>
    </div>

    <div class="grid md:grid-cols-3 gap-8">
      <article class="text-center p-8 rounded-2xl bg-white shadow-sm hover:shadow-lg transition-shadow">
        <div class="w-16 h-16 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-6 text-2xl">
          📊
        </div>
        <h3 class="text-xl font-bold text-slate-900 mb-4">정확한 견적</h3>
        <p class="text-slate-600 leading-relaxed">
          실시간 시장 가격을 반영한 투명한 견적 시스템과 데이터 리포트를 제공합니다.
        </p>
      </article>

      <article class="text-center p-8 rounded-2xl bg-white shadow-sm hover:shadow-lg transition-shadow">
        <div class="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto mb-6 text-2xl">
          🚚
        </div>
        <h3 class="text-xl font-bold text-slate-900 mb-4">신속한 수거</h3>
        <p class="text-slate-600 leading-relaxed">
          전국 24시간 수거 네트워크와 관제 시스템으로 긴급 요청에도 즉각 대응합니다.
        </p>
      </article>

      <article class="text-center p-8 rounded-2xl bg-white shadow-sm hover:shadow-lg transition-shadow">
        <div class="w-16 h-16 bg-purple-100 text-purple-600 rounded-full flex items-center justify-center mx-auto mb-6 text-2xl">
          🏗️
        </div>
        <h3 class="text-xl font-bold text-slate-900 mb-4">대량 처리 설비</h3>
        <p class="text-slate-600 leading-relaxed">
          10,000㎡ 스마트 공장과 시간당 60톤 이상의 처리 설비로 대규모 물량도 안정적으로 소화합니다.
        </p>
      </article>
    </div>
  </div>
</section>

<section class="py-16 lg:py-20 bg-gradient-to-r from-slate-800 to-blue-900 text-white">
  <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
    <h2 class="text-3xl md:text-4xl font-bold mb-6">더 자세한 정보가 필요하신가요?</h2>
    <p class="text-xl text-slate-300 mb-8 max-w-2xl mx-auto">
      전체 고철 제품 목록을 확인하거나 프로젝트 맞춤 상담을 요청해 주세요.
    </p>
    <div class="flex flex-col sm:flex-row gap-4 justify-center">
      <a href="/items" class="bg-white text-slate-900 hover:bg-gray-100 px-8 py-4 rounded-xl font-semibold text-lg transition-colors">
        전체 제품 목록 보기
      </a>
      <a href="/contact" class="border-2 border-white text-white hover:bg-white hover:text-slate-900 px-8 py-4 rounded-xl font-semibold text-lg transition-colors">
        문의하기
      </a>
    </div>
  </div>
</section>
