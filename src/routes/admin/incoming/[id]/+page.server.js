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
    item_id: z.string().uuid().optional(),
    weight_kg: z.number()
        .positive('중량은 0보다 커야 합니다')
        .max(100000, '중량은 100,000kg 이하여야 합니다'),
    deduction_kg: z.number()
        .nonnegative('감량은 0 이상이어야 합니다')
        .max(100000, '감량은 100,000kg 이하여야 합니다')
        .default(0),
    unit_price: z.number()
        .nonnegative('단가는 0 이상이어야 합니다')
        .max(10000000, '단가는 10,000,000원 이하여야 합니다'),
    notes: z.string().optional(),
    vendor_name: z.string().trim().max(200).optional(),
    vehicle_weight_in: z.number().positive().max(100000).optional().nullable(),
    vehicle_weight_out: z.number().positive().max(100000).optional().nullable()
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
		// 특정 거래 데이터 로드
		const { data: item, error: itemError } = await supabase
			.from('incoming_items')
            .select(`
				id,
				incoming_date,
				item_name,
				item_id,
				weight_kg,
				deduction_kg,
				unit_price,
				total_price,
                notes,
                vendor_name,
				vehicle_weight_in,
				vehicle_weight_out,
				transaction_type,
				created_at,
				updated_at
			`)
			.eq('id', id)
			.single();

		if (itemError || !item) {
			console.error('Transaction item load error:', itemError);
			throw error(404, '거래 기록을 찾을 수 없습니다');
		}

		// 활성 상품 및 가격 목록 (상품 변경 다이얼로그 용)
		const { data: items } = await supabase
			.from('items')
			.select('*')
			.eq('is_active', true)
			.order('item_name', { ascending: true });

		const { data: prices } = await supabase
			.from('prices')
			.select('*')
			.eq('is_active', true)
			.order('metal_name', { ascending: true });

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

		const typeLabel = item.transaction_type === 'outgoing' ? '출고' : '입고';

        return {
            item,
            items: items || [],
            prices: prices || [],
            vendorNames,
            meta: {
                title: `${typeLabel} 수정: ${item.item_name} - Metal Price Admin`,
                description: `${item.item_name} ${typeLabel} 기록을 수정합니다.`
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
		const { supabase } = locals;
		// 세션 재확인 및 필요시 갱신
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}
		const profile = locals.profile;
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
      const notesRaw = formData.get('notes')?.toString().trim();
      const notes = notesRaw && notesRaw.length > 0 ? notesRaw : undefined;
      const itemIdStr = formData.get('item_id')?.toString().trim() || null;
            const vendorNameRaw = formData.get('vendor_name')?.toString().trim();
            const vendorName = vendorNameRaw && vendorNameRaw.length > 0 ? vendorNameRaw : undefined;

			// 차량 무게 파싱
			const vehicleWeightInStr = formData.get('vehicle_weight_in')?.toString();
			const vehicleWeightOutStr = formData.get('vehicle_weight_out')?.toString();
			const vehicleWeightIn = vehicleWeightInStr ? parseFloat(vehicleWeightInStr) : null;
			const vehicleWeightOut = vehicleWeightOutStr ? parseFloat(vehicleWeightOutStr) : null;

			// 감량 파싱
			const deductionKgStr = formData.get('deduction_kg')?.toString();

			// 숫자 변환
			const weightKg = parseFloat(weightKgStr || '0');
			const unitPrice = parseFloat(unitPriceStr || '0');
			const deductionKg = parseFloat(deductionKgStr || '0');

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

			if (isNaN(deductionKg) || deductionKg < 0) {
				return fail(400, { error: '감량을 올바르게 입력해주세요' });
			}

			// 감량이 총 중량보다 크거나 같으면 에러
			if (deductionKg >= weightKg) {
				return fail(400, { error: '감량은 총 중량보다 작아야 합니다.' });
			}

			// 스키마 검증
      const validation = IncomingItemUpdateSchema.safeParse({
				incoming_date: incomingDate,
				item_name: itemName,
        item_id: itemIdStr ?? undefined,
				weight_kg: weightKg,
				deduction_kg: deductionKg,
				unit_price: unitPrice,
                notes,
                vendor_name: vendorName,
				vehicle_weight_in: vehicleWeightIn,
				vehicle_weight_out: vehicleWeightOut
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
				return fail(404, { error: '존재하지 않는 거래 기록입니다' });
			}

			// 데이터 업데이트
      // item_id가 온 경우 존재/활성 확인
      if (itemIdStr) {
        const { data: itemCheck, error: itemCheckError } = await supabase
          .from('items')
          .select('id, is_active')
          .eq('id', itemIdStr)
          .single();
        if (itemCheckError || !itemCheck) {
          return fail(400, { error: '유효하지 않은 상품입니다.' });
        }
        if (itemCheck.is_active === false) {
          return fail(400, { error: '비활성 상품은 선택할 수 없습니다.' });
        }
      }

      const { data, error: updateError } = await supabase
				.from('incoming_items')
				.update({
					incoming_date: incomingDate,
					item_name: itemName,
          item_id: itemIdStr,
					weight_kg: weightKg,
					deduction_kg: deductionKg,
					unit_price: unitPrice,
                    notes,
                    vendor_name: vendorName,
					vehicle_weight_in: vehicleWeightIn,
					vehicle_weight_out: vehicleWeightOut
				})
				.eq('id', id)
				.select()
				.single();

			if (updateError) {
				console.error('Update error:', updateError);
				return fail(500, { error: '거래 기록을 수정하는데 실패했습니다' });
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
		const { supabase } = locals;
		// 세션 재확인 및 필요시 갱신
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}
		const profile = locals.profile;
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
				return fail(404, { error: '존재하지 않는 거래 기록입니다' });
			}

			// 하드 삭제
			const { error: deleteError } = await supabase
				.from('incoming_items')
				.delete()
				.eq('id', id);

			if (deleteError) {
				console.error('Delete error:', deleteError);
				return fail(500, { error: '거래 기록을 삭제하는데 실패했습니다' });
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
