import { z } from 'zod';

export const IncomingItemInputSchema = z.object({
	transaction_type: z.enum(['incoming', 'outgoing']),
	incoming_date: z.string()
		.min(1, '날짜를 입력해주세요.')
		.regex(/^\d{4}-\d{2}-\d{2}$/, '올바른 날짜 형식이 아닙니다.'),
	item_name: z.string().max(200, '상품명은 200자 이하여야 합니다.').nullish(),
	item_id: z.string().uuid('유효하지 않은 상품입니다.').nullish(),
	weight_kg: z.number().nullable().optional(),
	deduction_kg: z.number().nonnegative('감량은 0 이상이어야 합니다.').max(100000).default(0),
	unit_price: z.number().nullable().optional(),
	notes: z.string().nullish(),
	vendor_name: z.string().trim().max(200).nullish(),
	vehicle_number: z.string().trim().max(20).nullish(),
	vehicle_weight_in: z.number().nullable().optional(),
	vehicle_weight_out: z.number().nullable().optional(),
	ai_analysis_id: z.string().uuid().nullish()
});

export function parseNumericValue(value, defaultValue = null) {
	if (value === null || value === undefined) return defaultValue;

	const trimmed = String(value).trim().toLowerCase();
	if (!trimmed || trimmed === 'null' || trimmed === 'undefined' || trimmed === 'nan') {
		return defaultValue;
	}

	const parsed = Number.parseFloat(trimmed);
	return Number.isNaN(parsed) ? defaultValue : parsed;
}

export function determineStatus(itemName, weightKg, unitPrice) {
	const hasItemName = typeof itemName === 'string' && itemName.trim().length >= 2;
	const hasWeight = weightKg !== null && weightKg !== undefined && !Number.isNaN(weightKg) && weightKg > 0;
	const hasPrice = unitPrice !== null && unitPrice !== undefined && !Number.isNaN(unitPrice) && unitPrice >= 0;

	return hasItemName && hasWeight && hasPrice ? 'completed' : 'pending';
}

export function parseIncomingFormData(formData, defaultTransactionType = 'incoming') {
	const transactionType = formData.get('transaction_type')?.toString().trim() || defaultTransactionType;
	const incomingDate = formData.get('incoming_date')?.toString().trim();
	const itemNameRaw = formData.get('item_name')?.toString();
	const vendorNameRaw = formData.get('vendor_name')?.toString();
	const notesRaw = formData.get('notes')?.toString();
	const vehicleNumberRaw = formData.get('vehicle_number')?.toString();

	return {
		transaction_type: transactionType === 'outgoing' ? 'outgoing' : 'incoming',
		incoming_date: incomingDate,
		item_name: itemNameRaw?.trim() || null,
		item_id: formData.get('item_id')?.toString().trim() || null,
		weight_kg: parseNumericValue(formData.get('weight_kg')?.toString(), null),
		deduction_kg: parseNumericValue(formData.get('deduction_kg')?.toString(), 0),
		unit_price: parseNumericValue(formData.get('unit_price')?.toString(), null),
		notes: notesRaw?.trim() || null,
		vendor_name: vendorNameRaw?.trim() || null,
		vehicle_number: vehicleNumberRaw?.trim() || null,
		vehicle_weight_in: parseNumericValue(formData.get('vehicle_weight_in')?.toString(), null),
		vehicle_weight_out: parseNumericValue(formData.get('vehicle_weight_out')?.toString(), null),
		ai_analysis_id: formData.get('ai_analysis_id')?.toString().trim() || null
	};
}

export function validateIncomingInput(input) {
	if (!input.incoming_date) {
		return { ok: false, error: '날짜를 입력해주세요.' };
	}

	if (input.item_name && input.item_name.trim().length < 2) {
		return { ok: false, error: '상품명은 2자 이상이어야 합니다.' };
	}

	if (input.weight_kg !== null && input.weight_kg !== undefined) {
		if (Number.isNaN(input.weight_kg) || input.weight_kg <= 0) {
			return { ok: false, error: '중량은 0보다 커야 합니다.' };
		}
		if (input.weight_kg > 100000) {
			return { ok: false, error: '중량은 100,000kg 이하여야 합니다.' };
		}
	}

	if (input.unit_price !== null && input.unit_price !== undefined) {
		if (Number.isNaN(input.unit_price) || input.unit_price < 0) {
			return { ok: false, error: '단가는 0 이상이어야 합니다.' };
		}
		if (input.unit_price > 10000000) {
			return { ok: false, error: '단가는 10,000,000원 이하여야 합니다.' };
		}
	}

	if (Number.isNaN(input.deduction_kg) || input.deduction_kg < 0) {
		return { ok: false, error: '감량은 0 이상이어야 합니다.' };
	}

	if (input.weight_kg !== null && input.weight_kg > 0 && input.deduction_kg >= input.weight_kg) {
		return { ok: false, error: '감량은 총 중량보다 작아야 합니다.' };
	}

	return { ok: true };
}

export async function assertActiveItem(supabase, itemId) {
	if (!itemId) return { ok: true, item: null };

	const { data, error } = await supabase
		.from('items')
		.select('id, item_name, is_active')
		.eq('id', itemId)
		.single();

	if (error || !data) {
		return { ok: false, error: '유효하지 않은 상품입니다.' };
	}

	if (data.is_active === false) {
		return { ok: false, error: '비활성 상품은 선택할 수 없습니다.' };
	}

	return { ok: true, item: data };
}

export function normalizeIncomingPayload(input, userId) {
	const status = determineStatus(input.item_name, input.weight_kg, input.unit_price);

	return {
		transaction_type: input.transaction_type,
		incoming_date: input.incoming_date,
		item_name: input.item_name || null,
		item_id: input.item_id || null,
		weight_kg: input.weight_kg,
		deduction_kg: input.deduction_kg || 0,
		unit_price: input.unit_price,
		notes: input.notes || null,
		vendor_name: input.vendor_name || null,
		vehicle_number: input.vehicle_number || null,
		vehicle_weight_in: input.vehicle_weight_in,
		vehicle_weight_out: input.vehicle_weight_out,
		status,
		updated_by: userId
	};
}

export async function linkAiAnalysisToIncomingItem(supabase, analysisId, incomingItemId) {
	if (!analysisId || !incomingItemId) return;

	const { error } = await supabase
		.from('incoming_ai_analyses')
		.update({ incoming_item_id: incomingItemId })
		.eq('id', analysisId);

	if (error) {
		console.warn('[INCOMING AI] 분석 기록 연결 실패:', error.message);
	}
}
