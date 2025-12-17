import { createBrowserClient, createServerClient, isBrowser } from '@supabase/ssr';
import { PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY } from '$env/static/public';
import { dev } from '$app/environment';

/**
 * 표준 SvelteKit + Supabase SSR 패턴
 */
export function createSupabaseServerClient(event) {
	return createServerClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
		cookies: {
			getAll: () => event.cookies.getAll(),
			setAll: (cookiesToSet) => {
				try {
					cookiesToSet.forEach(({ name, value, options }) => {
						event.cookies.set(name, value, {
							...options,
							path: '/',
							httpOnly: true,
							secure: !dev,
							sameSite: 'lax'
						});
					});
				} catch (error) {
					// SSR 스트리밍 중에는 쿠키 설정이 실패할 수 있음
					console.warn('[SUPABASE] 쿠키 설정 실패:', error?.message || 'Unknown error');
				}
			}
		}
	});
}

/**
 * 브라우저 전용 클라이언트 - 자동 재연결 및 토큰 갱신 지원
 */
export const supabase = isBrowser()
	? createBrowserClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
		auth: {
			autoRefreshToken: true,
			persistSession: true,
			detectSessionInUrl: true
		}
	})
	: null;

/**
 * 세션 건강성 검사 및 자동 갱신을 위한 헬퍼 함수들
 */
export class SupabaseSessionManager {
	static isTokenExpiringSoon(session) {
		if (!session?.expires_at) return true;

		const expiresAt = session.expires_at * 1000; // 밀리초로 변환
		const fiveMinutesFromNow = Date.now() + (5 * 60 * 1000);

		return expiresAt <= fiveMinutesFromNow;
	}

	static async ensureValidSession() {
		if (!supabase) return false;

		try {
			const { data: { session }, error } = await supabase.auth.getSession();

			if (error) {
				console.warn('🚨 세션 가져오기 실패:', error.message);

				// JWT 관련 오류는 세션 무효로 간주
				if (error.message?.includes('JWT') ||
					error.message?.includes('invalid') ||
					error.message?.includes('expired')) {
					console.log('🔄 JWT 오류로 인한 세션 갱신 시도');
					const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();

					if (refreshError || !refreshData.session) {
						console.error('❌ 세션 갱신 실패 - 재로그인 필요');
						return false;
					}

					console.log('✅ 세션 갱신 성공');
					return true;
				}

				return false;
			}

			if (!session) {
				console.log('⚠️ 세션 없음 - 로그인 필요');
				return false; // 인증이 필요한 작업에서는 세션이 반드시 있어야 함
			}

			// 토큰이 곧 만료되는지 확인
			if (this.isTokenExpiringSoon(session)) {
				console.log('⏰ 토큰이 곧 만료됩니다. 자동 갱신 시도...');
				const { data, error: refreshError } = await supabase.auth.refreshSession();

				if (refreshError) {
					console.error('❌ 토큰 갱신 실패:', refreshError.message);
					return false;
				}

				console.log('✅ 토큰 갱신 성공');
				return !!data.session;
			}

			// 세션 유효성 추가 검증 (사용자 정보 확인)
			const { data: { user }, error: userError } = await supabase.auth.getUser();
			if (userError || !user) {
				console.warn('🚨 사용자 정보 검증 실패 - 세션 갱신 시도');
				const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();

				if (refreshError || !refreshData.session) {
					console.error('❌ 사용자 검증 실패 후 세션 갱신 실패');
					return false;
				}

				console.log('✅ 사용자 검증 실패 후 세션 갱신 성공');
				return true;
			}

			return true;
		} catch (error) {
			console.error('💥 세션 검사 중 오류:', error.message);
			return false;
		}
	}

	static async withRetry(operation, maxRetries = 3) {
		for (let attempt = 1; attempt <= maxRetries; attempt++) {
			try {
				// 첫 번째 시도가 아니라면 세션 유효성 검사
				if (attempt > 1) {
					const sessionValid = await this.ensureValidSession();
					if (!sessionValid) {
						throw new Error('세션 복구 실패');
					}
				}

				const result = await operation();
				return { data: result, error: null };
			} catch (error) {
				console.log(`시도 ${attempt}/${maxRetries} 실패:`, error.message);

				// 마지막 시도라면 에러 반환
				if (attempt === maxRetries) {
					return { data: null, error };
				}

				// 401 또는 세션 관련 오류라면 세션 갱신 시도
				if (error.message?.includes('JWT') ||
					error.message?.includes('session') ||
					error.message?.includes('401') ||
					error.code === 401) {
					console.log('세션 관련 오류 감지, 갱신 시도...');
					await this.ensureValidSession();
				}

				// 재시도 전 잠시 대기 (exponential backoff)
				await new Promise(resolve => setTimeout(resolve, Math.pow(2, attempt - 1) * 1000));
			}
		}
	}
}