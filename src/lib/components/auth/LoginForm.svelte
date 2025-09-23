<script>
	import { auth } from '$lib/stores/auth';
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';
	import { onMount } from 'svelte';

	let mode = $state('login'); // 'login' | 'register' | 'forgot'
	let email = $state('');
	let password = $state('');
	let confirmPassword = $state('');
	let fullName = $state('');
	let loading = $state(false);
	let message = $state('');
	let messageType = $state(''); // 'success' | 'error'

	// URL 파라미터에서 에러 메시지 확인
	onMount(() => {
		const error = $page.url.searchParams.get('error');
		if (error) {
			messageType = 'error';
			if (error === 'no_profile') {
				message = '사용자 프로필이 없습니다. 관리자에게 문의하세요.';
			} else if (error === 'unauthorized') {
				message = '관리자 권한이 없습니다.';
			} else {
				message = '인증 오류가 발생했습니다.';
			}
		}
	});

	async function handleSubmit() {
		loading = true;
		message = '';

		try {
			if (mode === 'login') {
				console.log('🚀 [LOGIN] 로그인 프로세스 시작:', email);

				const { error } = await auth.signIn(email, password);
				if (error) {
					console.error('❌ [LOGIN] 로그인 실패:', error.message);
					throw error;
				}

				console.log('✅ [LOGIN] 로그인 성공');

				// 로그인 성공 메시지 표시
				messageType = 'success';
				message = '로그인 성공! 리다이렉트 중...';

				// redirectTo 파라미터 확인
				const redirectTo = $page.url.searchParams.get('redirectTo') || '/admin';
				console.log('🎯 [LOGIN] 리다이렉트 대상:', redirectTo);

				// SvelteKit 표준 방식으로 리다이렉트
				console.log('🔄 [LOGIN] 리다이렉트 실행:', redirectTo);
				await goto(redirectTo, {
					replaceState: true,
					invalidateAll: true  // 모든 load 함수 재실행
				});
			} else if (mode === 'register') {
				if (password !== confirmPassword) {
					throw new Error('비밀번호가 일치하지 않습니다.');
				}
				if (password.length < 6) {
					throw new Error('비밀번호는 최소 6자 이상이어야 합니다.');
				}

				const { error } = await auth.signUp(email, password, {
					full_name: fullName
				});
				if (error) throw error;

				messageType = 'success';
				message = '회원가입이 완료되었습니다. 이메일을 확인하여 계정을 활성화해주세요.';
				// 3초 후 로그인 모드로 전환
				setTimeout(() => {
					mode = 'login';
					message = '';
				}, 3000);
			} else if (mode === 'forgot') {
				const { error } = await auth.resetPassword(email);
				if (error) throw error;

				messageType = 'success';
				message = '비밀번호 재설정 링크가 이메일로 전송되었습니다.';
			}
		} catch (error) {
			messageType = 'error';
			message = error.message;
		} finally {
			loading = false;
		}
	}

	function switchMode(newMode) {
		mode = newMode;
		message = '';
		messageType = '';
		// 입력 필드 초기화
		if (newMode !== mode) {
			password = '';
			confirmPassword = '';
		}
	}
</script>

