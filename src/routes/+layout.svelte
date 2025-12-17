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
			// auth 스토어 초기화 (onAuthStateChange 리스너는 auth.js에서 설정)
			auth.initialize();

			// 페이지 데이터 무효화만 처리 (로그인/로그아웃 시 서버 데이터 새로고침)
			const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
				if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
					invalidate('supabase:auth');
				}
			});

			return () => {
				subscription?.unsubscribe();
			};
		}
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div id="app">
	{@render children?.()}
</div>