import { redirect } from '@sveltejs/kit';

export async function load({ url, locals: { supabase } }) {
	const code = url.searchParams.get('code');

	if (code) {
		const { error } = await supabase.auth.exchangeCodeForSession(code);

		if (error) {
			console.error('Auth callback error:', error);
			throw redirect(303, '/login?error=' + encodeURIComponent(error.message));
		}
	}

	// 로그인 성공 후 리다이렉트
	const redirectTo = url.searchParams.get('redirectTo') || '/admin';
	throw redirect(303, redirectTo);
}