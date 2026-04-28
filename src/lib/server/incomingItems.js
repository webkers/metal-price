import { z } from 'zod';
import { normalizeAiText } from '$lib/server/aiItemMetadata.js';

const PRICE_FEEDBACK_SOURCE_PRIORITY = [
	'matched_item_history',
	'market_adjusted_feedback',
	'photo_similarity',
	'history_median',
	'composition_market'
];

export const IncomingItemInputSchema = z.object({
	transaction_type: z.enum(['incoming', 'outgoing']),
	weight_mode: z.enum(['vehicle', 'manual']).default('manual'),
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

export function calculateVehicleWeight(transactionType, vehicleWeightIn, vehicleWeightOut) {
	if (vehicleWeightIn === null || vehicleWeightIn === undefined) return null;
	if (vehicleWeightOut === null || vehicleWeightOut === undefined) return null;

	const calculated = transactionType === 'outgoing'
		? vehicleWeightOut - vehicleWeightIn
		: vehicleWeightIn - vehicleWeightOut;

	return calculated > 0 ? Math.round(calculated * 100) / 100 : null;
}

export function parseIncomingFormData(formData, defaultTransactionType = 'incoming') {
	const transactionType = formData.get('transaction_type')?.toString().trim() || defaultTransactionType;
	const normalizedTransactionType = transactionType === 'outgoing' ? 'outgoing' : 'incoming';
	const incomingDate = formData.get('incoming_date')?.toString().trim();
	const itemNameRaw = formData.get('item_name')?.toString();
	const vendorNameRaw = formData.get('vendor_name')?.toString();
	const notesRaw = formData.get('notes')?.toString();
	const vehicleNumberRaw = formData.get('vehicle_number')?.toString();
	const rawWeightMode = formData.get('weight_mode')?.toString().trim();
	const rawVehicleWeightIn = formData.get('vehicle_weight_in')?.toString();
	const rawVehicleWeightOut = formData.get('vehicle_weight_out')?.toString();
	const hasVehicleWeight = Boolean(rawVehicleWeightIn?.trim() || rawVehicleWeightOut?.trim());
	const weightMode = rawWeightMode === 'vehicle' || (!rawWeightMode && hasVehicleWeight)
		? 'vehicle'
		: 'manual';
	const vehicleWeightIn = weightMode === 'vehicle'
		? parseNumericValue(rawVehicleWeightIn, null)
		: null;
	const vehicleWeightOut = weightMode === 'vehicle'
		? parseNumericValue(rawVehicleWeightOut, null)
		: null;
	const manualWeightKg = parseNumericValue(formData.get('weight_kg')?.toString(), null);
	const weightKg = weightMode === 'vehicle'
		? calculateVehicleWeight(normalizedTransactionType, vehicleWeightIn, vehicleWeightOut)
		: manualWeightKg;

	return {
		transaction_type: normalizedTransactionType,
		weight_mode: weightMode,
		incoming_date: incomingDate,
		item_name: itemNameRaw?.trim() || null,
		item_id: formData.get('item_id')?.toString().trim() || null,
		weight_kg: weightKg,
		deduction_kg: parseNumericValue(formData.get('deduction_kg')?.toString(), 0),
		unit_price: parseNumericValue(formData.get('unit_price')?.toString(), null),
		notes: notesRaw?.trim() || null,
		vendor_name: vendorNameRaw?.trim() || null,
		vehicle_number: vehicleNumberRaw?.trim() || null,
		vehicle_weight_in: vehicleWeightIn,
		vehicle_weight_out: vehicleWeightOut,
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

	if (
		input.weight_mode === 'vehicle' &&
		input.vehicle_weight_in !== null &&
		input.vehicle_weight_in !== undefined &&
		input.vehicle_weight_out !== null &&
		input.vehicle_weight_out !== undefined &&
		(input.weight_kg === null || input.weight_kg === undefined)
	) {
		return {
			ok: false,
			error: input.transaction_type === 'outgoing'
				? '출차 중량이 입차 중량보다 커야 합니다.'
				: '입차 중량이 출차 중량보다 커야 합니다.'
		};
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

export async function recordIncomingPriceFeedback(supabase, analysisId, incomingItem, userId) {
	if (!incomingItem?.id) return;

	const actualUnitPrice = Number(incomingItem.unit_price);
	if (incomingItem.status !== 'completed' || !Number.isFinite(actualUnitPrice) || actualUnitPrice < 0) {
		await deleteIncomingPriceFeedback(supabase, incomingItem.id);
		return;
	}

	const analysis = await loadAiAnalysisForFeedback(supabase, analysisId, incomingItem.id);
	if (!analysis) return;

	const recommendations = Array.isArray(analysis.price_recommendations)
		? analysis.price_recommendations
		: [];
	const bestRecommendation = selectBestFeedbackRecommendation(
		recommendations,
		analysis.best_recommended_unit_price
	);
	const marketRecommendation = recommendations.find((item) => item?.source === 'composition_market');
	const recommendedUnitPrice = parseFiniteNumber(bestRecommendation?.unit_price);
	const marketUnitPrice = parseFiniteNumber(marketRecommendation?.unit_price);
	const weightKg = parseFiniteNumber(incomingItem.weight_kg);
	const deductionKg = parseFiniteNumber(incomingItem.deduction_kg) ?? 0;
	const totalPrice = parseFiniteNumber(incomingItem.total_price);
	const netWeightKg = Math.max((weightKg ?? 0) - deductionKg, 0);

	const payload = {
		incoming_item_id: incomingItem.id,
		ai_analysis_id: analysis.id,
		transaction_type: incomingItem.transaction_type === 'outgoing' ? 'outgoing' : 'incoming',
		incoming_date: incomingItem.incoming_date || null,
		item_id: incomingItem.item_id || null,
		item_name: incomingItem.item_name || analysis.detected_item_name || null,
		normalized_item_key: analysis.normalized_item_key || normalizeFeedbackText(incomingItem.item_name),
		quality_grade: analysis.quality_grade || 'unknown',
		tags: Array.isArray(analysis.tags) ? analysis.tags : [],
		condition: analysis.condition || null,
		contaminants: Array.isArray(analysis.contaminants) ? analysis.contaminants : [],
		weight_kg: weightKg,
		deduction_kg: deductionKg,
		actual_unit_price: actualUnitPrice,
		actual_total_price: totalPrice ?? Math.round(netWeightKg * actualUnitPrice),
		recommended_unit_price: recommendedUnitPrice,
		recommendation_source: bestRecommendation?.source || null,
		recommendation_sources: recommendations,
		market_unit_price: marketUnitPrice,
		final_to_market_ratio: marketUnitPrice && marketUnitPrice > 0
			? roundNumber(actualUnitPrice / marketUnitPrice, 6)
			: null,
		prediction_error: recommendedUnitPrice !== null
			? roundNumber(actualUnitPrice - recommendedUnitPrice, 2)
			: null,
		prediction_error_pct: recommendedUnitPrice && recommendedUnitPrice > 0
			? roundNumber(((actualUnitPrice - recommendedUnitPrice) / recommendedUnitPrice) * 100, 4)
			: null,
		market_snapshot: analysis.market_snapshot || {},
		analysis_summary: {
			detected_item_name: analysis.detected_item_name,
			normalized_item_key: analysis.normalized_item_key,
			quality_grade: analysis.quality_grade,
			confidence: analysis.confidence,
			composition_estimate: analysis.composition_estimate || analysis.analysis_json?.composition_estimate || []
		},
		created_by: incomingItem.created_by || userId || null
	};

	const { error } = await supabase
		.from('incoming_price_feedback')
		.upsert(payload, { onConflict: 'incoming_item_id' })
		.select('id')
		.single();

	if (error) {
		console.warn('[INCOMING AI] 가격 피드백 저장 실패:', error.message);
	}
}

async function deleteIncomingPriceFeedback(supabase, incomingItemId) {
	const { error } = await supabase
		.from('incoming_price_feedback')
		.delete()
		.eq('incoming_item_id', incomingItemId);

	if (error) {
		console.warn('[INCOMING AI] 가격 피드백 삭제 실패:', error.message);
	}
}

async function loadAiAnalysisForFeedback(supabase, analysisId, incomingItemId) {
	let query = supabase
		.from('incoming_ai_analyses')
		.select(`
			id,
			incoming_item_id,
			detected_item_name,
			normalized_item_key,
			tags,
			condition,
			quality_grade,
			composition_estimate,
			contaminants,
			confidence,
			analysis_json,
			price_recommendations,
			market_snapshot,
			best_recommended_unit_price,
			created_at
		`);

	if (analysisId) {
		query = query.eq('id', analysisId);
	} else {
		query = query.eq('incoming_item_id', incomingItemId).order('created_at', { ascending: false });
	}

	const { data, error } = await query.limit(1).maybeSingle();
	if (error) {
		console.warn('[INCOMING AI] 피드백용 분석 기록 조회 실패:', error.message);
		return null;
	}

	return data || null;
}

function selectBestFeedbackRecommendation(recommendations, storedUnitPrice) {
	for (const source of PRICE_FEEDBACK_SOURCE_PRIORITY) {
		const recommendation = recommendations.find((item) => item?.source === source);
		if (recommendation) return recommendation;
	}

	const storedPrice = parseFiniteNumber(storedUnitPrice);
	if (storedPrice !== null) {
		return { source: 'stored_best', unit_price: storedPrice };
	}

	return recommendations[0] || null;
}

function parseFiniteNumber(value) {
	const number = Number(value);
	return Number.isFinite(number) ? number : null;
}

function roundNumber(value, digits) {
	if (!Number.isFinite(value)) return null;
	const factor = 10 ** digits;
	return Math.round(value * factor) / factor;
}

function normalizeFeedbackText(value) {
	return normalizeAiText(value) || null;
}
