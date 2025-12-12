<script>
  import MobileMenu from '$lib/components/MobileMenu.svelte';

  let mobileMenuOpen = $state(false);

  function toggleMobileMenu() {
    mobileMenuOpen = !mobileMenuOpen;
  }
</script>

<div class="min-h-screen bg-gray-50 flex flex-col">
  <header class="bg-white shadow-sm border-b border-gray-200 sticky top-0 z-50">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="flex justify-between items-center h-20">
        <div class="flex items-center gap-4">
          <a href="/" class="flex items-center">
            <img
              src="/nakyung_logo.png"
              alt="나경산업 로고"
              class="h-10 sm:h-12 w-auto mr-2 sm:mr-3 object-contain"
              loading="lazy"
            />
            <div class="text-slate-600">
              <div class="text-base sm:text-lg font-bold text-slate-800 leading-tight">(주)나경산업</div>
              <div class="text-xs text-slate-500 font-medium tracking-wide hidden sm:block">NAKYUNG INDUSTRIAL</div>
            </div>
          </a>
        </div>

        <nav class="hidden md:flex items-center gap-8">
          <a href="/" class="text-slate-700 hover:text-blue-600 font-medium transition-colors">홈</a>
          <a href="/items" class="text-slate-700 hover:text-blue-600 font-medium transition-colors">제품 목록</a>
          <a href="/about" class="text-slate-700 hover:text-blue-600 font-medium transition-colors">회사소개</a>
          <a href="/contact" class="text-slate-700 hover:text-blue-600 font-medium transition-colors">문의</a>
          <a href="/admin" class="bg-slate-800 text-white px-4 py-2 rounded-lg hover:bg-slate-700 transition-colors">관리자</a>
        </nav>

        <button onclick={toggleMobileMenu} class="md:hidden p-2 rounded-lg hover:bg-gray-100" aria-label="모바일 메뉴 열기">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>
    </div>
  </header>

  <main class="flex-1">
    <slot />
  </main>

  <footer class="bg-slate-900 text-white py-12">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div class="grid md:grid-cols-3 gap-8 mb-8">
        <div>
          <div class="flex items-center gap-2 mb-4">
            <div class="text-2xl font-bold">NK</div>
            <div>
              <div class="text-sm font-medium">(주)나경산업</div>
              <div class="text-xs text-slate-400">NAKYUNG INDUSTRIAL</div>
            </div>
          </div>
          <p class="text-slate-400 leading-relaxed">
            신속 수거와 대규모 처리 역량으로 업계가 인정하는 파트너입니다.
          </p>
        </div>

        <div>
          <h4 class="font-semibold mb-4">서비스</h4>
          <ul class="space-y-2 text-slate-400">
            <li><a href="/items" class="hover:text-white transition-colors">고철 제품</a></li>
            <li><a href="/#calculator" class="hover:text-white transition-colors">가격 견적</a></li>
            <li><a href="/about" class="hover:text-white transition-colors">회사소개</a></li>
          </ul>
        </div>

        <div>
          <h4 class="font-semibold mb-4">연락처</h4>
          <ul class="space-y-2 text-slate-400">
            <li>전화: 031-9470386</li>
            <li>핸드폰: 010-9111-5521</li>
            <li>이메일: nkmetal2025@naver.com</li>
          </ul>
        </div>
      </div>

      <div class="border-t border-slate-700 pt-8 text-center">
        <p class="text-slate-400">
          © 2024 NK (주)나경산업. All rights reserved.
        </p>
      </div>
    </div>
  </footer>

  <MobileMenu bind:isOpen={mobileMenuOpen} />
</div>
