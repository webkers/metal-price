import { redirect, fail } from '@sveltejs/kit';

const PAGE_SIZE = 12;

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
	const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10));

	// 필터 조건을 공통으로 적용하는 헬퍼
	function applyFilters(query, { dateColumn = 'bid_deadline_date', includeComplexSearch = true } = {}) {
		if (search) {
			if (includeComplexSearch) {
				query = query.ilike('complex_name', `%${search}%`);
			} else {
				query = query.ilike('announcement_title', `%${search}%`);
			}
		}
		if (status) query = query.eq('status', status);
		if (saleType) query = query.eq('sale_type', saleType);
		if (regionSido) query = query.eq('region_sido', regionSido);
		if (startDate) query = query.gte(dateColumn, startDate);
		if (endDate) query = query.lte(dateColumn, endDate);
		return query;
	}

	function isOptionalElevatorBidColumnMissing(error) {
		const message = [
			error?.code,
			error?.message,
			error?.details,
			error?.hint
		].filter(Boolean).join(' ');

		return message.includes('bid_deadline_date') || message.includes('complex_name');
	}

	// 전체 건수 조회 (통계용)
	let countQuery = supabase
		.from('elevator_bids')
		.select('id, status, items_info', { count: 'exact' });
	countQuery = applyFilters(countQuery);
	let { data: allBids, count: totalCount, error: countError } = await countQuery;

	if (countError && isOptionalElevatorBidColumnMissing(countError)) {
		console.warn('입찰 옵션 컬럼이 아직 DB에 적용되지 않아 기본 컬럼 기준으로 통계 필터를 재시도합니다.');
		countQuery = supabase
			.from('elevator_bids')
			.select('id, status, items_info', { count: 'exact' });
		({ data: allBids, count: totalCount, error: countError } = await applyFilters(countQuery, {
			dateColumn: 'announcement_date',
			includeComplexSearch: false
		}));
	}

	if (countError) {
		console.error('입찰 통계 조회 실패:', countError);
	}

	// 페이징 적용된 목록 조회
	const from = (page - 1) * PAGE_SIZE;
	const to = from + PAGE_SIZE - 1;

	function buildListQuery({ useDeadlineDate = true, includeComplexSearch = true } = {}) {
		let query = supabase
			.from('elevator_bids')
			.select(`
				*,
				bid_results:elevator_bid_results(*),
				analysis:elevator_bid_analyses!bid_id(predicted_per_unit)
			`);

		if (useDeadlineDate) {
			query = query.order('bid_deadline_date', { ascending: false });
		}

		query = query
			.order('announcement_date', { ascending: false })
			.range(from, to);

		return applyFilters(query, {
			dateColumn: useDeadlineDate ? 'bid_deadline_date' : 'announcement_date',
			includeComplexSearch
		});
	}

	let query = buildListQuery();

	let { data: bids, error } = await query;

	if (error && isOptionalElevatorBidColumnMissing(error)) {
		console.warn('입찰 옵션 컬럼이 아직 DB에 적용되지 않아 기본 컬럼 기준으로 목록 조회를 재시도합니다.');
		({ data: bids, error } = await buildListQuery({
			useDeadlineDate: false,
			includeComplexSearch: false
		}));
	}

	if (error) {
		console.error('입찰 목록 조회 실패:', error);
	}

	// DEBUG: analysis 조인 확인
	if (bids?.length > 0) {
		const withAnalysis = bids.filter(b => b.analysis && (Array.isArray(b.analysis) ? b.analysis.length > 0 : b.analysis));
		console.log(`[DEBUG] 총 ${bids.length}건 중 analysis 있는 건: ${withAnalysis.length}건`);
		if (withAnalysis.length > 0) {
			console.log('[DEBUG] analysis 형태:', JSON.stringify(withAnalysis[0].analysis));
		}
	}

	// 통계 계산 (필터 적용된 전체 데이터 기준)
	const stats = {
		total: totalCount || 0,
		ongoing: allBids?.filter((b) => b.status === 'ongoing').length || 0,
		completed: allBids?.filter((b) => b.status === 'completed').length || 0,
		totalQuantity: allBids?.reduce((sum, b) => {
			const itemsInfo = b.items_info || [];
			return sum + itemsInfo.reduce((s, item) => s + (parseInt(item.quantity) || 0), 0);
		}, 0) || 0
	};

	const totalPages = Math.ceil((totalCount || 0) / PAGE_SIZE);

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
		pagination: {
			page,
			pageSize: PAGE_SIZE,
			totalCount: totalCount || 0,
			totalPages
		},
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
