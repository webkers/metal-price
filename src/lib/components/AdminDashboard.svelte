<!-- AdminDashboard.svelte -->
<script>
	import { onMount } from 'svelte';
	import { auth, profile } from '$lib/stores/auth';
	import MetricsCard from './MetricsCard.svelte';
	import ActivityFeed from './ActivityFeed.svelte';
	import SystemStatus from './SystemStatus.svelte';

	// Props for dashboard data
	let {
		metrics = {
			totalMetals: 12,
			totalProducts: 45,
			lastUpdate: '2024-01-15 14:30',
			todayQuotes: 28
		},
		recentActivities = [
			{ id: 1, action: '구리 단가 업데이트', time: '5분 전', type: 'price' },
			{ id: 2, action: '폐전선 상품 등록', time: '1시간 전', type: 'product' },
			{ id: 3, action: '철 단가 업데이트', time: '3시간 전', type: 'price' }
		]
	} = $props();

	// Navigation state
	let isMobileMenuOpen = $state(false);

	// Navigation items
	const navItems = [
		{ label: '대시보드', href: '/admin', icon: '📊', active: true },
		{ label: '금속 단가 관리', href: '/admin/prices', icon: '💰', active: false },
		{ label: '상품 관리', href: '/admin/items', icon: '📦', active: false },
		{ label: '엘리베이터 입찰', href: '/admin/elevator-bids', icon: '🛗', active: false },
		{ label: '견적 내역', href: '/admin/quotes', icon: '📋', active: false },
		{ label: '설정', href: '/admin/settings', icon: '⚙️', active: false }
	];

	// Quick actions
	const quickActions = [
		{ label: '금속 단가 추가', href: '/admin/prices/new', variant: 'btn-primary' },
		{ label: '상품 등록', href: '/admin/items/new', variant: 'btn-secondary' },
		{ label: '일괄 업데이트', href: '/admin/bulk-update', variant: 'btn-accent' }
	];

	// Activity type styling
	const getActivityBadge = (type) => {
		switch (type) {
			case 'price': return 'badge-warning';
			case 'product': return 'badge-success';
			case 'quote': return 'badge-info';
			default: return 'badge-neutral';
		}
	};

	// Handle mobile menu toggle
	function toggleMobileMenu() {
		isMobileMenuOpen = !isMobileMenuOpen;
	}

	// Handle logout
	async function handleLogout() {
		await auth.signOut();
		window.location.href = '/login';
	}
</script>

