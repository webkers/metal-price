import { redirect } from '@sveltejs/kit';
import { createServerClient } from '@supabase/ssr';
import { PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY } from '$env/static/public';

/** @type {import('./$types').PageServerLoad} */
export async function load({ cookies, url }) {
	// Supabase 클라이언트 생성
	const supabase = createServerClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY, {
		cookies: {
			get(name) {
				return cookies.get(name);
			},
			set(name, value, options) {
				cookies.set(name, value, options);
			},
			remove(name, options) {
				cookies.delete(name, options);
			}
		}
	});

	// 현재 세션 확인
	const { data: { session } } = await supabase.auth.getSession();

	// 이미 인증된 경우 리다이렉트
	if (session?.user) {
		// redirectTo 파라미터 처리
		let redirectTo = url.searchParams.get('redirectTo');

		// 기본값은 /admin
		if (!redirectTo || redirectTo.includes('/login') || redirectTo === '') {
			redirectTo = '/admin';
		}

		throw redirect(302, redirectTo);
	}

	return {};
}