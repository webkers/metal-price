import { error, redirect, fail } from '@sveltejs/kit';
import { z } from 'zod';
import { calculateVehicleWeight } from '$lib/server/incomingItems.js';

// 입력 검증 스키마 (필수 정보를 선택 사항으로 변경 - 상태 관리 기능)
// 비즈니스 로직 검증(positive, max 등)은 수동 검증에서 처리하므로 Zod는 타입만 검증
const IncomingItemSchema = z.object({
	transaction_type: z.enum(['incoming', 'outgoing'], {
		errorMap: () => ({ message: '거래 유형을 선택해주세요' })
	}),
	incoming_date: z.string()
		.min(1, '날짜를 선택해주세요')
		.regex(/^\d{4}-\d{2}-\d{2}$/, '올바른 날짜 형식이 아닙니다'),
	// item_name, weight_kg, unit_price는 이제 선택 사항 (대기중 상태 저장 가능)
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
export async function load({ locals, url }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	// URL 파라미터에서 거래 유형 가져오기 (기본값: incoming)
	const transactionType = url.searchParams.get('type') === 'outgoing' ? 'outgoing' : 'incoming';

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

	const isOutgoing = transactionType === 'outgoing';

	return {
		meta: {
			title: isOutgoing ? '신규 출고 등록 - Metal Price Admin' : '신규 입고 등록 - Metal Price Admin',
			description: isOutgoing ? '새로운 고철 출고 내역을 등록합니다.' : '새로운 고철 입고 내역을 등록합니다.'
		},
		transactionType,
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

			const transactionTypeRaw = formData.get('transaction_type')?.toString().trim();
			const transactionType = transactionTypeRaw === 'outgoing' ? 'outgoing' : 'incoming';
			const incomingDate = formData.get('incoming_date')?.toString().trim();
			const itemName = formData.get('item_name')?.toString().trim();
			const itemIdStr = formData.get('item_id')?.toString().trim() || null;
			const weightKgStr = formData.get('weight_kg')?.toString();
			const unitPriceStr = formData.get('unit_price')?.toString();
			const notesRaw = formData.get('notes')?.toString().trim();
			const notes = notesRaw && notesRaw.length > 0 ? notesRaw : undefined;
			const vendorNameRaw = formData.get('vendor_name')?.toString().trim();
			const vendorName = vendorNameRaw && vendorNameRaw.length > 0 ? vendorNameRaw : undefined;
			const vehicleNumberRaw = formData.get('vehicle_number')?.toString().trim();
			const vehicleNumber = vehicleNumberRaw && vehicleNumberRaw.length > 0 ? vehicleNumberRaw : null;
			const weightMode = formData.get('weight_mode')?.toString().trim() === 'vehicle'
				? 'vehicle'
				: 'manual';

			// 차량 무게, 감량 문자열 가져오기
			const vehicleWeightInStr = formData.get('vehicle_weight_in')?.toString();
			const vehicleWeightOutStr = formData.get('vehicle_weight_out')?.toString();
			const deductionKgStr = formData.get('deduction_kg')?.toString();

			// 숫자 변환 헬퍼 함수 (빈 값, "null", "undefined", NaN 모두 처리)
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

			console.log('🔵 [CREATE ACTION] 파싱된 데이터:', { transactionType, incomingDate, itemName, itemIdStr, weightMode, weightKgStr, unitPriceStr, deductionKgStr, notes, vehicleWeightIn, vehicleWeightOut });
			console.log('🔵 [CREATE ACTION] 변환된 숫자:', { weightKg, unitPrice, deductionKg });

			// 기본 검증 - 날짜만 필수, 나머지는 상태 관리로 처리
			if (!incomingDate) {
				return fail(400, { error: '날짜를 입력해주세요.' });
			}

			// 중량이 입력된 경우에만 검증
			if (weightKg !== null && (isNaN(weightKg) || weightKg <= 0)) {
				return fail(400, { error: '중량은 0보다 커야 합니다.' });
			}

			if (weightMode === 'vehicle' && vehicleWeightIn !== null && vehicleWeightOut !== null && weightKg === null) {
				return fail(400, {
					error: transactionType === 'outgoing'
						? '출차 중량이 입차 중량보다 커야 합니다.'
						: '입차 중량이 출차 중량보다 커야 합니다.'
				});
			}

			// 단가가 입력된 경우에만 검증
			if (unitPrice !== null && (isNaN(unitPrice) || unitPrice < 0)) {
				return fail(400, { error: '단가는 0 이상이어야 합니다.' });
			}

			// 감량 검증 (입력된 경우)
			if (isNaN(deductionKg) || deductionKg < 0) {
				return fail(400, { error: '감량은 0 이상이어야 합니다.' });
			}

			// 감량이 총 중량보다 크거나 같으면 에러 (둘 다 입력된 경우에만)
			if (weightKg !== null && weightKg > 0 && deductionKg >= weightKg) {
				return fail(400, { error: '감량은 총 중량보다 작아야 합니다.' });
			}

			// 상태 자동 결정
			const status = determineStatus(itemName, weightKg, unitPrice);
			console.log('🔵 [CREATE ACTION] 결정된 상태:', status);

			// 스키마 검증
			console.log('📋 [CREATE ACTION] Zod 스키마 검증 시작');
			const validation = IncomingItemSchema.safeParse({
				transaction_type: transactionType,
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
				console.error('❌ [CREATE ACTION] Zod 검증 실패:', JSON.stringify(validation.error.issues, null, 2));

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

			// 거래 기록 생성
			const typeLabel = transactionType === 'outgoing' ? '출고' : '입고';
			console.log(`🔵 [CREATE ACTION] ${typeLabel} INSERT 시도:`, {
				transaction_type: transactionType,
				incoming_date: incomingDate,
				item_name: itemName,
				item_id: itemIdStr,
				weight_kg: weightKg,
				deduction_kg: deductionKg,
				unit_price: unitPrice,
				vendor_name: vendorName
			});

			const { data: newItem, error: insertError } = await supabase
				.from('incoming_items')
				.insert({
					transaction_type: transactionType,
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
					status,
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
			return { success: true, id: newItem.id, status: newItem.status };

		} catch (err) {
			if (err.status === 303) {
				throw err; // 리다이렉트는 그대로 전달
			}
			console.error('입고 등록 처리 오류:', err);
			return fail(500, { error: '서버 오류가 발생했습니다.' });
		}
	}
};
