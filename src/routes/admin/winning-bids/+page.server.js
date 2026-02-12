import { error, fail, redirect } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
	const { supabase, user, profile } = locals;

	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	try {
		const statusFilter = url.searchParams.get('status') || 'all';
		const sidoFilter = url.searchParams.get('sido') || '';
		const search = url.searchParams.get('q') || '';
		const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'));
		const perPage = 12;

		// 전체 통계 (필터 무관)
		const { data: allBids } = await supabase
			.from('winning_bids')
			.select('id, status');

		const statsAll = allBids || [];
		const stats = {
			total: statsAll.length,
			waiting: statsAll.filter(b => b.status === 'waiting').length,
			in_progress: statsAll.filter(b => b.status === 'in_progress').length,
			completed: statsAll.filter(b => b.status === 'completed').length
		};

		// 필터링된 목록 조회
		let query = supabase
			.from('winning_bids')
			.select(`
				id,
				announcement_title,
				region_sido,
				region_sigungu,
				winning_amount,
				status,
				memo,
				created_at,
				updated_at,
				winning_bid_items (
					id,
					item_name,
					quantity,
					winning_bid_collections (
						id,
						collected_quantity
					)
				)
			`);

		if (statusFilter !== 'all') {
			query = query.eq('status', statusFilter);
		}
		if (sidoFilter) {
			query = query.eq('region_sido', sidoFilter);
		}
		if (search) {
			query = query.ilike('announcement_title', `%${search}%`);
		}

		// 전체 수 조회 (페이징용)
		let countQuery = supabase
			.from('winning_bids')
			.select('id', { count: 'exact', head: true });
		if (statusFilter !== 'all') countQuery = countQuery.eq('status', statusFilter);
		if (sidoFilter) countQuery = countQuery.eq('region_sido', sidoFilter);
		if (search) countQuery = countQuery.ilike('announcement_title', `%${search}%`);

		const { count } = await countQuery;
		const totalCount = count || 0;
		const totalPages = Math.ceil(totalCount / perPage);

		const { data: bids, error: bidsError } = await query
			.order('created_at', { ascending: false })
			.range((page - 1) * perPage, page * perPage - 1);

		if (bidsError) {
			console.error('Winning bids load error:', bidsError);
			throw error(500, '낙찰 데이터를 불러오는데 실패했습니다');
		}

		return {
			bids: bids || [],
			stats,
			filters: { status: statusFilter, sido: sidoFilter, search, page },
			pagination: { page, perPage, totalCount, totalPages },
			meta: {
				title: '낙찰 수거관리 - Metal Price Admin',
				description: '낙찰 정보 및 수거 현황을 관리합니다.'
			}
		};
	} catch (err) {
		if (err?.status) throw err;
		console.error('Page load error:', err);
		throw error(500, '페이지를 불러오는데 실패했습니다');
	}
}

/** @type {import('./$types').Actions} */
export const actions = {
	delete: async ({ locals, request }) => {
		const { supabase } = locals;
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}
		if (locals.profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const id = formData.get('id')?.toString();

			if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
				return fail(400, { error: '올바른 ID가 필요합니다' });
			}

			const { data: existing } = await supabase
				.from('winning_bids')
				.select('announcement_title')
				.eq('id', id)
				.single();

			if (!existing) {
				return fail(404, { error: '존재하지 않는 낙찰 정보입니다' });
			}

			// CASCADE로 winning_bid_items, winning_bid_collections 함께 삭제
			const { error: deleteError } = await supabase
				.from('winning_bids')
				.delete()
				.eq('id', id);

			if (deleteError) {
				console.error('Delete error:', deleteError);
				return fail(500, { error: '낙찰 정보를 삭제하는데 실패했습니다' });
			}

			return {
				success: true,
				message: `"${existing.announcement_title}" 낙찰 정보가 삭제되었습니다`
			};
		} catch (err) {
			console.error('Delete action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
