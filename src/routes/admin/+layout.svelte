<script>
	import { page } from '$app/stores';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { auth, user, profile, isLoading } from '$lib/stores/auth';

	let { data } = $props();

	const navItems = [
		{ href: '/admin', label: '대시보드', icon: '📊' },
		{ href: '/admin/prices', label: '금속 단가 관리', icon: '💰' },
		{ href: '/admin/items', label: '상품 관리', icon: '📦' },
		{ href: '/admin/settings', label: '설정', icon: '⚙️' }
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

	// 컴포넌트 마운트 시 인증 스토어 초기화
	onMount(() => {
		if (data?.session && !$user) {
			auth.initialize();
		}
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
			<h1 class="text-xl font-bold notion-text-primary mb-1">Metal Price Admin</h1>
			<p class="notion-text-secondary text-sm">관리자 대시보드</p>
		</div>

		<nav class="space-y-1">
			{#each navItems as item}
				<a
					href={item.href}
					class="notion-nav-item {currentPath === item.href ? 'active' : ''}"
				>
					<span class="text-base">{item.icon}</span>
					<span>{item.label}</span>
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

	@media (max-width: 768px) {
		.notion-sidebar {
			width: 100%;
			min-height: auto;
			border-right: none;
			border-bottom: 1px solid var(--color-notion-border);
		}

		:global(.flex.min-h-screen) {
			flex-direction: column;
		}
	}
</style>