<script>
	let { isOpen = $bindable(false) } = $props();

	function closeMenu() {
		isOpen = false;
	}
</script>

<!-- Mobile Menu Overlay -->
{#if isOpen}
	<div class="fixed inset-0 z-50 lg:hidden">
		<!-- Backdrop -->
		<div class="fixed inset-0 bg-black/50" onclick={closeMenu}></div>

		<!-- Menu Panel -->
		<div class="fixed top-0 right-0 h-full w-80 max-w-sm bg-white shadow-xl">
			<!-- Header -->
			<div class="flex items-center justify-between p-6 border-b border-gray-200">
				<div class="flex items-center">
					<div class="text-2xl font-bold text-slate-800">NK</div>
					<div class="ml-2 text-slate-600">
						<div class="text-sm font-medium leading-tight">(주)나경산업</div>
						<div class="text-xs text-slate-500">NAKYUNG INDUSTRIAL</div>
					</div>
				</div>
				<button
					onclick={closeMenu}
					class="p-2 rounded-lg hover:bg-gray-100"
				>
					<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
					</svg>
				</button>
			</div>

			<!-- Navigation Links -->
			<nav class="p-6">
				<ul class="space-y-4">
					<li>
						<a
							href="/"
							onclick={closeMenu}
							class="block text-lg font-medium text-slate-700 hover:text-blue-600 py-3 border-b border-gray-100 transition-colors"
						>
							홈
						</a>
					</li>
					<li>
						<a
							href="/items"
							onclick={closeMenu}
							class="block text-lg font-medium text-slate-700 hover:text-blue-600 py-3 border-b border-gray-100 transition-colors"
						>
							제품 목록
						</a>
					</li>
					<li>
						<a
							href="/about"
							onclick={closeMenu}
							class="block text-lg font-medium text-slate-700 hover:text-blue-600 py-3 border-b border-gray-100 transition-colors"
						>
							회사소개
						</a>
					</li>
					<li>
						<a
							href="/contact"
							onclick={closeMenu}
							class="block text-lg font-medium text-slate-700 hover:text-blue-600 py-3 border-b border-gray-100 transition-colors"
						>
							문의
						</a>
					</li>
					<li class="pt-4">
						<a
							href="/admin"
							onclick={closeMenu}
							class="block bg-slate-800 text-white text-center font-semibold py-3 px-6 rounded-lg hover:bg-slate-700 transition-colors"
						>
							관리자
						</a>
					</li>
				</ul>
			</nav>

			<!-- Contact Info -->
			<div class="absolute bottom-0 left-0 right-0 p-6 bg-gray-50 border-t border-gray-200">
				<div class="text-sm text-slate-600">
					<div class="font-semibold mb-2">연락처</div>
					<div>전화: 02-1234-5678</div>
					<div>이메일: info@nakyung.co.kr</div>
				</div>
			</div>
		</div>
	</div>
{/if}