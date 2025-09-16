import { error } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const { supabase } = locals;

	try {
		// 고철 품목 목록 가져오기
		const { data: items, error: itemsError } = await supabase
			.from('items')
			.select('*')
			.order('created_at', { ascending: false });

		if (itemsError) {
			console.error('Items load error:', itemsError);
			throw error(500, '품목 목록을 불러오는데 실패했습니다.');
		}

		return {
			items: items || [],
			meta: {
				title: '고철 목록 - Metal Price',
				description: '다양한 고철 품목을 확인하고 견적을 계산해보세요.'
			}
		};
	} catch (err) {
		console.error('Page load error:', err);
		throw error(500, '페이지를 불러오는데 실패했습니다.');
	}
}