<div class="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
	<div class="max-w-md w-full space-y-8">
		<!-- Logo & Title -->
		<div class="text-center">
			<div class="flex justify-center mb-6">
				<div class="w-20 h-20 bg-white rounded-xl flex items-center justify-center shadow-lg border border-gray-200 p-3">
					<img
						src="/nakyung_logo.png"
						alt="나경산업 로고"
						class="w-full h-full object-contain"
						loading="lazy"
					/>
				</div>
			</div>
			<h2 class="text-3xl font-bold text-gray-900">(주)나경산업</h2>
			<p class="mt-1 text-sm text-gray-600 font-medium">고철 견적 관리 시스템</p>
			<p class="mt-2 text-sm text-gray-600">
				{#if mode === 'login'}
					계정에 로그인하세요
				{:else if mode === 'register'}
					새 계정을 만드세요
				{:else}
					비밀번호를 재설정하세요
				{/if}
			</p>
		</div>

		<!-- Form Card -->
		<div class="notion-card p-8">
			{#if message}
				<div class="mb-4 p-4 rounded-lg {messageType === 'success' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}">
					{message}
				</div>
			{/if}

			<form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }} class="space-y-6">
				{#if mode === 'register'}
					<div>
						<label for="fullName" class="block text-sm font-medium text-gray-700">
							이름
						</label>
						<input
							id="fullName"
							type="text"
							bind:value={fullName}
							required={mode === 'register'}
							class="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
							placeholder="홍길동"
						/>
					</div>
				{/if}

				<div>
					<label for="email" class="block text-sm font-medium text-gray-700">
						이메일
					</label>
					<input
						id="email"
						type="email"
						bind:value={email}
						required
						autocomplete="email"
						class="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
						placeholder="email@example.com"
					/>
				</div>

				{#if mode !== 'forgot'}
					<div>
						<label for="password" class="block text-sm font-medium text-gray-700">
							비밀번호
						</label>
						<input
							id="password"
							type="password"
							bind:value={password}
							required={mode !== 'forgot'}
							autocomplete={mode === 'login' ? 'current-password' : 'new-password'}
							class="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
							placeholder="••••••••"
							minlength="6"
						/>
					</div>
				{/if}

				{#if mode === 'register'}
					<div>
						<label for="confirmPassword" class="block text-sm font-medium text-gray-700">
							비밀번호 확인
						</label>
						<input
							id="confirmPassword"
							type="password"
							bind:value={confirmPassword}
							required={mode === 'register'}
							autocomplete="new-password"
							class="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
							placeholder="••••••••"
							minlength="6"
						/>
					</div>
				{/if}

				{#if mode === 'login'}
					<div class="flex items-center justify-between">
						<div class="flex items-center">
							<input
								id="remember-me"
								type="checkbox"
								class="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
							/>
							<label for="remember-me" class="ml-2 block text-sm text-gray-700">
								로그인 상태 유지
							</label>
						</div>

						<button
							type="button"
							onclick={() => switchMode('forgot')}
							class="text-sm text-blue-600 hover:text-blue-500"
						>
							비밀번호를 잊으셨나요?
						</button>
					</div>
				{/if}

				<button
					type="submit"
					disabled={loading}
					class="notion-button w-full justify-center"
				>
					{#if loading}
						<span class="loader"></span>
					{:else if mode === 'login'}
						로그인
					{:else if mode === 'register'}
						회원가입
					{:else}
						비밀번호 재설정 링크 전송
					{/if}
				</button>
			</form>

			<!-- Mode Switch -->
			<div class="mt-6 text-center">
				{#if mode === 'login'}
					<p class="text-sm text-gray-600">
						계정이 없으신가요?
						<button
							type="button"
							onclick={() => switchMode('register')}
							class="font-medium text-blue-600 hover:text-blue-500"
						>
							회원가입
						</button>
					</p>
				{:else if mode === 'register'}
					<p class="text-sm text-gray-600">
						이미 계정이 있으신가요?
						<button
							type="button"
							onclick={() => switchMode('login')}
							class="font-medium text-blue-600 hover:text-blue-500"
						>
							로그인
						</button>
					</p>
				{:else}
					<button
						type="button"
						onclick={() => switchMode('login')}
						class="text-sm font-medium text-blue-600 hover:text-blue-500"
					>
						← 로그인으로 돌아가기
					</button>
				{/if}
			</div>

			<!-- Social Login (Optional) -->
			{#if mode !== 'forgot'}
				<div class="mt-6">
					<div class="relative">
						<div class="absolute inset-0 flex items-center">
							<div class="w-full border-t border-gray-300"></div>
						</div>
						<div class="relative flex justify-center text-sm">
							<span class="px-2 bg-white text-gray-500">또는</span>
						</div>
					</div>

					<div class="mt-6 grid grid-cols-2 gap-3">
						<button
							type="button"
							onclick={() => auth.signInWithProvider('google')}
							class="w-full inline-flex justify-center py-2 px-4 border border-gray-300 rounded-lg shadow-sm bg-white text-sm font-medium text-gray-500 hover:bg-gray-50"
						>
							<svg class="w-5 h-5" viewBox="0 0 24 24">
								<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
								<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
								<path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
								<path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
							</svg>
							<span class="ml-2">Google</span>
						</button>

						<button
							type="button"
							onclick={() => auth.signInWithProvider('github')}
							class="w-full inline-flex justify-center py-2 px-4 border border-gray-300 rounded-lg shadow-sm bg-white text-sm font-medium text-gray-500 hover:bg-gray-50"
						>
							<svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
								<path fill-rule="evenodd" d="M10 0C4.477 0 0 4.484 0 10.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0110 4.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.203 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.942.359.31.678.921.678 1.856 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0020 10.017C20 4.484 15.522 0 10 0z" clip-rule="evenodd"/>
							</svg>
							<span class="ml-2">GitHub</span>
						</button>
					</div>
				</div>
			{/if}
		</div>
	</div>
</div>

<style>
	.loader {
		display: inline-block;
		width: 20px;
		height: 20px;
		border: 2px solid #f3f3f3;
		border-top: 2px solid #3498db;
		border-radius: 50%;
		animation: spin 1s linear infinite;
	}

	@keyframes spin {
		0% { transform: rotate(0deg); }
		100% { transform: rotate(360deg); }
	}
</style>