<script>
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { auth } from '$lib/stores/auth';
	import { supabase, SupabaseSessionManager } from '$lib/supabase';
	import "../app.css";
	import favicon from '$lib/assets/favicon.svg';

	let { children, data } = $props();

	onMount(() => {
		// 브라우저에서만 auth 초기화
		if (supabase) {
			// 항상 auth 초기화 (getSession 기반으로 안전하게 처리)
			auth.initialize();

			// Auth 상태 변경 시 페이지 데이터 무효화
			const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
				console.log('Auth state changed:', event, session?.user?.email || 'no user');
				if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
					invalidate('supabase:auth');
				}
			});

			// 앱 전역 세션 건강성 검사 (15분마다)
			const globalSessionCheck = setInterval(async () => {
				const isValid = await SupabaseSessionManager.ensureValidSession();
				if (!isValid) {
					console.warn('전역 세션 검사: 세션 문제 감지 및 자동 복구 시도');
				}
			}, 15 * 60 * 1000); // 15분

			return () => {
				subscription?.unsubscribe();
				clearInterval(globalSessionCheck);
			};
		} else {
			console.warn('Supabase client not available in browser');
		}
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div id="app">
	{@render children?.()}
</div>
