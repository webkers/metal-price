import { error } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const { supabase } = locals;

	try {
		console.log('Loading items from database...');

		// 고철 품목 목록과 금속 가격 정보를 병렬로 가져오기
		const [itemsResponse, pricesResponse] = await Promise.all([
        supabase
                .from('items')
                .select(`
                        id,
                        item_name,
                        description,
                        default_weight,
                        image_url,
                        composition,
                        margin_rate,
                        category_id,
                        created_at,
                        updated_at,
                        is_active
                `)
                .eq('is_active', true)
                .order('created_at', { ascending: false }),

        supabase
                .from('prices')
                .select(`
                        id,
                        metal_name,
                        price_per_kg,
                        is_active,
                        updated_at
                `)
                .eq('is_active', true)
                .order('updated_at', { ascending: false })
        ]);

		if (itemsResponse.error) {
			console.error('Items load error:', itemsResponse.error);
			throw error(500, '품목 목록을 불러오는데 실패했습니다.');
		}

		if (pricesResponse.error) {
			console.error('Prices load error:', pricesResponse.error);
			throw error(500, '금속 가격을 불러오는데 실패했습니다.');
		}

        const items = itemsResponse.data || [];
        const prices = pricesResponse.data || [];

        // 활성 카테고리 로드
        const { data: categories, error: categoriesError } = await supabase
            .from('categories')
            .select('id, name, sort_order, is_active')
            .eq('is_active', true)
            .order('sort_order', { ascending: true });
        if (categoriesError) {
            console.error('Categories load error:', categoriesError);
        }

		console.log(`Items loaded: ${items.length} items`);
		console.log(`Prices loaded: ${prices.length} prices`);
		console.log('🔍 실제 가격 데이터:', prices);
		if (pricesResponse.error) {
			console.error('❌ Prices 로드 에러:', pricesResponse.error);
		}

		return {
            items,
            prices,
            categories: categories || [],
            meta: {
				title: '고철 목록 - Metal Price',
				description: '다양한 고철 품목 정보를 확인해보세요.'
			}
		};
	} catch (err) {
		console.error('Page load error:', err);
		throw error(500, '페이지를 불러오는데 실패했습니다.');
	}
}
