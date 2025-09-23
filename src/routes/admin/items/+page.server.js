import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';

// 입력 검증 스키마
const ItemSchema = z.object({
	item_name: z.string()
		.min(1, '상품명을 입력해주세요')
		.max(100, '상품명은 100자 이하여야 합니다')
		.regex(/^[가-힣a-zA-Z0-9\s\(\)\-\.\,\:\[\]\_]+$/, '상품명에 사용할 수 없는 문자가 포함되어 있습니다'),
	description: z.string().optional(),
	composition: z.record(z.number().positive('비율은 0보다 커야 합니다').max(1, '비율은 1 이하여야 합니다'))
		.refine(
			(data) => Object.values(data).reduce((sum, val) => sum + val, 0) <= 1,
			'금속 구성 비율의 합이 1을 초과할 수 없습니다'
		)
});

const UpdateItemSchema = ItemSchema.extend({
	id: z.string().uuid('올바른 ID 형식이 아닙니다')
});

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	try {
		// 상품 데이터 로드
    const { data: items, error: itemsError } = await supabase
        .from('items')
        .select(`
            id,
            item_name,
            description,
            image_url,
            composition,
            margin_rate,
            category_id,
            estimated_value_per_kg,
            is_active,
            created_at,
            updated_at
        `)
        .eq('is_active', true)
        .order('created_at', { ascending: false });

		if (itemsError) {
			console.error('Items load error:', itemsError);
			throw error(500, '상품 데이터를 불러오는데 실패했습니다');
		}

    		// 금속 가격 데이터도 함께 로드 (클라이언트에서 사용)
    	const { data: prices, error: pricesError } = await supabase
        .from('prices')
        .select('metal_name, price_per_kg')
        .eq('is_active', true);

		if (pricesError) {
			console.error('Prices load error:', pricesError);
			// 가격 로드 실패는 치명적이지 않음
		}


			// 카테고리 로드 (필터/표시용)
			const { data: categories, error: categoriesError } = await supabase
				.from('categories')
				.select('id, name, sort_order, is_active')
				.eq('is_active', true)
				.order('sort_order', { ascending: true });

			if (categoriesError) {
				console.error('Categories load error:', categoriesError);
			}

			// 통계 계산
			const stats = {
			total_items: items?.length || 0,
			avg_value: items?.length > 0
				? Math.round(items.reduce((sum, item) => sum + (Number(item.estimated_value_per_kg) || 0), 0) / items.length)
				: 0,
			highest_value: items?.length > 0
				? Math.max(...items.map(item => Number(item.estimated_value_per_kg) || 0))
				: 0,
			total_metals: prices?.length || 0
		};

    return {
        items: items || [],
        prices: prices || [],
        categories: categories || [],
        stats,
        meta: {
            title: '상품 관리 - Metal Price Admin',
            description: '고철 상품을 관리하고 조회합니다.'
        }
		};
		} catch (err) {
			console.error('Page load error:', err);
			throw error(500, '페이지를 불러오는데 실패했습니다');
		}
}

/** @type {import('./$types').Actions} */
export const actions = {
	// 상품 삭제 (소프트 삭제)
	delete: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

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
				.from('items')
				.select('item_name, is_active')
				.eq('id', id)
				.single();

			if (!existing) {
				return fail(404, { error: '존재하지 않는 상품입니다' });
			}

			if (!existing.is_active) {
				return fail(400, { error: '이미 삭제된 상품입니다' });
			}

			// 소프트 삭제 (is_active = false)
			const { error: deleteError } = await supabase
				.from('items')
				.update({
					is_active: false,
					updated_by: user.id
				})
				.eq('id', id);

			if (deleteError) {
				console.error('Delete error:', deleteError);
				return fail(500, { error: '상품을 삭제하는데 실패했습니다' });
			}

			return {
				success: true,
				message: `${existing.item_name} 상품이 성공적으로 삭제되었습니다`
			};

		} catch (err) {
			console.error('Delete action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 상품 정보 수정 (간단한 필드만)
	update: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const id = formData.get('id')?.toString();
			const itemName = formData.get('item_name')?.toString().trim();
			const description = formData.get('description')?.toString().trim();

			if (!id || !itemName) {
				return fail(400, { error: '필수 항목을 입력해주세요' });
			}

			// 기본 검증
			const validation = z.object({
				id: z.string().uuid(),
				item_name: z.string().min(1).max(100)
			}).safeParse({ id, item_name: itemName });

			if (!validation.success) {
				return fail(400, {
					error: validation.error.errors[0].message
				});
			}

			// 존재 여부 확인
			const { data: existing } = await supabase
				.from('items')
				.select('item_name')
				.eq('id', id)
				.eq('is_active', true)
				.single();

			if (!existing) {
				return fail(404, { error: '존재하지 않는 상품입니다' });
			}

			// 중복 이름 확인 (자기 자신 제외)
			const { data: duplicate } = await supabase
				.from('items')
				.select('id')
				.eq('item_name', itemName)
				.neq('id', id)
				.eq('is_active', true)
				.single();

			if (duplicate) {
				return fail(400, { error: '이미 존재하는 상품명입니다' });
			}

			// 데이터 업데이트
			const { data, error: updateError } = await supabase
				.from('items')
				.update({
					item_name: itemName,
					description: description || null,
					updated_by: user.id
				})
				.eq('id', id)
				.select()
				.single();

			if (updateError) {
				console.error('Update error:', updateError);
				return fail(500, { error: '상품을 수정하는데 실패했습니다' });
			}

			return {
				success: true,
				message: `${itemName} 상품이 성공적으로 수정되었습니다`,
				data
			};

		} catch (err) {
			console.error('Update action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
