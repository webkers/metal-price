import { createSupabaseServerClient } from '$lib/supabase';
import { redirect } from '@sveltejs/kit';

/**
 * 프로필 생성 함수
 */
async function createProfile(supabase, user) {
	try {
		// 관리자 이메일 목록
		const adminEmails = ['nalriblus@naver.com', 'moakim175@gmail.com'];
		const isAdmin = adminEmails.includes(user.email?.toLowerCase());

		const profileData = {
			id: user.id,
			email: user.email,
			full_name: user.user_metadata?.full_name || user.email?.split('@')[0] || '사용자',
			role: isAdmin ? 'admin' : 'user'
		};

		console.log('[HOOKS] 프로필 생성 중:', { email: user.email, role: profileData.role });

		const { data, error } = await supabase
			.from('profiles')
			.insert(profileData)
			.select()
			.single();

		if (error) throw error;

		console.log('[HOOKS] 프로필 생성 완료:', data);
		return data;
	} catch (error) {
		console.error('[HOOKS] 프로필 생성 실패:', error);
		return null;
	}
}

/**
 * 프로필 로드 함수
 */
async function loadProfile(supabase, userId) {
	try {
		const { data, error } = await supabase
			.from('profiles')
			.select('*')
			.eq('id', userId)
			.single();

		if (error) {
			// PGRST116 오류는 결과가 없음을 의미
			if (error.code === 'PGRST116') {
				return null; // 프로필 없음
			}
			throw error;
		}
		return data;
	} catch (error) {
		console.error('[HOOKS] 프로필 로드 실패:', error);
		return null;
	}
}

export async function handle({ event, resolve }) {
	event.locals.supabase = createSupabaseServerClient(event);

	/**
	 * 서버에서 세션 정보 가져오기 (단순화)
	 */
	event.locals.safeGetSession = async () => {
		try {
			const {
				data: { session },
				error: sessionError
			} = await event.locals.supabase.auth.getSession();
			
			if (sessionError) {
				console.warn('[HOOKS] 세션 조회 오류:', sessionError.message);
				return { session: null, user: null };
			}

			if (!session) {
				return { session: null, user: null };
			}

			// 세션의 user 정보 사용 (추가 JWT 검증 없이)
			return { session, user: session.user };
		} catch (err) {
			console.error('[HOOKS] safeGetSession 예외:', err.message);
			return { session: null, user: null };
		}
	};

	// 세션 및 사용자 정보 로드
	const { session, user } = await event.locals.safeGetSession();

	event.locals.session = session;
	event.locals.user = user;

	// 프로필 로드 (사용자가 있는 경우에만)
	if (user) {
		console.log('[HOOKS] 사용자 발견:', user.email);

		let profile = await loadProfile(event.locals.supabase, user.id);

		// 프로필이 없으면 생성
		if (!profile) {
			console.log('[HOOKS] 프로필이 없어서 생성합니다.');
			profile = await createProfile(event.locals.supabase, user);
		}

		event.locals.profile = profile;
		console.log('[HOOKS] 프로필 설정 완료:', profile ? `Role: ${profile.role}` : 'No profile');
	} else {
		event.locals.profile = null;
		console.log('[HOOKS] 사용자 없음');
	}

	return resolve(event, {
		filterSerializedResponseHeaders(name) {
			return name === 'content-range' || name === 'x-supabase-api-version';
		}
	});
}