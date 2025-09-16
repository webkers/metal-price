import { error, redirect } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	try {
		// 현재 활성 금속 가격 조회 (클라이언트에서 사용할 데이터)
		const { data: prices, error: pricesError } = await supabase
			.from('prices')
			.select('metal_name, price_per_kg')
			.eq('is_active', true)
			.order('metal_name');

		if (pricesError) {
			console.error('Prices load error:', pricesError);
			throw error(500, '금속 가격 데이터를 불러오는데 실패했습니다');
		}

		return {
			prices: prices || [],
			meta: {
				title: '신규 상품 등록 - Metal Price Admin',
				description: '새로운 고철 상품을 등록하고 금속 구성을 설정합니다.'
			}
		};
	} catch (err) {
		console.error('Page load error:', err);
		throw error(500, '페이지를 불러오는데 실패했습니다');
	}
}