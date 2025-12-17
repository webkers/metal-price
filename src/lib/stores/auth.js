import { writable, derived } from 'svelte/store';
import { supabase } from '$lib/supabase';
import { browser } from '$app/environment';

/**
 * 인증 상태 스토어
 */
function createAuthStore() {
	const { subscribe, set, update } = writable({
		user: null,
		profile: null,
		loading: true,
		error: null
	});

	return {
		subscribe,

		/**
		 * 현재 인증 상태 초기화 및 리스너 설정
		 */
		async initialize(retryCount = 0) {
			if (!browser || !supabase) {
				console.log('Auth initialization skipped: browser or supabase not available');
				return;
			}

			try {
				// 세션 복원을 위한 잠깐의 대기
				if (retryCount === 0) {
					await new Promise(resolve => setTimeout(resolve, 100));
				}

				// SSR 환경에서는 getSession()만 사용 (getUser() 호출 제거)
				const { data: { session }, error: sessionError } = await supabase.auth.getSession();

				if (sessionError) {
					console.warn('Session retrieval error:', sessionError);
					// 에러가 있어도 계속 진행 (로그아웃 상태로 처리)
				}

				// 세션에서 사용자 정보 직접 사용
				const user = session?.user || null;

				if (user) {
					// 프로필 정보 가져오기
					const profile = await this.fetchProfile(user.id);
					set({
						user,
						profile,
						loading: false,
						error: null
					});
				} else {
					set({
						user: null,
						profile: null,
						loading: false,
						error: null
					});
				}

				// Auth 상태 변경 리스너 (onAuthStateChange의 session은 검증된 데이터)
				const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
					console.log('🔄 [AUTH_STORE] Auth 상태 변경:', event, session?.user?.email || 'no user');

					if (session?.user) {
						const profile = await this.fetchProfile(session.user.id);
						set({
							user: session.user,
							profile,
							loading: false,
							error: null
						});
					} else if (event === 'SIGNED_OUT') {
						// 명시적 로그아웃만 처리
						console.log('🚪 [AUTH_STORE] 사용자 로그아웃');
						set({
							user: null,
							profile: null,
							loading: false,
							error: null
						});
					} else if (event === 'TOKEN_REFRESHED') {
						// 토큰 갱신 성공 - 세션 정보로 상태 업데이트
						console.log('✅ [AUTH_STORE] 토큰 갱신 완료');
						if (session?.user) {
							const profile = await this.fetchProfile(session.user.id);
							set({
								user: session.user,
								profile,
								loading: false,
								error: null
							});
						}
					}
				});

				// Supabase 클라이언트의 autoRefreshToken에 위임
				// 별도의 토큰 체크 타이머 불필요

				return () => {
					subscription?.unsubscribe();
				};
			} catch (error) {
				console.error('Auth initialization error:', error);

				// getSession() 호출에서 발생하는 에러는 대부분 복구 불가능하므로
				// 로그아웃 상태로 설정하고 재시도하지 않음
				set({
					user: null,
					profile: null,
					loading: false,
					error: null // 세션 관련 에러는 사용자에게 표시하지 않음
				});
			}
		},

		/**
		 * 프로필 정보 가져오기
		 * 프로필 생성은 hooks.server.js에서만 처리 (경쟁 조건 방지)
		 */
		async fetchProfile(userId) {
			if (!supabase) return null;

			try {
				const { data, error } = await supabase
					.from('profiles')
					.select('*')
					.eq('id', userId)
					.single();

				if (error) {
					// PGRST116 오류는 결과가 없음을 의미 - hooks.server.js에서 생성됨
					if (error.code === 'PGRST116') {
						console.log('프로필이 아직 없습니다 (서버에서 생성 예정):', userId);
						return null;
					}
					throw error;
				}
				return data;
			} catch (error) {
				console.error('Profile fetch error:', error);
				return null;
			}
		},

		/**
		 * 이메일로 회원가입
		 */
		async signUp(email, password, metadata = {}) {
			update(state => ({ ...state, loading: true, error: null }));

			try {
				const { data, error } = await supabase.auth.signUp({
					email,
					password,
					options: {
						data: metadata,
						emailRedirectTo: `${window.location.origin}/auth/callback`
					}
				});

				if (error) throw error;

				// 회원가입 성공 시 프로필 확인/생성
				if (data.user && !data.session) {
					// 이메일 확인 전 상태 - 이메일 확인 후 프로필이 생성됨
					console.log('이메일 확인이 필요합니다.');
				} else if (data.user && data.session) {
					// 즉시 로그인된 경우 프로필 생성 시도
					await this.fetchProfile(data.user.id);
				}

				update(state => ({
					...state,
					loading: false,
					error: null
				}));

				return { data, error: null };
			} catch (error) {
				update(state => ({
					...state,
					loading: false,
					error: error.message
				}));
				return { data: null, error };
			}
		},

		/**
		 * 이메일로 로그인
		 */
		async signIn(email, password) {
			console.log('🔐 [AUTH_STORE] 로그인 시작:', email);
			update(state => ({ ...state, loading: true, error: null }));

			try {
				const { data, error } = await supabase.auth.signInWithPassword({
					email,
					password
				});

				if (error) {
					console.error('❌ [AUTH_STORE] Supabase 로그인 오류:', error.message);
					throw error;
				}

				console.log('✅ [AUTH_STORE] Supabase 로그인 성공:', {
					hasUser: !!data.user,
					hasSession: !!data.session,
					userEmail: data.user?.email
				});

				// 로그인 성공 시 store 업데이트 (프로필은 hooks.server.js에서 처리)
				if (data.user && data.session) {
					set({
						user: data.user,
						profile: null, // 서버에서 로드될 것임
						loading: false,
						error: null
					});

					console.log('✅ [AUTH_STORE] 인증 store 업데이트 완료');
				}

				return { data, error: null };
			} catch (error) {
				console.error('💥 [AUTH_STORE] 로그인 실패:', error.message);
				update(state => ({
					...state,
					loading: false,
					error: error.message
				}));
				return { data: null, error };
			}
		},

		/**
		 * 소셜 로그인
		 */
		async signInWithProvider(provider) {
			update(state => ({ ...state, loading: true, error: null }));

			try {
				const { data, error } = await supabase.auth.signInWithOAuth({
					provider,
					options: {
						redirectTo: `${window.location.origin}/auth/callback`
					}
				});

				if (error) throw error;

				update(state => ({
					...state,
					loading: false,
					error: null
				}));

				return { data, error: null };
			} catch (error) {
				update(state => ({
					...state,
					loading: false,
					error: error.message
				}));
				return { data: null, error };
			}
		},

		/**
		 * 로그아웃 (세션 만료 시에도 동작)
		 */
		async signOut() {
			console.log('🚪 [AUTH_STORE] 로그아웃 시작');

			// 1. 먼저 로컬 상태 정리 (세션 만료 여부와 관계없이)
			set({
				user: null,
				profile: null,
				loading: false,
				error: null
			});

			// 2. Supabase 로그아웃 시도 (실패해도 계속 진행)
			try {
				if (supabase) {
					await supabase.auth.signOut();
					console.log('✅ [AUTH_STORE] Supabase 로그아웃 성공');
				}
			} catch (e) {
				console.warn('⚠️ [AUTH_STORE] Supabase signOut 실패 (무시됨):', e.message);
			}

			// 3. 브라우저 쿠키 강제 삭제 (sb- 접두사를 가진 Supabase 쿠키)
			if (browser) {
				try {
					document.cookie.split(';').forEach(c => {
						const name = c.split('=')[0].trim();
						if (name.startsWith('sb-')) {
							// 다양한 경로에 대해 쿠키 삭제
							document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
							document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=${window.location.hostname};`;
						}
					});
					console.log('✅ [AUTH_STORE] 쿠키 정리 완료');
				} catch (e) {
					console.warn('⚠️ [AUTH_STORE] 쿠키 삭제 실패:', e.message);
				}
			}

			console.log('✅ [AUTH_STORE] 로그아웃 완료');
			return { error: null };
		},

		/**
		 * 프로필 업데이트
		 */
		async updateProfile(updates) {
			update(state => ({ ...state, loading: true, error: null }));

			try {
				const user = (await supabase.auth.getUser()).data.user;
				if (!user) throw new Error('Not authenticated');

				const { data, error } = await supabase
					.from('profiles')
					.update(updates)
					.eq('id', user.id)
					.select()
					.single();

				if (error) throw error;

				update(state => ({
					...state,
					profile: data,
					loading: false,
					error: null
				}));

				return { data, error: null };
			} catch (error) {
				update(state => ({
					...state,
					loading: false,
					error: error.message
				}));
				return { data: null, error };
			}
		},

		/**
		 * 비밀번호 재설정 이메일 전송
		 */
		async resetPassword(email) {
			update(state => ({ ...state, loading: true, error: null }));

			try {
				const { error } = await supabase.auth.resetPasswordForEmail(email, {
					redirectTo: `${window.location.origin}/auth/reset-password`
				});

				if (error) throw error;

				update(state => ({
					...state,
					loading: false,
					error: null
				}));

				return { error: null };
			} catch (error) {
				update(state => ({
					...state,
					loading: false,
					error: error.message
				}));
				return { error };
			}
		},

		/**
		 * 비밀번호 변경
		 */
		async updatePassword(newPassword) {
			update(state => ({ ...state, loading: true, error: null }));

			try {
				const { error } = await supabase.auth.updateUser({
					password: newPassword
				});

				if (error) throw error;

				update(state => ({
					...state,
					loading: false,
					error: null
				}));

				return { error: null };
			} catch (error) {
				update(state => ({
					...state,
					loading: false,
					error: error.message
				}));
				return { error };
			}
		},

		/**
		 * 토큰 갱신 (수동 호출 가능)
		 */
		async refreshSession() {
			if (!supabase) return { error: new Error('Supabase client not available') };

			try {
				console.log('🔄 [AUTH_STORE] 세션 갱신 시도');
				const { data, error } = await supabase.auth.refreshSession();

				if (error) {
					console.error('❌ [AUTH_STORE] 세션 갱신 실패:', error.message);
					throw error;
				}

				console.log('✅ [AUTH_STORE] 세션 갱신 성공:', {
					hasUser: !!data.user,
					hasSession: !!data.session
				});

				// 갱신된 세션으로 상태 업데이트
				if (data.user && data.session) {
					const profile = await this.fetchProfile(data.user.id);
					set({
						user: data.user,
						profile,
						loading: false,
						error: null
					});
				}

				return { data, error: null };
			} catch (error) {
				console.error('💥 [AUTH_STORE] 세션 갱신 중 오류:', error.message);
				return { data: null, error };
			}
		},

		/**
		 * 회원 탈퇴
		 */
		async deleteAccount() {
			update(state => ({ ...state, loading: true, error: null }));

			try {
				const user = (await supabase.auth.getUser()).data.user;
				if (!user) throw new Error('Not authenticated');

				// RPC 함수 호출 (서버에서 처리)
				const { error } = await supabase.rpc('delete_user');

				if (error) throw error;

				set({
					user: null,
					profile: null,
					loading: false,
					error: null
				});

				return { error: null };
			} catch (error) {
				update(state => ({
					...state,
					loading: false,
					error: error.message
				}));
				return { error };
			}
		}
	};
}

export const auth = createAuthStore();

// Derived stores
export const user = derived(auth, $auth => $auth.user);
export const profile = derived(auth, $auth => $auth.profile);
export const isAuthenticated = derived(auth, $auth => !!$auth.user);
export const isAdmin = derived(auth, $auth => $auth.profile?.role === 'admin');
export const isLoading = derived(auth, $auth => $auth.loading);