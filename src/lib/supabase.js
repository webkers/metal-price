import { createBrowserClient, createServerClient, isBrowser } from '@supabase/ssr';
import { PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY } from '$env/static/public';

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
							httpOnly: false,
							secure: false,
							sameSite: 'lax'
						});
					});
				} catch {
					// SSR 환경에서는 쿠키 설정이 실패할 수 있음
				}
			}
		}
	});
}

/**
 * 브라우저 전용 클라이언트
 */
export const supabase = isBrowser() 
	? createBrowserClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY) 
	: null;