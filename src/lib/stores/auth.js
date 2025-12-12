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

	// 자동 토큰 갱신 타이머
	let tokenCheckInterval = null;
	let visibilityHandler = null;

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

				// 자동 토큰 갱신 시작 (3분마다 체크)
				this.startTokenRefreshInterval();

				// 페이지 활성화 시 토큰 체크
				this.setupVisibilityListener();

				return () => {
					subscription?.unsubscribe();
					this.stopTokenRefreshInterval();
					this.removeVisibilityListener();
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
					// PGRST116 오류는 결과가 없음을 의미
					if (error.code === 'PGRST116') {
						console.log('프로필이 없어서 생성합니다:', userId);
						return await this.createProfile(userId);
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
		 * 프로필 생성 (없을 때)
		 */
		async createProfile(userId) {
			try {
				// 사용자 정보 가져오기
				const { data: { user }, error: userError } = await supabase.auth.getUser();
				if (userError || !user) throw userError || new Error('사용자 정보를 가져올 수 없습니다.');

				// 관리자 이메일 목록 (환경에 따라 설정 가능)
				const adminEmails = ['nalriblus@naver.com', 'moakim175@gmail.com'];
				const isAdmin = adminEmails.includes(user.email?.toLowerCase());

				const profileData = {
					id: userId,
					email: user.email,
					full_name: user.user_metadata?.full_name || user.email?.split('@')[0] || '사용자',
					role: isAdmin ? 'admin' : 'user'
				};

				console.log('프로필 생성 중:', { email: user.email, role: profileData.role });

				const { data, error } = await supabase
					.from('profiles')
					.insert(profileData)
					.select()
					.single();

				if (error) throw error;

				console.log('프로필이 성공적으로 생성되었습니다:', data);
				return data;
			} catch (error) {
				console.error('Profile creation error:', error);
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
		 * 로그아웃
		 */
		async signOut() {
			update(state => ({ ...state, loading: true, error: null }));

			try {
				const { error } = await supabase.auth.signOut();
				if (error) throw error;

				// 자동 갱신 중지
				this.stopTokenRefreshInterval();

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
		 * 토큰 만료 체크 및 자동 갱신
		 */
		async checkAndRefreshToken() {
			console.log('🔍 [AUTH_STORE] checkAndRefreshToken 시작');
			
			if (!browser) {
				console.log('⚠️ [AUTH_STORE] 브라우저 환경 아님, false 반환');
				return false;
			}

			if (!supabase) {
				console.error('❌ [AUTH_STORE] supabase 클라이언트 없음, false 반환');
				return false;
			}

			try {
				console.log('📡 [AUTH_STORE] getSession 호출 중...');
				const { data: { session }, error } = await supabase.auth.getSession();

				if (error) {
					console.error('❌ [AUTH_STORE] getSession 에러:', error);
					return false;
				}

				if (!session) {
					console.log('🔍 [AUTH_STORE] 세션 없음');
					return false;
				}

				console.log('✅ [AUTH_STORE] 세션 확인됨, 만료 시간 체크');
				// 토큰 만료 5분 전에 갱신
				const expiresAt = session.expires_at * 1000; // 밀리초로 변환
				const fiveMinutesFromNow = Date.now() + (5 * 60 * 1000);
				const timeUntilExpiry = expiresAt - Date.now();

				console.log(`⏱️ [AUTH_STORE] 토큰 만료까지: ${Math.floor(timeUntilExpiry / 1000 / 60)}분`);

				if (expiresAt <= fiveMinutesFromNow) {
					console.log('⏰ [AUTH_STORE] 토큰이 곧 만료됩니다, 자동 갱신 시도');
					const result = await this.refreshSession();
					const success = result.error === null;
					console.log(success ? '✅ [AUTH_STORE] 토큰 갱신 성공' : '❌ [AUTH_STORE] 토큰 갱신 실패');
					return success;
				}

				console.log('✅ [AUTH_STORE] 토큰이 유효함, true 반환');
				return true; // 토큰이 유효함
			} catch (error) {
				console.error('💥 [AUTH_STORE] 토큰 체크 중 예외:', error);
				return false;
			}
		},

		/**
		 * 자동 토큰 갱신 시작
		 */
		startTokenRefreshInterval() {
			if (!browser || tokenCheckInterval) return;

			console.log('🔄 [AUTH_STORE] 자동 토큰 갱신 시작 (3분 간격)');

			// 3분마다 토큰 체크 및 갱신
			tokenCheckInterval = setInterval(async () => {
				await this.checkAndRefreshToken();
			}, 3 * 60 * 1000);
		},

		/**
		 * 자동 토큰 갱신 중지
		 */
		stopTokenRefreshInterval() {
			if (tokenCheckInterval) {
				console.log('⏹️ [AUTH_STORE] 자동 토큰 갱신 중지');
				clearInterval(tokenCheckInterval);
				tokenCheckInterval = null;
			}
		},

		/**
		 * 페이지 활성화 시 토큰 체크 설정
		 */
		setupVisibilityListener() {
			if (!browser || visibilityHandler) return;

			visibilityHandler = async () => {
				if (!document.hidden) {
					console.log('👁️ [AUTH_STORE] 페이지 활성화, 토큰 상태 체크');
					await this.checkAndRefreshToken();
				}
			};

			document.addEventListener('visibilitychange', visibilityHandler);
			window.addEventListener('focus', visibilityHandler);
		},

		/**
		 * 페이지 활성화 리스너 제거
		 */
		removeVisibilityListener() {
			if (visibilityHandler) {
				document.removeEventListener('visibilitychange', visibilityHandler);
				window.removeEventListener('focus', visibilityHandler);
				visibilityHandler = null;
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

				// 자동 갱신 중지
				this.stopTokenRefreshInterval();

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