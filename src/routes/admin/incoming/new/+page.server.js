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
    item_id: z.string().uuid().optional(),
    weight_kg: z.number()
        .positive('중량은 0보다 커야 합니다')
        .max(100000, '중량은 100,000kg 이하여야 합니다'),
    unit_price: z.number()
        .nonnegative('단가는 0 이상이어야 합니다')
        .max(10000000, '단가는 10,000,000원 이하여야 합니다'),
    notes: z.string().optional(),
    vendor_name: z.string().trim().max(200).optional()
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

	// 기존 사용 거래처 목록 로드 (자동완성용)
	const { data: vendorRows } = await supabase
		.from('incoming_items')
		.select('vendor_name')
		.not('vendor_name', 'is', null)
		.neq('vendor_name', '')
		.order('vendor_name', { ascending: true })
		.limit(100);

	const vendorNames = (vendorRows || [])
		.map((r) => r.vendor_name)
		.filter((v, i, arr) => !!v && arr.indexOf(v) === i);

	return {
		meta: {
			title: '신규 입고 등록 - Metal Price Admin',
			description: '새로운 고철 입고 내역을 등록합니다.'
		},
		items: items || [],
		prices: prices || [],
		vendorNames
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	create: async ({ request, locals }) => {
		console.log('🔵 [CREATE ACTION] 시작');
		const { supabase } = locals;
		// 세션 재확인 및 필요시 갱신
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			console.log('❌ [CREATE ACTION] 세션 없음');
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}
		const profile = locals.profile;
		console.log('✅ [CREATE ACTION] 세션 유효, 사용자:', user?.id, '프로필 역할:', profile?.role);

		// 관리자 권한 확인
		if (!user || profile?.role !== 'admin') {
			console.log('❌ [CREATE ACTION] 권한 없음');
			throw redirect(303, '/login?error=unauthorized');
		}

		try {
			const formData = await request.formData();
			console.log('🔵 [CREATE ACTION] FormData 수신');

			const incomingDate = formData.get('incoming_date')?.toString().trim();
			const itemName = formData.get('item_name')?.toString().trim();
			const itemIdStr = formData.get('item_id')?.toString().trim() || null;
			const weightKgStr = formData.get('weight_kg')?.toString();
			const unitPriceStr = formData.get('unit_price')?.toString();
      const notesRaw = formData.get('notes')?.toString().trim();
      const notes = notesRaw && notesRaw.length > 0 ? notesRaw : undefined;
			const vendorNameRaw = formData.get('vendor_name')?.toString().trim();
			const vendorName = vendorNameRaw && vendorNameRaw.length > 0 ? vendorNameRaw : undefined;

      console.log('🔵 [CREATE ACTION] 파싱된 데이터:', { incomingDate, itemName, itemIdStr, weightKgStr, unitPriceStr, notes });

			// 숫자 변환
			const weightKg = parseFloat(weightKgStr || '0');
			const unitPrice = parseFloat(unitPriceStr || '0');

			console.log('🔵 [CREATE ACTION] 변환된 숫자:', { weightKg, unitPrice });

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
			console.log('📋 [CREATE ACTION] Zod 스키마 검증 시작');
			const validation = IncomingItemSchema.safeParse({
				incoming_date: incomingDate,
				item_name: itemName,
				item_id: itemIdStr ?? undefined,
				weight_kg: weightKg,
				unit_price: unitPrice,
				notes,
				vendor_name: vendorName
			});

			if (!validation.success) {
				const errors = validation.error.errors || [];
				console.error('❌ [CREATE ACTION] Zod 검증 실패:', errors);
				return fail(400, {
          error: errors[0]?.message || '입력 데이터가 유효하지 않습니다',
					fieldErrors: errors.reduce((acc, err) => {
						const field = err.path[0];
						if (field) acc[field] = err.message;
						return acc;
					}, {})
				});
			}
			console.log('✅ [CREATE ACTION] Zod 검증 통과');

      // item_id가 온 경우 실제 존재/활성 여부 확인 (정합성 보강)
      if (itemIdStr) {
        const { data: itemCheck, error: itemCheckError } = await supabase
          .from('items')
          .select('id, item_name, is_active')
          .eq('id', itemIdStr)
          .single();

        if (itemCheckError || !itemCheck) {
          return fail(400, { error: '유효하지 않은 상품입니다.' });
        }

        if (itemCheck.is_active === false) {
          return fail(400, { error: '비활성 상품은 선택할 수 없습니다.' });
        }
      }

			// 입고 기록 생성
			console.log('🔵 [CREATE ACTION] INSERT 시도:', {
				incoming_date: incomingDate,
				item_name: itemName,
        item_id: itemIdStr,
				weight_kg: weightKg,
				unit_price: unitPrice,
				vendor_name: vendorName
			});

			const { data: newItem, error: insertError } = await supabase
				.from('incoming_items')
				.insert({
					incoming_date: incomingDate,
					item_name: itemName,
					item_id: itemIdStr,
					weight_kg: weightKg,
					unit_price: unitPrice,
					notes,
					vendor_name: vendorName,
					created_by: user.id,
					updated_by: user.id
				})
				.select()
				.single();

			if (insertError) {
        console.error('❌ [CREATE ACTION] INSERT 실패:', insertError);
        // 에러 메시지/코드/힌트를 사용자에게 전달 (민감정보 제외)
        return fail(400, { error: insertError.message || '입고 등록에 실패했습니다.' });
			}

			console.log('✅ [CREATE ACTION] INSERT 성공:', newItem);
			// 리다이렉트 대신 성공 JSON 반환 → 클라이언트가 지연 후 목록으로 이동
			return { success: true, id: newItem.id };

		} catch (err) {
			if (err.status === 303) {
				throw err; // 리다이렉트는 그대로 전달
			}
			console.error('입고 등록 처리 오류:', err);
			return fail(500, { error: '서버 오류가 발생했습니다.' });
		}
	}
};
