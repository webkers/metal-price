import { error, redirect, fail } from '@sveltejs/kit';
import { z } from 'zod';

// 입력 검증 스키마
const IncomingItemSchema = z.object({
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
export async function load({ locals }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	// 활성 상품 목록 가져오기
	const { data: items, error: itemsError } = await supabase
		.from('items')
		.select('*')
		.eq('is_active', true)
		.order('item_name', { ascending: true });

	if (itemsError) {
		console.error('상품 목록 조회 실패:', itemsError);
	}

	// 활성 금속 단가 목록 가져오기
	const { data: prices, error: pricesError } = await supabase
		.from('prices')
		.select('*')
		.eq('is_active', true)
		.order('metal_name', { ascending: true });

	if (pricesError) {
		console.error('금속 단가 조회 실패:', pricesError);
	}

	return {
		meta: {
			title: '신규 입고 등록 - Metal Price Admin',
			description: '새로운 고철 입고 내역을 등록합니다.'
		},
		items: items || [],
		prices: prices || []
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	default: async ({ request, locals }) => {
		const { supabase, user, profile } = locals;

		// 관리자 권한 확인
		if (!user || profile?.role !== 'admin') {
			throw redirect(303, '/login?error=unauthorized');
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
				return fail(400, { error: '필수 항목을 입력해주세요.' });
			}

			if (isNaN(weightKg) || weightKg <= 0) {
				return fail(400, { error: '중량을 올바르게 입력해주세요.' });
			}

			if (isNaN(unitPrice) || unitPrice < 0) {
				return fail(400, { error: '단가를 올바르게 입력해주세요.' });
			}

			// 스키마 검증
			const validation = IncomingItemSchema.safeParse({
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

			// 입고 기록 생성
			const { data: newItem, error: insertError } = await supabase
				.from('incoming_items')
				.insert({
					incoming_date: incomingDate,
					item_name: itemName,
					weight_kg: weightKg,
					unit_price: unitPrice,
					notes
				})
				.select()
				.single();

			if (insertError) {
				console.error('입고 등록 실패:', insertError);
				return fail(500, { error: '입고 등록에 실패했습니다.' });
			}

			console.log('✅ 입고 등록 성공:', newItem.item_name);
			throw redirect(303, '/admin/incoming');

		} catch (err) {
			if (err.status === 303) {
				throw err; // 리다이렉트는 그대로 전달
			}
			console.error('입고 등록 처리 오류:', err);
			return fail(500, { error: '서버 오류가 발생했습니다.' });
		}
	}
};
