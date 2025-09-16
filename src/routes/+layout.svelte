<script>
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { auth } from '$lib/stores/auth';
	import { supabase } from '$lib/supabase';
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

			return () => subscription?.unsubscribe();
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
