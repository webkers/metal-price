import { redirect, fail } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	// URL 쿼리 파라미터
	const search = url.searchParams.get('search') || '';
	const status = url.searchParams.get('status') || '';
	const saleType = url.searchParams.get('saleType') || '';
	const regionSido = url.searchParams.get('region') || '';
	const startDate = url.searchParams.get('start') || '';
	const endDate = url.searchParams.get('end') || '';

	// 기본 쿼리
	let query = supabase
		.from('elevator_bids')
		.select(`
			*,
			bid_results:elevator_bid_results(*)
		`)
		.order('announcement_date', { ascending: false });

	// 검색어 필터 (공고명)
	if (search) {
		query = query.ilike('announcement_title', `%${search}%`);
	}

	// 상태 필터
	if (status) {
		query = query.eq('status', status);
	}

	// 구분 필터
	if (saleType) {
		query = query.eq('sale_type', saleType);
	}

	// 지역 필터
	if (regionSido) {
		query = query.eq('region_sido', regionSido);
	}

	// 날짜 범위 필터
	if (startDate) {
		query = query.gte('announcement_date', startDate);
	}
	if (endDate) {
		query = query.lte('announcement_date', endDate);
	}

	const { data: bids, error } = await query;

	if (error) {
		console.error('입찰 목록 조회 실패:', error);
	}

	// 통계 계산
	const stats = {
		total: bids?.length || 0,
		ongoing: bids?.filter((b) => b.status === 'ongoing').length || 0,
		completed: bids?.filter((b) => b.status === 'completed').length || 0,
		totalQuantity: bids?.reduce((sum, b) => {
			const itemsInfo = b.items_info || [];
			return sum + itemsInfo.reduce((s, item) => s + (parseInt(item.quantity) || 0), 0);
		}, 0) || 0
	};

	// 지역 목록 (필터용)
	const { data: regions } = await supabase
		.from('elevator_bids')
		.select('region_sido')
		.order('region_sido');

	const uniqueRegions = [...new Set((regions || []).map((r) => r.region_sido))];

	return {
		meta: {
			title: '엘리베이터 입찰 관리 - Metal Price Admin',
			description: '엘리베이터 매입 입찰 기록을 관리합니다.'
		},
		bids: bids || [],
		stats,
		filters: {
			search,
			status,
			saleType,
			regionSido,
			startDate,
			endDate
		},
		regions: uniqueRegions
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	delete: async ({ request, locals }) => {
		const { supabase } = locals;

		// 세션 재확인
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}

		const profile = locals.profile;
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다.' });
		}

		try {
			const formData = await request.formData();
			const id = formData.get('id')?.toString();

			if (!id) {
				return fail(400, { error: '삭제할 항목을 선택해주세요.' });
			}

			// 삭제 (CASCADE로 bid_results도 자동 삭제)
			const { error } = await supabase
				.from('elevator_bids')
				.delete()
				.eq('id', id);

			if (error) {
				console.error('입찰 삭제 실패:', error);
				return fail(400, { error: '삭제에 실패했습니다.' });
			}

			return { success: true, message: '삭제되었습니다.' };
		} catch (err) {
			console.error('입찰 삭제 오류:', err);
			return fail(500, { error: '서버 오류가 발생했습니다.' });
		}
	}
};
