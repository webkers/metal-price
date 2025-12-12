<script>
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { auth, user, profile, isLoading } from '$lib/stores/auth';
	import { browser } from '$app/environment';

	let { data } = $props();

	const navItems = [
		{ href: '/admin', label: '대시보드', icon: '📊', description: '전체 현황 보기' },
		{ href: '/admin/prices', label: '금속 단가 관리', icon: '💰', description: '가격 정보 관리' },
		{ href: '/admin/items', label: '상품 관리', icon: '📦', description: '고철 상품 관리' },
		{ href: '/admin/categories', label: '카테고리 관리', icon: '🗂️', description: '상품 분류 관리' },
		{ href: '/admin/incoming', label: '입고 관리', icon: '📥', description: '입고 내역 관리' },
		{ href: '/admin/cashbook', label: '입출금 관리', icon: '💵', description: '입출금 내역 관리' },
		{ href: '/admin/calendar', label: '일정 관리', icon: '📅', description: '캘린더 일정 관리' },
		{ href: '/admin/settings', label: '설정', icon: '⚙️', description: '시스템 설정' }
	];

	let currentPath = $derived($page.url.pathname);

	// 서버에서 받은 데이터 또는 클라이언트 스토어 데이터 사용
	let userData = $derived(data?.user || $user);
	let profileData = $derived(data?.profile || $profile);
	let loading = $derived($isLoading);

	// 사용자 표시명과 이메일 처리
	let displayName = $derived(
		profileData?.display_name ||
		profileData?.name ||
		userData?.user_metadata?.name ||
		userData?.user_metadata?.full_name ||
		'관리자'
	);

	let displayEmail = $derived(userData?.email || 'admin@example.com');

	// 세션 모니터링 및 자동 갱신
	let sessionCheckInterval = null;

	// 컴포넌트 마운트 시 인증 스토어 초기화 및 세션 모니터링 시작
	onMount(() => {
		if (data?.session && !$user) {
			auth.initialize();
		}

		// 관리자 페이지에서 5분마다 세션 유효성 검사
		if (browser) {
			sessionCheckInterval = setInterval(async () => {
				const isTokenValid = await auth.checkAndRefreshToken();
				if (!isTokenValid) {
					console.warn('🚨 세션 만료 감지 - 로그인 페이지로 리다이렉트');
					clearInterval(sessionCheckInterval);
					await goto('/login?error=session_expired&redirectTo=' + encodeURIComponent($page.url.pathname));
				}
			}, 5 * 60 * 1000); // 5분마다
		}

		// 정리 함수 반환
		return () => {
			if (sessionCheckInterval) {
				clearInterval(sessionCheckInterval);
			}
		};
	});

	// 로그아웃 처리
	async function handleSignOut() {
		try {
			const { error } = await auth.signOut();
			if (error) {
				console.error('로그아웃 에러:', error);
				return;
			}

			// 로그인 페이지로 리다이렉트
			await goto('/login');
		} catch (error) {
			console.error('로그아웃 처리 중 오류:', error);
		}
	}
</script>

<div class="flex min-h-screen">
	<!-- Sidebar -->
	<div class="notion-sidebar w-64 p-4">
		<div class="mb-8">
			<!-- Company Logo & Brand -->
			<div class="flex items-center gap-3 mb-4 p-3 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg border border-blue-100">
				<div class="w-10 h-10 bg-white rounded-lg flex items-center justify-center p-2 shadow-sm border border-blue-200/30">
					<img
						src="/nakyung_logo.png"
						alt="나경산업 로고"
						class="w-full h-full object-contain"
						loading="lazy"
					/>
				</div>
				<div class="flex-1 min-w-0">
					<h1 class="text-lg font-bold notion-text-primary leading-tight truncate">나경산업</h1>
					<p class="notion-text-secondary text-xs font-medium">NAKYUNG INDUSTRIAL</p>
				</div>
			</div>

			<!-- Admin Section -->
			<div class="px-3">
				<h2 class="text-base font-semibold notion-text-primary mb-1">관리자 대시보드</h2>
				<p class="notion-text-secondary text-sm">고철 견적 관리 시스템</p>
			</div>
		</div>

		<nav class="space-y-2">
			{#each navItems as item}
				<a
					href={item.href}
					class="notion-nav-item group {currentPath === item.href ? 'active' : ''}"
				>
					<div class="flex items-center gap-3 w-full">
						<span class="text-lg transition-transform group-hover:scale-110">{item.icon}</span>
						<div class="flex-1 min-w-0">
							<div class="font-medium text-sm truncate">{item.label}</div>
							{#if item.description}
								<div class="text-xs opacity-70 truncate notion-text-tertiary">{item.description}</div>
							{/if}
						</div>
					</div>
				</a>
			{/each}
		</nav>

		<div class="mt-auto pt-8">
			<div class="notion-card p-3">
				{#if loading}
					<div class="flex items-center gap-3">
						<div class="w-8 h-8 bg-gray-200 rounded-full flex items-center justify-center animate-pulse">
							<span class="text-sm">👤</span>
						</div>
						<div class="flex-1">
							<div class="h-3 bg-gray-200 rounded animate-pulse mb-1"></div>
							<div class="h-2 bg-gray-200 rounded animate-pulse w-3/4"></div>
						</div>
					</div>
				{:else}
					<div class="flex items-center gap-3 mb-3">
						<div class="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center">
							<span class="text-sm">👤</span>
						</div>
						<div class="flex-1 min-w-0">
							<p class="notion-text-primary text-sm font-medium truncate" title={displayName}>
								{displayName}
							</p>
							<p class="notion-text-tertiary text-xs truncate" title={displayEmail}>
								{displayEmail}
							</p>
						</div>
					</div>
					<button
						onclick={handleSignOut}
						class="w-full text-left px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded transition-colors duration-200 flex items-center gap-2"
					>
						<span>🚪</span>
						<span>로그아웃</span>
					</button>
				{/if}
			</div>
		</div>
	</div>

	<!-- Main Content -->
	<div class="flex-1 p-8 notion-bg-secondary">
		<slot />
	</div>
</div>

<style>
	:global(.notion-sidebar) {
		position: relative;
		display: flex;
		flex-direction: column;
	}

	/* Mobile responsive design */
	@media (max-width: 768px) {
		.notion-sidebar {
			width: 100%;
			min-height: auto;
			border-right: none;
			border-bottom: 1px solid var(--color-notion-border);
			padding: 1rem;
		}

		:global(.flex.min-h-screen) {
			flex-direction: column;
		}

		/* Mobile logo adjustments */
		.notion-sidebar .mb-8 {
			margin-bottom: 1.5rem;
		}

		/* Compact mobile navigation */
		.notion-nav-item {
			padding: 0.75rem;
		}

		.notion-nav-item .text-lg {
			font-size: 1rem;
		}

		/* Mobile user profile area */
		.mt-auto {
			margin-top: 1rem;
			padding-top: 1rem;
		}
	}

	/* Enhanced hover effects for desktop */
	@media (min-width: 769px) {
		.notion-nav-item:hover {
			transform: translateX(2px);
			transition: all 0.2s ease;
		}
	}
</style>
