import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { calculateVehicleWeight } from '$lib/server/incomingItems.js';

// 입력 검증 스키마 (필수 정보를 선택 사항으로 변경 - 상태 관리 기능)
// 비즈니스 로직 검증(positive, max 등)은 수동 검증에서 처리하므로 Zod는 타입만 검증
const IncomingItemUpdateSchema = z.object({
	incoming_date: z.string()
		.min(1, '날짜를 선택해주세요')
		.regex(/^\d{4}-\d{2}-\d{2}$/, '올바른 날짜 형식이 아닙니다'),
	item_name: z.string()
		.max(200, '상품명은 200자 이하여야 합니다')
		.nullish(),
	item_id: z.string().uuid().nullish(),
	// null 허용: 대기중 상태로 저장 가능 (비즈니스 검증은 수동으로)
	weight_kg: z.number().nullable().optional(),
	deduction_kg: z.number().nonnegative().max(100000).default(0),
	// null 허용: 대기중 상태로 저장 가능 (비즈니스 검증은 수동으로)
	unit_price: z.number().nullable().optional(),
	notes: z.string().nullish(),
	vendor_name: z.string().trim().max(200).nullish(),
	vehicle_number: z.string().trim().max(20).nullish(),
	vehicle_weight_in: z.number().nullable().optional(),
	vehicle_weight_out: z.number().nullable().optional()
});

/**
 * 필수 정보 완성도에 따라 상태 결정
 * @param {string|null|undefined} itemName - 상품명
 * @param {number|null|undefined} weightKg - 중량
 * @param {number|null|undefined} unitPrice - 단가
 * @returns {'pending' | 'completed'} 상태
 */
