import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';

// 입력 검증 스키마
const ItemUpdateSchema = z.object({
	item_name: z.string()
		.min(1, '상품명을 입력해주세요')
		.max(100, '상품명은 100자 이하여야 합니다')
		.regex(/^[가-힣a-zA-Z0-9\s\(\)\-\.\,\:\[\]\_]+$/, '상품명에 사용할 수 없는 문자가 포함되어 있습니다'),
	description: z.string().optional(),
	composition: z.record(z.string(), z.number().positive('비율은 0보다 커야 합니다').max(1, '비율은 1 이하여야 합니다'))
		.refine(
			(data) => Object.values(data).reduce((sum, val) => sum + val, 0) <= 1,
			'금속 구성 비율의 합이 1을 초과할 수 없습니다'
		)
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
		// 특정 상품 데이터 로드
		const { data: item, error: itemError } = await supabase
			.from('items')
			.select(`
				id,
				item_name,
				description,
				image_url,
				composition,
				margin_rate,
				default_weight,
				category_id,
				estimated_value_per_kg,
				is_active,
				created_at,
				updated_at
			`)
			.eq('id', id)
			.eq('is_active', true)
			.single();

		if (itemError || !item) {
			console.error('Item load error:', itemError);
			throw error(404, '상품을 찾을 수 없습니다');
		}

		// 현재 활성 금속 가격 조회
		const { data: prices, error: pricesError } = await supabase
			.from('prices')
			.select('metal_name, price_per_kg')
			.eq('is_active', true)
			.order('metal_name');

		if (pricesError) {
			console.error('Prices load error:', pricesError);
			throw error(500, '금속 가격 데이터를 불러오는데 실패했습니다');
		}

		// 활성 카테고리 로드
		const { data: categories, error: categoriesError } = await supabase
			.from('categories')
			.select('id, name, is_active, sort_order')
			.eq('is_active', true)
			.order('sort_order', { ascending: true });

		if (categoriesError) {
			console.error('Categories load error:', categoriesError);
		}

		return {
			item,
			prices: prices || [],
			categories: categories || [],
			meta: {
				title: `상품 수정: ${item.item_name} - Metal Price Admin`,
				description: `${item.item_name} 상품의 정보를 수정합니다.`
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
	// 상품 정보 수정 (전체 정보 포함)
	update: async ({ locals, params, request }) => {
		const { supabase } = locals;
		const { id } = params;

		// 세션 재확인
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			console.log('❌ [ITEMS UPDATE] 세션 없음');
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}

		const profile = locals.profile;
		console.log('✅ [ITEMS UPDATE] 세션 유효, 사용자:', user?.id);

		// 권한 확인
		if (profile?.role !== 'admin') {
			console.log('❌ [ITEMS UPDATE] 권한 없음');
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		// UUID 형식 검증
		if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
			return fail(400, { error: '올바른 ID 형식이 아닙니다' });
		}

		try {
			const formData = await request.formData();
			const itemName = formData.get('item_name')?.toString().trim();
			const description = formData.get('description')?.toString().trim();
			const compositionData = formData.get('composition')?.toString();
			const marginRateStr = formData.get('margin_rate')?.toString();
			const defaultWeightStr = formData.get('default_weight')?.toString();
			const categoryId = formData.get('category_id')?.toString() || null;

			console.log('Form data received:', {
				itemName,
				description,
				compositionData,
				marginRateStr,
				defaultWeightStr
			});

			if (!itemName) {
				return fail(400, { error: '상품명을 입력해주세요' });
			}

			// 금속 구성 데이터 파싱
			let composition = {};
			if (compositionData) {
				try {
					composition = JSON.parse(compositionData);
					console.log('Parsed composition:', composition);
				} catch (e) {
					console.error('JSON parse error:', e);
					return fail(400, { error: '금속 구성 데이터 형식이 올바르지 않습니다' });
				}
			}

			// 마진율 파싱 및 검증
			let marginRate = 0;
			if (marginRateStr) {
				marginRate = parseFloat(marginRateStr);
				if (isNaN(marginRate) || marginRate < 0 || marginRate > 1) {
					return fail(400, { error: '마진율은 0.0000 ~ 1.0000 사이의 값이어야 합니다' });
				}
			}

			// 기본중량 파싱 및 검증
			let defaultWeight = 1.0;
			if (defaultWeightStr) {
				defaultWeight = parseFloat(defaultWeightStr);
				if (isNaN(defaultWeight) || defaultWeight <= 0 || defaultWeight > 10000) {
					return fail(400, { error: '기본중량은 0보다 크고 10,000kg 이하여야 합니다' });
				}
			}

			// 입력 검증
			const validation = ItemUpdateSchema.safeParse({
				item_name: itemName,
				description: description || undefined,
				composition
			});

			if (!validation.success) {
				console.log('Validation error:', validation.error);
				const errors = validation.error.errors || validation.error.issues || [];
				return fail(400, {
					error: errors[0]?.message || '입력 데이터가 유효하지 않습니다',
					fieldErrors: Object.fromEntries(
						errors.map(err => [
							err.path && err.path.length > 0 ? err.path[0] : 'general',
							err.message
						])
					)
				});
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
				return fail(400, { error: '삭제된 상품은 수정할 수 없습니다' });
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

			// 이미지 업로드 처리 (있는 경우)
			let imageUrl = null;
			const imageFile = formData.get('image');
			if (imageFile && imageFile.size > 0) {
				try {
					const fileExt = imageFile.name.split('.').pop();
					const fileName = `${Date.now()}.${fileExt}`;
					const filePath = `items/${fileName}`;

					const { error: uploadError } = await supabase.storage
						.from('product-images')
						.upload(filePath, imageFile);

					if (uploadError) throw uploadError;

					const { data } = supabase.storage
						.from('product-images')
						.getPublicUrl(filePath);

					imageUrl = data.publicUrl;
				} catch (uploadError) {
					console.error('Image upload error:', uploadError);
					return fail(500, { error: '이미지 업로드에 실패했습니다' });
				}
			}

			// 데이터 업데이트
			const updateData = {
				item_name: itemName,
				description: description || null,
				composition,
				margin_rate: marginRate,
				default_weight: defaultWeight,
				category_id: categoryId,
				updated_by: user.id
			};

			// 이미지가 업로드된 경우에만 URL 업데이트
			if (imageUrl) {
				updateData.image_url = imageUrl;
			}

			const { data, error: updateError } = await supabase
				.from('items')
				.update(updateData)
				.eq('id', id)
				.select()
				.single();

			if (updateError) {
				console.error('Update error:', updateError);
				return fail(500, { error: '상품을 수정하는데 실패했습니다' });
			}

			// 수정 완료 후 목록 페이지로 리디렉션
			throw redirect(303, '/admin/items');

		} catch (err) {
			console.error('Update action error:', err);
			if (err.status) throw err; // 리디렉션인 경우
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 상품 삭제 (소프트 삭제)
	delete: async ({ locals, params }) => {
		const { supabase } = locals;
		const { id } = params;

		// 세션 재확인
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			console.log('❌ [ITEMS DELETE] 세션 없음');
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}

		const profile = locals.profile;
		console.log('✅ [ITEMS DELETE] 세션 유효, 사용자:', user?.id);

		// 권한 확인
		if (profile?.role !== 'admin') {
			console.log('❌ [ITEMS DELETE] 권한 없음');
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		// UUID 형식 검증
		if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
			return fail(400, { error: '올바른 ID 형식이 아닙니다' });
		}

		try {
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

			// 삭제 완료 후 목록 페이지로 리디렉션
			throw redirect(303, '/admin/items');

		} catch (err) {
			console.error('Delete action error:', err);
			if (err.status) throw err; // 리디렉션인 경우
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
