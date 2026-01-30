import { error, fail, redirect } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, request }) {
    const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

    try {
        // 기간 파라미터 파싱 (YYYY-MM-DD)
        const url = new URL(request.url);
        const startQ = url.searchParams.get('start');
        const endQ = url.searchParams.get('end');
        const typeFilter = url.searchParams.get('type') || 'all'; // 거래 유형 필터

        const fmt = (d) => {
            const y = d.getFullYear();
            const m = `${d.getMonth() + 1}`.padStart(2, '0');
            const day = `${d.getDate()}`.padStart(2, '0');
            return `${y}-${m}-${day}`;
        };
        const isValidDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
        const addMonths = (date, months) => {
            const d = new Date(date);
            d.setMonth(d.getMonth() + months);
            return d;
        };

        const today = new Date();
        const end = isValidDate(endQ) ? endQ : fmt(today);
        const start = isValidDate(startQ) ? startQ : fmt(addMonths(today, -1));

        const [from, to] = start > end ? [end, start] : [start, end];

		// 입고/출고 데이터 로드 (날짜순 최신순)
        let query = supabase
			.from('incoming_items')
			.select(`
				id,
				incoming_date,
				item_name,
				vendor_name,
				weight_kg,
				deduction_kg,
				unit_price,
				total_price,
				notes,
				transaction_type,
				created_at,
				updated_at
			`)
            .gte('incoming_date', from)
            .lte('incoming_date', to);

		// 거래 유형 필터 적용
		if (typeFilter === 'incoming') {
			query = query.eq('transaction_type', 'incoming');
		} else if (typeFilter === 'outgoing') {
			query = query.eq('transaction_type', 'outgoing');
		}

		const { data: incomingItems, error: itemsError } = await query
			.order('incoming_date', { ascending: false })
			.order('created_at', { ascending: false });

		if (itemsError) {
			console.error('Transaction items load error:', itemsError);
			throw error(500, '거래 데이터를 불러오는데 실패했습니다');
		}

		// 입고/출고 분리 통계 계산
		const allItems = incomingItems || [];
		const incomingOnly = allItems.filter(item => item.transaction_type === 'incoming' || !item.transaction_type);
		const outgoingOnly = allItems.filter(item => item.transaction_type === 'outgoing');

		const calculateStats = (items) => {
			const totalWeight = items.reduce((sum, item) => sum + (Number(item.weight_kg) || 0), 0);
			const totalDeduction = items.reduce((sum, item) => sum + (Number(item.deduction_kg) || 0), 0);
			const netWeight = totalWeight - totalDeduction;
			return {
				count: items.length,
				weight: totalWeight,
				deduction: totalDeduction,
				netWeight: netWeight,
				value: items.reduce((sum, item) => sum + (Number(item.total_price) || 0), 0),
				avg_price: items.length > 0
					? Math.round(items.reduce((sum, item) => sum + (Number(item.unit_price) || 0), 0) / items.length)
					: 0
			};
		};

		const incomingStats = calculateStats(incomingOnly);
		const outgoingStats = calculateStats(outgoingOnly);
		const stats = {
			incoming: incomingStats,
			outgoing: outgoingStats,
			total: calculateStats(allItems),
			net: {
				weight: incomingStats.netWeight - outgoingStats.netWeight,
				profit: outgoingStats.value - incomingStats.value
			}
		};

        return {
			incomingItems: allItems,
			stats,
			typeFilter,
            range: { start: from, end: to },
			meta: {
				title: '입출고 관리 - Metal Price Admin',
				description: '고철 입출고 내역을 관리하고 조회합니다.'
			}
		};
	} catch (err) {
		console.error('Page load error:', err);
		throw error(500, '페이지를 불러오는데 실패했습니다');
	}
}

/** @type {import('./$types').Actions} */
export const actions = {
	// 입고 기록 삭제
	delete: async ({ locals, request }) => {
		const { supabase } = locals;
		// 세션 재확인 및 필요시 갱신
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}
		const profile = locals.profile;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const id = formData.get('id')?.toString();

			if (!id) {
				return fail(400, { error: 'ID가 필요합니다' });
			}

			// UUID 형식 검증
			if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
				return fail(400, { error: '올바른 ID 형식이 아닙니다' });
			}

			// 존재 여부 확인
			const { data: existing } = await supabase
				.from('incoming_items')
				.select('item_name')
				.eq('id', id)
				.single();

			if (!existing) {
				return fail(404, { error: '존재하지 않는 거래 기록입니다' });
			}

			// 삭제 (하드 삭제)
			const { error: deleteError } = await supabase
				.from('incoming_items')
				.delete()
				.eq('id', id);

			if (deleteError) {
				console.error('Delete error:', deleteError);
				return fail(500, { error: '거래 기록을 삭제하는데 실패했습니다' });
			}

			return {
				success: true,
				message: `${existing.item_name} 거래 기록이 성공적으로 삭제되었습니다`
			};

		} catch (err) {
			console.error('Delete action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
