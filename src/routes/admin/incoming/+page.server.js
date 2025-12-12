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
		// 입고 데이터 로드 (날짜순 최신순)
        const { data: incomingItems, error: itemsError } = await supabase
			.from('incoming_items')
			.select(`
				id,
				incoming_date,
				item_name,
				vendor_name,
				weight_kg,
				unit_price,
				total_price,
				notes,
				created_at,
				updated_at
			`)
            .gte('incoming_date', from)
            .lte('incoming_date', to)
			.order('incoming_date', { ascending: false })
			.order('created_at', { ascending: false });

		if (itemsError) {
			console.error('Incoming items load error:', itemsError);
			throw error(500, '입고 데이터를 불러오는데 실패했습니다');
		}

		// 통계 계산
		const stats = {
			total_items: incomingItems?.length || 0,
			total_weight: incomingItems?.length > 0
				? incomingItems.reduce((sum, item) => sum + (Number(item.weight_kg) || 0), 0)
				: 0,
			total_value: incomingItems?.length > 0
				? incomingItems.reduce((sum, item) => sum + (Number(item.total_price) || 0), 0)
				: 0,
			avg_unit_price: incomingItems?.length > 0
				? Math.round(incomingItems.reduce((sum, item) => sum + (Number(item.unit_price) || 0), 0) / incomingItems.length)
				: 0
		};

        return {
			incomingItems: incomingItems || [],
			stats,
            range: { start: from, end: to },
			meta: {
				title: '입고 관리 - Metal Price Admin',
				description: '고철 입고 내역을 관리하고 조회합니다.'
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
				return fail(404, { error: '존재하지 않는 입고 기록입니다' });
			}

			// 삭제 (하드 삭제)
			const { error: deleteError } = await supabase
				.from('incoming_items')
				.delete()
				.eq('id', id);

			if (deleteError) {
				console.error('Delete error:', deleteError);
				return fail(500, { error: '입고 기록을 삭제하는데 실패했습니다' });
			}

			return {
				success: true,
				message: `${existing.item_name} 입고 기록이 성공적으로 삭제되었습니다`
			};

		} catch (err) {
			console.error('Delete action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
