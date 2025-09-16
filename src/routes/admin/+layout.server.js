import { redirect } from '@sveltejs/kit';

/** @type {import('./$types').LayoutServerLoad} */
export async function load({ locals, url }) {
	// hooks.server.js에서 이미 설정된 user와 profile 정보 사용
	const user = locals.user;
	const profile = locals.profile;

	console.log('[ADMIN_LAYOUT] 사용자 확인:', user ? `사용자: ${user.email}` : '사용자 없음');

	// 인증되지 않은 경우 로그인 페이지로 리다이렉트
	if (!user) {
		console.log('[ADMIN_LAYOUT] 사용자 없음으로 로그인 페이지로 리다이렉트');
		const currentPath = url.pathname;
		throw redirect(302, `/login?redirectTo=${encodeURIComponent(currentPath)}`);
	}

	console.log('[ADMIN_LAYOUT] 프로필 확인:', profile ? `역할: ${profile.role}` : '프로필 없음');

	// 관리자 권한 확인
	if (profile?.role !== 'admin') {
		console.log('[ADMIN_LAYOUT] 관리자 권한 없음. 프로필 역할:', profile?.role);
		console.log('[ADMIN_LAYOUT] 사용자 이메일:', user.email);

		// 프로필이 없는 경우
		if (!profile) {
			console.log('[ADMIN_LAYOUT] 프로필 없음으로 오류 페이지로 리다이렉트');
			throw redirect(302, `/login?error=no_profile&redirectTo=${encodeURIComponent(url.pathname)}`);
		}

		// 권한이 없는 경우
		console.log('[ADMIN_LAYOUT] 권한 없음으로 오류 페이지로 리다이렉트');
		throw redirect(302, `/login?error=unauthorized&redirectTo=${encodeURIComponent(url.pathname)}`);
	}

	console.log('[ADMIN_LAYOUT] ✅ 관리자 접근 허용');

	return {
		user,
		profile
	};
}