<!-- Main Dashboard Layout -->
<div class="drawer lg:drawer-open">
	<!-- Mobile Menu Toggle -->
	<input
		id="admin-drawer"
		type="checkbox"
		class="drawer-toggle"
		bind:checked={isMobileMenuOpen}
	/>

	<!-- Main Content Area -->
	<div class="drawer-content flex flex-col">
		<!-- Top Navigation Bar -->
		<div class="navbar bg-base-100 shadow-sm border-b border-base-200">
			<div class="navbar-start">
				<!-- Mobile Menu Button -->
				<label
					for="admin-drawer"
					class="btn btn-square btn-ghost lg:hidden"
					onclick={toggleMobileMenu}
				>
					<svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path>
					</svg>
				</label>

				<!-- Page Title -->
				<h1 class="text-xl font-bold ml-4 lg:ml-0">관리자 대시보드</h1>
			</div>

			<div class="navbar-end">
				<!-- User Profile -->
				<div class="dropdown dropdown-end">
					<div tabindex="0" role="button" class="btn btn-ghost btn-circle avatar">
						<div class="w-10 rounded-full bg-primary text-primary-content flex items-center justify-center">
							{#if $profile?.avatar_url}
								<img src={$profile.avatar_url} alt="Profile" class="w-10 h-10 rounded-full" />
							{:else}
								<span class="text-sm font-semibold">{$profile?.full_name?.charAt(0) || '관'}</span>
							{/if}
						</div>
					</div>
					<ul tabindex="0" class="menu menu-sm dropdown-content mt-3 z-[1] p-2 shadow bg-base-100 rounded-box w-52 border border-base-200">
						<li><a href="/profile">프로필</a></li>
						<li><a href="/admin/settings">설정</a></li>
						<li><button onclick={handleLogout}>로그아웃</button></li>
					</ul>
				</div>
			</div>
		</div>

		<!-- Main Dashboard Content -->
		<main class="flex-1 p-6 bg-base-200/50">
			<!-- Key Metrics Section -->
			<section class="mb-8 fade-in-up">
				<h2 class="text-2xl font-semibold mb-6 text-base-content">주요 지표</h2>
				<div class="stats stats-vertical lg:stats-horizontal shadow-sm bg-base-100 w-full border border-base-200">
					<MetricsCard
						title="총 금속 종류"
						value={metrics.totalMetals}
						description="등록된 금속 유형"
						icon="⚗️"
						color="primary"
					/>
					<MetricsCard
						title="총 상품 수"
						value={metrics.totalProducts}
						description="등록된 고철 상품"
						icon="📦"
						color="secondary"
						trend="+3"
						trendDirection="up"
					/>
					<MetricsCard
						title="오늘 견적 요청"
						value={metrics.todayQuotes}
						description="금일 처리된 견적"
						icon="📋"
						color="accent"
						trend="+12%"
						trendDirection="up"
					/>
					<MetricsCard
						title="최근 업데이트"
						value={metrics.lastUpdate}
						description="마지막 단가 갱신"
						icon="🕒"
						color="info"
					/>
				</div>
			</section>

			<!-- Quick Actions Section -->
			<section class="mb-8">
				<h2 class="text-2xl font-semibold mb-6 text-base-content">빠른 실행</h2>
				<div class="flex flex-wrap gap-4">
					{#each quickActions as action}
						<a href={action.href} class="btn {action.variant} btn-lg">
							{action.label}
						</a>
					{/each}
				</div>
			</section>

			<!-- Content Grid -->
			<div class="admin-grid">
				<!-- Recent Activities -->
				<div class="xl:col-span-2">
					<ActivityFeed activities={recentActivities} />
				</div>

				<!-- System Status & Analytics -->
				<div class="xl:col-span-1">
					<SystemStatus />
				</div>
			</div>
		</main>
	</div>

	<!-- Sidebar Navigation -->
	<div class="drawer-side">
		<label for="admin-drawer" aria-label="close sidebar" class="drawer-overlay"></label>
		<aside class="min-h-full w-64 bg-base-100 admin-sidebar custom-scrollbar">
			<!-- Logo/Brand -->
			<div class="p-6 border-b border-base-200 bg-gradient-to-r from-primary/5 to-secondary/5">
				<div class="flex items-center gap-3">
					<div class="w-12 h-12 bg-white rounded-lg flex items-center justify-center p-1.5 shadow-sm border border-primary/10">
						<img
							src="/nakyung_logo.png"
							alt="나경산업 로고"
							class="w-full h-full object-contain"
							loading="lazy"
						/>
					</div>
					<div>
						<h1 class="text-xl font-bold text-primary">나경산업</h1>
						<p class="text-xs text-base-content/60">고철 견적 관리 시스템</p>
					</div>
				</div>
			</div>

			<!-- Navigation Menu -->
			<nav class="p-4 flex-1">
				<ul class="menu menu-lg w-full space-y-1">
					{#each navItems as item}
						<li>
							<a
								href={item.href}
								class="rounded-lg transition-all duration-200 hover:bg-primary/10 {item.active ? 'bg-primary/15 text-primary font-semibold border-r-2 border-primary' : ''}"
							>
								<span class="text-lg">{item.icon}</span>
								<span class="font-medium">{item.label}</span>
								{#if item.active}
									<span class="ml-auto w-2 h-2 bg-primary rounded-full"></span>
								{/if}
							</a>
						</li>
					{/each}
				</ul>

				<!-- Quick Stats in Sidebar -->
				<div class="mt-8 p-4 bg-base-200/50 rounded-lg">
					<h3 class="text-sm font-semibold text-base-content/70 mb-3">오늘의 현황</h3>
					<div class="space-y-2">
						<div class="flex justify-between text-sm">
							<span>견적 요청</span>
							<span class="font-semibold text-accent">{metrics.todayQuotes}</span>
						</div>
						<div class="flex justify-between text-sm">
							<span>활성 상품</span>
							<span class="font-semibold text-success">{metrics.totalProducts}</span>
						</div>
					</div>
				</div>
			</nav>

			<!-- Sidebar Footer -->
			<div class="p-4 border-t border-base-200">
				<div class="bg-gradient-to-r from-base-200 to-base-300 rounded-lg p-3">
					<div class="flex items-center justify-between">
						<div>
							<div class="text-xs text-base-content/70">시스템 상태</div>
							<div class="text-sm font-semibold text-success">정상 운영중</div>
						</div>
						<div class="w-3 h-3 bg-success rounded-full animate-pulse"></div>
					</div>
				</div>
			</div>
		</aside>
	</div>
</div>

<style>
	/* Custom styles for enhanced UX */
	.stat-figure svg {
		opacity: 0.8;
	}

	.drawer-side {
		z-index: 999;
	}

	@media (min-width: 1024px) {
		.drawer-open .drawer-side {
			transform: translateX(0);
		}
	}

	/* Smooth transitions */
	.btn, .card, .stats {
		transition: all 0.2s ease;
	}

	.btn:hover {
		transform: translateY(-1px);
	}

	.card:hover {
		box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1);
	}
</style>