function determineStatus(itemName, weightKg, unitPrice) {
	const hasItemName = itemName && typeof itemName === 'string' && itemName.trim().length >= 2;
	const hasWeight = weightKg !== null && weightKg !== undefined && !isNaN(weightKg) && weightKg > 0;
	const hasPrice = unitPrice !== null && unitPrice !== undefined && !isNaN(unitPrice) && unitPrice >= 0;

	return (hasItemName && hasWeight && hasPrice) ? 'completed' : 'pending';
}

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
				vehicle_number,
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

		let linkedItem = null;
		if (item.item_id) {
			const { data: linked } = await supabase
				.from('items')
				.select('id, item_name, image_url, is_active')
				.eq('id', item.item_id)
				.single();
			linkedItem = linked || null;
		}

		return {
			item,
			items: items || [],
			prices: prices || [],
			vendorNames,
			linkedItem,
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
			// 존재 여부와 거래 유형은 서버 데이터 기준으로 확인합니다.
			const { data: existing } = await supabase
				.from('incoming_items')
				.select('item_name, transaction_type')
				.eq('id', id)
				.single();

			if (!existing) {
				return fail(404, { error: '존재하지 않는 거래 기록입니다' });
			}

			const formData = await request.formData();
			const transactionType = existing.transaction_type === 'outgoing' ? 'outgoing' : 'incoming';
			const incomingDate = formData.get('incoming_date')?.toString().trim();
			const itemNameRaw = formData.get('item_name')?.toString();
			const itemName = itemNameRaw?.trim() || null;
			const weightKgStr = formData.get('weight_kg')?.toString();
			const unitPriceStr = formData.get('unit_price')?.toString();
			const notesRaw = formData.get('notes')?.toString();
			const notes = notesRaw?.trim() || null;
			const itemIdStr = formData.get('item_id')?.toString().trim() || null;
			const vendorNameRaw = formData.get('vendor_name')?.toString();
			const vendorName = vendorNameRaw?.trim() || null;
			const vehicleNumberRaw = formData.get('vehicle_number')?.toString();
			const vehicleNumber = vehicleNumberRaw?.trim() || null;
			const weightMode = formData.get('weight_mode')?.toString().trim() === 'vehicle'
				? 'vehicle'
				: 'manual';

			// 차량 무게 파싱
			const vehicleWeightInStr = formData.get('vehicle_weight_in')?.toString();
			const vehicleWeightOutStr = formData.get('vehicle_weight_out')?.toString();

			// 감량 파싱
			const deductionKgStr = formData.get('deduction_kg')?.toString();

			// 숫자 변환 헬퍼 함수 (빈 값, "null", "undefined", NaN 모두 null로 처리)
			function parseNumericValue(str, defaultValue = null) {
				if (!str) return defaultValue;
				const trimmed = str.trim().toLowerCase();
				if (trimmed === '' || trimmed === 'null' || trimmed === 'undefined' || trimmed === 'nan') {
					return defaultValue;
				}
				const parsed = parseFloat(str);
				return isNaN(parsed) ? defaultValue : parsed;
			}

			// 숫자 변환 (빈 값이면 null로 처리 - 대기중 상태 저장 가능)
			let weightKg = parseNumericValue(weightKgStr, null);
			const unitPrice = parseNumericValue(unitPriceStr, null);
			const deductionKg = parseNumericValue(deductionKgStr, 0);
			const vehicleWeightIn = weightMode === 'vehicle'
				? parseNumericValue(vehicleWeightInStr, null)
				: null;
			const vehicleWeightOut = weightMode === 'vehicle'
				? parseNumericValue(vehicleWeightOutStr, null)
				: null;

			if (weightMode === 'vehicle') {
				weightKg = calculateVehicleWeight(transactionType, vehicleWeightIn, vehicleWeightOut);
			}

			console.log('🔵 [UPDATE] 파싱된 값:', { weightMode, weightKgStr, weightKg, unitPriceStr, unitPrice, deductionKgStr, deductionKg });

			// 기본 검증 - 날짜만 필수, 나머지는 상태 관리로 처리
			if (!incomingDate) {
				return fail(400, { error: '날짜를 입력해주세요' });
			}

			// 중량이 입력된 경우에만 검증 (null은 허용 - 대기중 상태)
			if (weightKg !== null && (isNaN(weightKg) || weightKg <= 0)) {
				console.log('❌ [UPDATE] 중량 검증 실패:', { weightKg });
				return fail(400, { error: '중량은 0보다 커야 합니다' });
			}

			if (weightMode === 'vehicle' && vehicleWeightIn !== null && vehicleWeightOut !== null && weightKg === null) {
				return fail(400, {
					error: transactionType === 'outgoing'
						? '출차 중량이 입차 중량보다 커야 합니다.'
						: '입차 중량이 출차 중량보다 커야 합니다.'
				});
			}

			// 단가가 입력된 경우에만 검증 (null은 허용 - 대기중 상태)
			if (unitPrice !== null && (isNaN(unitPrice) || unitPrice < 0)) {
				console.log('❌ [UPDATE] 단가 검증 실패:', { unitPrice });
				return fail(400, { error: '단가는 0 이상이어야 합니다' });
			}

			// 감량 검증
			if (isNaN(deductionKg) || deductionKg < 0) {
				return fail(400, { error: '감량은 0 이상이어야 합니다' });
			}

			// 감량이 총 중량보다 크거나 같으면 에러 (둘 다 입력된 경우에만)
			if (weightKg !== null && weightKg > 0 && deductionKg >= weightKg) {
				return fail(400, { error: '감량은 총 중량보다 작아야 합니다.' });
			}

			// 상태 자동 결정
			const status = determineStatus(itemName, weightKg, unitPrice);
			console.log('🔵 [UPDATE] 결정된 상태:', status);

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
				vehicle_number: vehicleNumber,
				vehicle_weight_in: vehicleWeightIn,
				vehicle_weight_out: vehicleWeightOut
			});

			if (!validation.success) {
				console.log('❌ [UPDATE] Zod 검증 실패:', JSON.stringify(validation.error.issues, null, 2));

				// Zod 에러에서 사용자 친화적 메시지 추출
				let errorMessage = '입력 데이터가 유효하지 않습니다';
				const issues = validation.error.issues || [];

				for (const issue of issues) {
					// union 에러의 경우 unionErrors 내부 메시지 확인
					if (issue.code === 'invalid_union' && issue.unionErrors) {
						for (const unionError of issue.unionErrors) {
							const subIssue = unionError.issues?.[0];
							if (subIssue?.message && subIssue.message !== 'Invalid input') {
								errorMessage = subIssue.message;
								break;
							}
						}
						if (errorMessage !== '입력 데이터가 유효하지 않습니다') break;
					} else if (issue.message && issue.message !== 'Invalid input') {
						errorMessage = issue.message;
						break;
					}
				}

				return fail(400, { error: errorMessage });
			}

			console.log('✅ [UPDATE] 검증 통과');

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
					item_name: itemName || null,
					item_id: itemIdStr,
					weight_kg: weightKg,
					deduction_kg: deductionKg,
					unit_price: unitPrice,
					notes,
					vendor_name: vendorName,
					vehicle_number: vehicleNumber,
					vehicle_weight_in: vehicleWeightIn,
					vehicle_weight_out: vehicleWeightOut,
					status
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
