import { error, redirect, fail } from '@sveltejs/kit';
import { validateItemName } from '$lib/validation/itemName.js';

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


		// 활성 카테고리 조회
		const { data: categories, error: categoriesError } = await supabase
			.from('categories')
			.select('id, name, is_active, sort_order')
			.eq('is_active', true)
			.order('sort_order', { ascending: true });

		if (categoriesError) {
			console.error('Categories load error:', categoriesError);
		}

		return {
			prices: prices || [],
			categories: categories || [],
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

/** @type {import('./$types').Actions} */
export const actions = {
	default: async ({ request, locals }) => {
		const { supabase } = locals;

		// 세션 재확인
		const { session, user } = await locals.safeGetSession();
		console.log('🔍 [ITEMS CREATE] 세션 확인:', { 
			hasSession: !!session, 
			hasUser: !!user, 
			userId: user?.id,
			userEmail: user?.email 
		});

		if (!session || !user) {
			console.error('❌ [ITEMS CREATE] 세션 없음');
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}

		// 프로필 확인 및 재조회
		let profile = locals.profile;
		console.log('🔍 [ITEMS CREATE] 초기 프로필:', profile);

		if (!profile) {
			console.log('⚠️ [ITEMS CREATE] 프로필 없음, 재조회 시도');
			const { data: profileData, error: profileError } = await supabase
				.from('profiles')
				.select('*')
				.eq('id', user.id)
				.single();

			if (profileError) {
				console.error('❌ [ITEMS CREATE] 프로필 조회 실패:', profileError);
				return fail(500, { error: '사용자 프로필을 확인할 수 없습니다.' });
			}

			profile = profileData;
			console.log('✅ [ITEMS CREATE] 프로필 재조회 성공:', profile);
		}

		console.log('✅ [ITEMS CREATE] 세션 유효, 사용자:', user?.id, '프로필 역할:', profile?.role);

		// 관리자 권한 확인
		if (profile?.role !== 'admin') {
			console.error('❌ [ITEMS CREATE] 권한 없음, 역할:', profile?.role);
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			let itemName = formData.get('item_name')?.toString().trim();
			const description = formData.get('description')?.toString().trim() || null;
			const composition = formData.get('composition')?.toString();
			const marginRate = parseFloat(formData.get('margin_rate') || '0');
			const defaultWeight = parseFloat(formData.get('default_weight') || '1.0');
			const imageFile = formData.get('image');
			const categoryId = formData.get('category_id')?.toString() || null;

			// 기본 검증
			if (!itemName) {
				return fail(400, { error: '상품명을 입력해주세요.' });
			}

			const itemNameValidation = validateItemName(itemName);
			if (!itemNameValidation.success) {
				return fail(400, { error: itemNameValidation.error });
			}
			itemName = itemNameValidation.value;

			if (!composition) {
				return fail(400, { error: '금속 구성을 입력해주세요.' });
			}

			if (isNaN(marginRate) || marginRate < 0 || marginRate > 1) {
				return fail(400, { error: '마진율이 올바르지 않습니다.' });
			}

			if (isNaN(defaultWeight) || defaultWeight <= 0 || defaultWeight > 10000) {
				return fail(400, { error: '기본중량이 올바르지 않습니다.' });
			}

			let imageUrl = null;

			// 이미지 업로드 처리
			if (imageFile && imageFile.size > 0) {
				const timestamp = Date.now();
				const fileName = `${timestamp}-${imageFile.name}`;
				const filePath = `items/${fileName}`;

				try {
					const { error: uploadError } = await supabase.storage
						.from('product-images')
						.upload(filePath, imageFile);

					if (uploadError) {
						console.error('이미지 업로드 실패:', uploadError);
						return fail(400, { error: '이미지 업로드에 실패했습니다.' });
					}

					const { data } = supabase.storage
						.from('product-images')
						.getPublicUrl(filePath);

					imageUrl = data.publicUrl;
				} catch (uploadErr) {
					console.error('이미지 업로드 오류:', uploadErr);
					return fail(400, { error: '이미지 처리 중 오류가 발생했습니다.' });
				}
			}

			// 금속 구성 파싱
			let compositionData;
			try {
				compositionData = JSON.parse(composition);
			} catch {
				return fail(400, { error: '금속 구성 데이터가 올바르지 않습니다.' });
			}

			// 상품 등록
			const { data: newItem, error: insertError } = await supabase
				.from('items')
				.insert({
					item_name: itemName,
					description,
					image_url: imageUrl,
					composition: compositionData,
					margin_rate: marginRate,
					default_weight: defaultWeight,
					category_id: categoryId,
					created_by: user.id,
					updated_by: user.id
				})
				.select()
				.single();

			if (insertError) {
				console.error('상품 등록 실패:', insertError);
				return fail(500, { error: '상품 등록에 실패했습니다.' });
			}

			console.log('✅ 상품 등록 성공:', newItem.item_name);
			throw redirect(303, '/admin/items');

		} catch (err) {
			if (err.status === 303) {
				throw err; // 리다이렉트는 그대로 전달
			}
			console.error('상품 등록 처리 오류:', err);
			return fail(500, { error: '서버 오류가 발생했습니다.' });
		}
	}
};
