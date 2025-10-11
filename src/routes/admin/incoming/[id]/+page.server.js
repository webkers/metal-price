import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';

// 입력 검증 스키마
const IncomingItemUpdateSchema = z.object({
	incoming_date: z.string()
		.min(1, '입고일을 선택해주세요')
		.regex(/^\d{4}-\d{2}-\d{2}$/, '올바른 날짜 형식이 아닙니다'),
	item_name: z.string()
		.min(1, '상품명을 입력해주세요')
		.max(200, '상품명은 200자 이하여야 합니다'),
	weight_kg: z.number()
		.positive('중량은 0보다 커야 합니다')
		.max(100000, '중량은 100,000kg 이하여야 합니다'),
	unit_price: z.number()
		.nonnegative('단가는 0 이상이어야 합니다')
		.max(10000000, '단가는 10,000,000원 이하여야 합니다'),
	notes: z.string().optional()
});

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, params }) {
	const { supabase, user, profile } = locals;
	const { id } = params;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	// UUID 형식 검증
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
		throw error(400, '올바른 ID 형식이 아닙니다');
	}

	try {
		// 특정 입고 데이터 로드
		const { data: item, error: itemError } = await supabase
			.from('incoming_items')
			.select(`
				id,
				incoming_date,
				item_name,
				weight_kg,
				unit_price,
				total_price,
				notes,
				created_at,
				updated_at
			`)
			.eq('id', id)
			.single();

		if (itemError || !item) {
			console.error('Incoming item load error:', itemError);
			throw error(404, '입고 기록을 찾을 수 없습니다');
		}

		return {
			item,
			meta: {
				title: `입고 수정: ${item.item_name} - Metal Price Admin`,
				description: `${item.item_name} 입고 기록을 수정합니다.`
			}
		};
	} catch (err) {
		console.error('Page load error:', err);
		if (err.status) throw err; // 이미 error() 객체인 경우
		throw error(500, '페이지를 불러오는데 실패했습니다');
	}
}

/** @type {import('./$types').Actions} */
export const actions = {
	// 입고 정보 수정
	update: async ({ locals, params, request }) => {
		const { supabase, user, profile } = locals;
		const { id } = params;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		// UUID 형식 검증
		if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
			return fail(400, { error: '올바른 ID 형식이 아닙니다' });
		}

		try {
			const formData = await request.formData();
			const incomingDate = formData.get('incoming_date')?.toString().trim();
			const itemName = formData.get('item_name')?.toString().trim();
			const weightKgStr = formData.get('weight_kg')?.toString();
			const unitPriceStr = formData.get('unit_price')?.toString();
			const notes = formData.get('notes')?.toString().trim() || null;

			// 숫자 변환
			const weightKg = parseFloat(weightKgStr || '0');
			const unitPrice = parseFloat(unitPriceStr || '0');

			// 기본 검증
			if (!incomingDate || !itemName) {
				return fail(400, { error: '필수 항목을 입력해주세요' });
			}

			if (isNaN(weightKg) || weightKg <= 0) {
				return fail(400, { error: '중량을 올바르게 입력해주세요' });
			}

			if (isNaN(unitPrice) || unitPrice < 0) {
				return fail(400, { error: '단가를 올바르게 입력해주세요' });
			}

			// 스키마 검증
			const validation = IncomingItemUpdateSchema.safeParse({
				incoming_date: incomingDate,
				item_name: itemName,
				weight_kg: weightKg,
				unit_price: unitPrice,
				notes
			});

			if (!validation.success) {
				const errors = validation.error.errors || [];
				return fail(400, {
					error: errors[0]?.message || '입력 데이터가 유효하지 않습니다'
				});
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

			// 데이터 업데이트
			const { data, error: updateError } = await supabase
				.from('incoming_items')
				.update({
					incoming_date: incomingDate,
					item_name: itemName,
					weight_kg: weightKg,
					unit_price: unitPrice,
					notes
				})
				.eq('id', id)
				.select()
				.single();

			if (updateError) {
				console.error('Update error:', updateError);
				return fail(500, { error: '입고 기록을 수정하는데 실패했습니다' });
			}

			// 수정 완료 후 목록 페이지로 리디렉션
			throw redirect(303, '/admin/incoming');

		} catch (err) {
			console.error('Update action error:', err);
			if (err.status) throw err; // 리디렉션인 경우
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 입고 기록 삭제
	delete: async ({ locals, params }) => {
		const { supabase, user, profile } = locals;
		const { id } = params;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		// UUID 형식 검증
		if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
			return fail(400, { error: '올바른 ID 형식이 아닙니다' });
		}

		try {
			// 존재 여부 확인
			const { data: existing } = await supabase
				.from('incoming_items')
				.select('item_name')
				.eq('id', id)
				.single();

			if (!existing) {
				return fail(404, { error: '존재하지 않는 입고 기록입니다' });
			}

			// 하드 삭제
			const { error: deleteError } = await supabase
				.from('incoming_items')
				.delete()
				.eq('id', id);

			if (deleteError) {
				console.error('Delete error:', deleteError);
				return fail(500, { error: '입고 기록을 삭제하는데 실패했습니다' });
			}

			// 삭제 완료 후 목록 페이지로 리디렉션
			throw redirect(303, '/admin/incoming');

		} catch (err) {
			console.error('Delete action error:', err);
			if (err.status) throw err; // 리디렉션인 경우
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
