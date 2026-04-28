import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import {
	buildAnalysisEmbeddingText,
	buildItemAiMetadataPayload,
	buildNameCandidates as buildAiNameCandidates,
	normalizeAiText
} from '$lib/server/aiItemMetadata.js';
import { getMetalPrices } from '$lib/services/metalPriceService.js';

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
	'image/jpeg',
	'image/jpg',
	'image/png',
	'image/webp',
	'image/gif'
]);
const ANALYSIS_SCHEMA_VERSION = 1;
const PROMPT_VERSION = 'incoming-photo-v2-market-feedback';
const DEFAULT_VISION_MODEL = 'gpt-5.5';
const DEFAULT_EMBEDDING_MODEL = 'text-embedding-3-small';
const PRICE_SOURCE_PRIORITY = [
	'matched_item_history',
	'market_adjusted_feedback',
	'photo_similarity',
	'history_median',
	'composition_market'
];

const ANALYSIS_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: [
		'detected_item_name',
		'normalized_item_key',
		'description',
		'condition',
		'quality_grade',
		'tags',
		'composition_estimate',
		'contaminants',
		'confidence',
		'price_notes'
	],
	properties: {
		detected_item_name: { type: 'string' },
		normalized_item_key: { type: 'string' },
		description: { type: 'string' },
		condition: { type: 'string' },
		quality_grade: { type: 'string', enum: ['high', 'medium', 'low', 'unknown'] },
		tags: { type: 'array', items: { type: 'string' } },
		composition_estimate: {
			type: 'array',
			items: {
				type: 'object',
				additionalProperties: false,
				required: ['metal', 'estimated_ratio', 'evidence'],
				properties: {
					metal: { type: 'string' },
					estimated_ratio: { type: 'number' },
					evidence: { type: 'string' }
				}
			}
		},
		contaminants: { type: 'array', items: { type: 'string' } },
		confidence: { type: 'number' },
		price_notes: { type: 'array', items: { type: 'string' } }
	}
};

export async function POST({ request, locals }) {
	const { supabase, user, profile } = locals;

	if (!user || profile?.role !== 'admin') {
		return json({ success: false, error: '관리자 권한이 필요합니다.' }, { status: 403 });
	}

	if (!env.OPENAI_API_KEY) {
		return json({ success: false, error: 'OPENAI_API_KEY가 설정되지 않았습니다.' }, { status: 500 });
	}

	try {
		const formData = await request.formData();
		const imageFile = formData.get('image');
		const transactionType = formData.get('transaction_type')?.toString() === 'outgoing' ? 'outgoing' : 'incoming';

		if (!(imageFile instanceof File) || imageFile.size === 0) {
			return json({ success: false, error: '분석할 사진을 선택해주세요.' }, { status: 400 });
		}

		const mimeType = imageFile.type || 'image/jpeg';
		if (!ALLOWED_IMAGE_TYPES.has(mimeType)) {
			return json({ success: false, error: 'JPG, PNG, WEBP, GIF 이미지만 분석할 수 있습니다.' }, { status: 400 });
		}

		if (imageFile.size > MAX_IMAGE_SIZE) {
			return json({ success: false, error: '사진은 8MB 이하로 업로드해주세요.' }, { status: 400 });
		}

		const [pricesResult, metalPrices] = await Promise.all([
			supabase
				.from('prices')
				.select('metal_name, price_per_kg, previous_price, change_percentage, updated_at')
				.eq('is_active', true)
				.order('metal_name', { ascending: true }),
			getMetalPrices(supabase)
		]);

		const prices = pricesResult.data || [];
		const marketSnapshot = buildMarketSnapshot({ prices, metalPrices });
		const imageBuffer = Buffer.from(await imageFile.arrayBuffer());
		const analysis = await analyzeImage({
			imageBuffer,
			mimeType,
			prices,
			metalPrices,
			transactionType
		});

		const historyRows = await loadHistoricalRows(supabase, analysis, transactionType);
		const feedbackRows = await loadFeedbackRows(supabase, analysis, transactionType);
		const embeddingResult = await createEmbedding(buildAnalysisEmbeddingText(analysis));
		const embedding = embeddingResult?.embedding || null;
		const matchedItems = await loadSimilarItems(supabase, analysis, embedding);
		const matchedItemHistoryRows = await loadMatchedItemHistoryRows(supabase, matchedItems, transactionType);
		const similarRecords = embedding ? await loadSimilarRecords(supabase, embedding, transactionType) : [];
		const priceRecommendations = buildPriceRecommendations({
			analysis,
			transactionType,
			prices,
			metalPrices,
			matchedItemHistoryRows,
			historyRows,
			feedbackRows,
			similarRecords
		});
		const bestRecommendation = selectBestRecommendation(priceRecommendations);

		const storagePath = await uploadImage(supabase, imageFile, user.id, mimeType);
		const savedAnalysis = await saveAnalysis({
			supabase,
			userId: user.id,
			storagePath,
			analysis,
			embedding,
			embeddingModel: embeddingResult?.model || null,
			priceRecommendations,
			marketSnapshot,
			bestRecommendation,
			recommendationContext: buildRecommendationContext({
				matchedItems,
				matchedItemHistoryRows,
				historyRows,
				feedbackRows,
				similarRecords,
				bestRecommendation
			})
		});

		return json({
			success: true,
			data: {
				analysis,
				analysis_id: savedAnalysis?.id || null,
				storage_path: storagePath,
				matched_item_id: null,
				matched_item_name: null,
				matched_items: matchedItems.slice(0, 5),
				price_recommendations: priceRecommendations,
				similar_records: similarRecords.slice(0, 5)
			}
		});
	} catch (error) {
		console.error('[INCOMING MOBILE AI] 사진 분석 실패:', error);
		return json({
			success: false,
			error: error.message || '사진 분석 중 오류가 발생했습니다.'
		}, { status: 500 });
	}
}

async function analyzeImage({ imageBuffer, mimeType, prices, metalPrices, transactionType }) {
	let model = env.OPENAI_VISION_MODEL || DEFAULT_VISION_MODEL;
	const fallbackModel = env.OPENAI_VISION_FALLBACK_MODEL || 'gpt-4.1-mini';
	const dataUrl = `data:${mimeType};base64,${imageBuffer.toString('base64')}`;
	const priceSummary = prices.map((price) => ({
		metal_name: price.metal_name,
		price_per_kg: price.price_per_kg,
		change_percentage: price.change_percentage
	}));

	let { response, body } = await createVisionResponse({
		model,
		dataUrl,
		transactionType,
		priceSummary,
		metalPrices
	});

	if (!response.ok && shouldRetryWithFallback(body, model, fallbackModel)) {
		console.warn(`[INCOMING MOBILE AI] ${model} 접근 실패, ${fallbackModel}로 재시도합니다.`);
		model = fallbackModel;
		({ response, body } = await createVisionResponse({
			model,
			dataUrl,
			transactionType,
			priceSummary,
			metalPrices
		}));
	}

	if (!response.ok) {
		const message = body?.error?.message || `OpenAI API 오류 (${response.status})`;
		throw new Error(message);
	}

	const text = extractResponseText(body);
	if (!text) {
		throw new Error('AI 분석 응답이 비어 있습니다.');
	}

	try {
		return { ...JSON.parse(text), _model_used: model };
	} catch (error) {
		console.error('[INCOMING MOBILE AI] JSON 파싱 실패:', text);
		throw new Error('AI 분석 결과를 파싱할 수 없습니다.');
	}
}

async function createVisionResponse({ model, dataUrl, transactionType, priceSummary, metalPrices }) {
	const response = await fetch('https://api.openai.com/v1/responses', {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${env.OPENAI_API_KEY}`,
			'Content-Type': 'application/json'
		},
		body: JSON.stringify({
			model,
			input: [
				{
					role: 'system',
					content: 'You are a scrap metal receiving inspector. Return only structured Korean business data. Do not claim exact chemical composition from a photo; provide visual estimates with confidence.'
				},
				{
					role: 'user',
					content: [
						{
							type: 'input_text',
							text: `거래 유형: ${transactionType === 'outgoing' ? '출고' : '입고'}

기존 등록 상품 목록과 무관하게 사진 속 고철의 현장 상품명을 직접 판독하세요.
상품명은 사진에서 보이는 재질/형태/품질을 반영한 한국어 거래명으로 작성하세요. 예: 생철, 중량철, 선반설, 모터, 폐전선, 잡선, 알루미늄 샤시, 스텐 304 추정, 황동 스크랩.
사진만으로 알 수 없는 내용은 낮은 confidence로 표시하고, 성분은 육안 기반 추정치로만 작성하세요.
composition_estimate의 estimated_ratio는 0~1 범위 비율로 작성하고, 가능하면 아래 현재 금속 단가의 metal_name과 같은 금속명을 사용하세요.

현재 금속 단가:
${JSON.stringify(priceSummary, null, 2)}

통합 시세 참고:
${JSON.stringify({
	international: metalPrices?.international || [],
	local: metalPrices?.local || [],
	exchangeRate: metalPrices?.exchangeRate || null
}, null, 2)}`
						},
						{
							type: 'input_image',
							image_url: dataUrl,
							detail: 'low'
						}
					]
				}
			],
			text: {
				format: {
					type: 'json_schema',
					name: 'scrap_photo_analysis',
					strict: true,
					schema: ANALYSIS_SCHEMA
				}
			}
		})
	});

	const body = await response.json().catch(() => null);

	return { response, body };
}

function shouldRetryWithFallback(body, model, fallbackModel) {
	if (!fallbackModel || model === fallbackModel) return false;

	const message = body?.error?.message || '';
	const code = body?.error?.code || '';
	return code === 'model_not_found'
		|| /does not exist|do not have access|model.*not.*found/i.test(message);
}

async function createEmbedding(input) {
	const model = env.OPENAI_EMBEDDING_MODEL || DEFAULT_EMBEDDING_MODEL;

	try {
		const response = await fetch('https://api.openai.com/v1/embeddings', {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${env.OPENAI_API_KEY}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				model,
				input
			})
		});

		const body = await response.json().catch(() => null);
		if (!response.ok) {
			console.warn('[INCOMING MOBILE AI] 임베딩 생성 실패:', body?.error?.message || response.status);
			return { embedding: null, model };
		}

		return { embedding: body?.data?.[0]?.embedding || null, model };
	} catch (error) {
		console.warn('[INCOMING MOBILE AI] 임베딩 생성 예외:', error.message);
		return { embedding: null, model };
	}
}

async function uploadImage(supabase, imageFile, userId, mimeType) {
	const extension = getImageExtension(imageFile.name, mimeType);
	const filePath = `${userId}/${new Date().toISOString().slice(0, 10)}/${Date.now()}-${crypto.randomUUID()}.${extension}`;
	const { error } = await supabase.storage
		.from('incoming-photos')
		.upload(filePath, imageFile, {
			contentType: mimeType,
			upsert: false
		});

	if (error) {
		throw new Error(`사진 업로드에 실패했습니다: ${error.message}`);
	}

	return filePath;
}

async function saveAnalysis({
	supabase,
	userId,
	storagePath,
	analysis,
	embedding,
	embeddingModel,
	priceRecommendations,
	marketSnapshot,
	bestRecommendation,
	recommendationContext
}) {
	const insertPayload = {
		storage_path: storagePath,
		detected_item_name: analysis.detected_item_name || null,
		normalized_item_key: analysis.normalized_item_key || null,
		tags: analysis.tags || [],
		condition: analysis.condition || null,
		quality_grade: analysis.quality_grade || 'unknown',
		composition_estimate: analysis.composition_estimate || [],
		contaminants: analysis.contaminants || [],
		confidence: analysis.confidence ?? null,
		analysis_json: analysis,
		price_recommendations: priceRecommendations || [],
		market_snapshot: marketSnapshot || {},
		recommendation_context: recommendationContext || {},
		best_recommended_unit_price: bestRecommendation?.unit_price ?? null,
		embedding,
		embedding_model: embeddingModel,
		model_used: analysis._model_used || env.OPENAI_VISION_MODEL || DEFAULT_VISION_MODEL,
		prompt_version: PROMPT_VERSION,
		analysis_schema_version: ANALYSIS_SCHEMA_VERSION,
		created_by: userId
	};

	const { data, error } = await supabase
		.from('incoming_ai_analyses')
		.insert(insertPayload)
		.select('id')
		.single();

	if (error) {
		console.warn('[INCOMING MOBILE AI] 분석 저장 실패:', error.message);
		return null;
	}

	return data;
}

async function loadHistoricalRows(supabase, analysis, transactionType) {
	const { data, error } = await supabase
		.from('incoming_items')
		.select('id, incoming_date, item_name, item_id, weight_kg, deduction_kg, unit_price, total_price, transaction_type, vehicle_number')
		.eq('status', 'completed')
		.eq('transaction_type', transactionType)
		.not('unit_price', 'is', null)
		.order('incoming_date', { ascending: false })
		.limit(120);

	if (error) {
		console.warn('[INCOMING MOBILE AI] 과거 거래 조회 실패:', error.message);
		return [];
	}

	const candidates = buildNameCandidates(analysis);
	if (candidates.length === 0) return [];

	return (data || [])
		.map((row) => ({
			row,
			score: scoreHistoryName(row.item_name, candidates)
		}))
		.filter((item) => item.score > 0)
		.sort((a, b) => b.score - a.score)
		.map((item) => item.row)
		.slice(0, 30);
}

async function loadFeedbackRows(supabase, analysis, transactionType) {
	const { data, error } = await supabase
		.from('incoming_price_feedback')
		.select(`
			id,
			incoming_item_id,
			ai_analysis_id,
			incoming_date,
			item_name,
			normalized_item_key,
			quality_grade,
			tags,
			condition,
			actual_unit_price,
			recommended_unit_price,
			market_unit_price,
			final_to_market_ratio,
			prediction_error_pct,
			transaction_type
		`)
		.eq('transaction_type', transactionType)
		.order('incoming_date', { ascending: false })
		.limit(240);

	if (error) {
		console.warn('[INCOMING MOBILE AI] 가격 피드백 조회 실패:', error.message);
		return [];
	}

	const candidates = buildNameCandidates(analysis);
	if (candidates.length === 0) return [];

	return (data || [])
		.map((row) => ({
			...row,
			relevance_score: scoreFeedbackRow(row, analysis, candidates)
		}))
		.filter((row) => row.relevance_score > 0)
		.sort((a, b) => b.relevance_score - a.relevance_score)
		.slice(0, 40);
}

async function loadSimilarRecords(supabase, embedding, transactionType) {
	const { data, error } = await supabase.rpc('match_incoming_ai_analyses', {
		query_embedding: embedding,
		match_count: 5,
		match_threshold: 0.72,
		filter_transaction_type: transactionType
	});

	if (error) {
		console.warn('[INCOMING MOBILE AI] 유사 거래 조회 실패:', error.message);
		return [];
	}

	return data || [];
}

async function loadSimilarItems(supabase, analysis, embedding) {
	const metadata = buildItemAiMetadataPayload({ analysis, embedding });
	const { data, error } = await supabase.rpc('match_items_by_ai_metadata', {
		query_embedding: embedding,
		query_normalized_key: metadata.ai_normalized_key,
		query_tags: metadata.ai_tags,
		query_materials: metadata.ai_materials,
		query_quality_grade: metadata.ai_quality_grade,
		match_count: 5,
		min_score: 0.15
	});

	if (error) {
		console.warn('[INCOMING MOBILE AI] 유사 상품 조회 실패:', error.message);
		return [];
	}

	return data || [];
}

async function loadMatchedItemHistoryRows(supabase, matchedItems, transactionType) {
	const itemIds = (matchedItems || []).map((item) => item.id).filter(Boolean);
	if (itemIds.length === 0) return [];

	const itemById = new Map(matchedItems.map((item) => [item.id, item]));
	const { data, error } = await supabase
		.from('incoming_items')
		.select('id, incoming_date, item_name, item_id, weight_kg, deduction_kg, unit_price, total_price, transaction_type, vehicle_number, vendor_name')
		.eq('status', 'completed')
		.eq('transaction_type', transactionType)
		.in('item_id', itemIds)
		.not('unit_price', 'is', null)
		.order('incoming_date', { ascending: false })
		.limit(120);

	if (error) {
		console.warn('[INCOMING MOBILE AI] 유사 상품 거래 조회 실패:', error.message);
		return [];
	}

	return (data || []).map((row) => {
		const matchedItem = itemById.get(row.item_id);
		return {
			...row,
			matched_item_score: Number(matchedItem?.score) || 0,
			matched_item_name: matchedItem?.item_name || null
		};
	});
}

function buildPriceRecommendations({
	analysis,
	transactionType,
	prices,
	metalPrices,
	matchedItemHistoryRows,
	historyRows,
	feedbackRows,
	similarRecords
}) {
	const recommendations = [];

	const compositionPrice = calculateCompositionPrice(analysis.composition_estimate || [], prices, metalPrices);
	if (compositionPrice > 0) {
		recommendations.push({
			source: 'composition_market',
			label: '성분 시세',
			unit_price: compositionPrice,
			reason: 'AI 추정 성분과 현재 금속 시세 반영'
		});
	}

	const matchedItemPrices = (matchedItemHistoryRows || [])
		.map((row) => ({
			value: Number(row.unit_price),
			weight: Math.max(Number(row.matched_item_score) || 0.1, 0.1)
		}))
		.filter((item) => Number.isFinite(item.value) && item.value >= 0);
	if (matchedItemPrices.length > 0) {
		const matchedItemCount = new Set(
			(matchedItemHistoryRows || []).map((row) => row.item_id).filter(Boolean)
		).size;
		const typeLabel = transactionType === 'outgoing' ? '출고' : '입고';
		recommendations.push({
			source: 'matched_item_history',
			label: `유사 상품 ${typeLabel}`,
			unit_price: Math.round(weightedMedian(matchedItemPrices)),
			reason: `AI 메타 유사 상품 ${matchedItemCount}개 ${typeLabel} 거래 ${matchedItemPrices.length}건 가중 중앙값`
		});
	}

	const marketAdjustedPrices = (feedbackRows || [])
		.map((row) => ({
			value: compositionPrice > 0 && Number(row.final_to_market_ratio) > 0
				? Number(row.final_to_market_ratio) * compositionPrice
				: null,
			weight: Math.max(Number(row.relevance_score) || 1, 1)
		}))
		.filter((item) => Number.isFinite(item.value) && item.value >= 0);

	if (marketAdjustedPrices.length > 0) {
		recommendations.push({
			source: 'market_adjusted_feedback',
			label: '시세 보정 피드백',
			unit_price: Math.round(weightedMedian(marketAdjustedPrices)),
			reason: `확정 거래 ${marketAdjustedPrices.length}건의 당시 시세 대비 거래 비율을 현재 시세에 보정`
		});
	}

	const historicalPrices = historyRows
		.map((row) => Number(row.unit_price))
		.filter((price) => Number.isFinite(price) && price >= 0);
	if (historicalPrices.length > 0) {
		recommendations.push({
			source: 'history_median',
			label: '기존 거래',
			unit_price: Math.round(median(historicalPrices)),
			reason: `최근 동일/유사 상품 ${historicalPrices.length}건 중앙값`
		});
	}

	const similarPrices = similarRecords
		.map((row) => ({
			value: Number(row.incoming_item?.unit_price),
			weight: Math.max(Number(row.similarity) || 0.1, 0.1)
		}))
		.filter((item) => Number.isFinite(item.value) && item.value >= 0);
	if (similarPrices.length > 0) {
		recommendations.push({
			source: 'photo_similarity',
			label: '유사 사진',
			unit_price: Math.round(weightedMedian(similarPrices)),
			reason: `AI 유사도 기반 거래 ${similarPrices.length}건 가중 중앙값`
		});
	}

	return dedupeRecommendations(recommendations).filter((item) => item.unit_price >= 0).slice(0, 4);
}

function buildMarketSnapshot({ prices, metalPrices }) {
	return {
		generated_at: new Date().toISOString(),
		active_prices: (prices || []).map((price) => ({
			metal_name: price.metal_name,
			price_per_kg: price.price_per_kg,
			previous_price: price.previous_price,
			change_percentage: price.change_percentage,
			updated_at: price.updated_at
		})),
		international: metalPrices?.international || [],
		local: metalPrices?.local || [],
		exchangeRate: metalPrices?.exchangeRate || null
	};
}

function buildRecommendationContext({
	matchedItems,
	matchedItemHistoryRows,
	historyRows,
	feedbackRows,
	similarRecords,
	bestRecommendation
}) {
	return {
		matched_item_count: matchedItems?.length || 0,
		matched_item_history_count: matchedItemHistoryRows?.length || 0,
		history_count: historyRows?.length || 0,
		feedback_count: feedbackRows?.length || 0,
		similar_record_count: similarRecords?.length || 0,
		selected_source: bestRecommendation?.source || null,
		selected_unit_price: bestRecommendation?.unit_price ?? null
	};
}

function calculateCompositionPrice(compositionEstimate, prices, metalPrices) {
	const priceMap = new Map();
	for (const price of prices || []) {
		priceMap.set(normalizeText(price.metal_name), Number(price.price_per_kg) || 0);
	}
	for (const price of [...(metalPrices?.international || []), ...(metalPrices?.local || [])]) {
		const key = normalizeText(price.metal_name);
		if (!priceMap.has(key) || price.source !== 'local') {
			priceMap.set(key, Number(price.price_per_kg) || 0);
		}
	}

	let total = 0;
	for (const component of compositionEstimate) {
		const ratio = clampRatio(Number(component.estimated_ratio));
		const price = resolveMetalPrice(component.metal, priceMap);
		total += ratio * price;
	}

	return Math.round(total);
}

function buildNameCandidates(analysis) {
	return buildAiNameCandidates(analysis);
}

function scoreHistoryName(itemName, candidates) {
	const normalizedItemName = normalizeText(itemName);
	if (!normalizedItemName) return 0;

	return candidates.reduce((score, candidate) => {
		if (normalizedItemName === candidate) return Math.max(score, 100);
		if (normalizedItemName.includes(candidate) || candidate.includes(normalizedItemName)) {
			return Math.max(score, candidate.length >= 3 ? 70 : 40);
		}
		return score;
	}, 0);
}

function scoreFeedbackRow(row, analysis, candidates) {
	const nameScore = Math.max(
		scoreHistoryName(row.item_name, candidates),
		scoreHistoryName(row.normalized_item_key, candidates)
	);
	if (nameScore <= 0) return 0;

	const analysisTags = new Set((analysis.tags || []).map(normalizeText).filter(Boolean));
	const rowTags = (row.tags || []).map(normalizeText).filter(Boolean);
	const tagOverlap = rowTags.filter((tag) => analysisTags.has(tag)).length;
	const qualityBonus = row.quality_grade && row.quality_grade === analysis.quality_grade ? 15 : 0;

	return nameScore + qualityBonus + Math.min(tagOverlap * 8, 24);
}

function resolveMetalPrice(metalName, priceMap) {
	const normalized = normalizeText(metalName);
	if (!normalized) return 0;
	if (priceMap.has(normalized)) return priceMap.get(normalized) || 0;

	const aliases = getMetalAliases(normalized);
	for (const alias of aliases) {
		if (priceMap.has(alias)) return priceMap.get(alias) || 0;
	}

	for (const [key, price] of priceMap.entries()) {
		if (key.includes(normalized) || normalized.includes(key)) return price || 0;
		if (aliases.some((alias) => key.includes(alias) || alias.includes(key))) return price || 0;
	}

	return 0;
}

function getMetalAliases(normalized) {
	const groups = [
		['철', '고철', '스틸', 'steel', 'iron', 'fe', '생철', '중량철', '선반설'],
		['구리', '동', 'copper', 'cu', '전기동', '상동', '파동'],
		['알루미늄', '알미늄', '샤시', 'aluminum', 'aluminium', 'al', '양은'],
		['스테인리스', '스텐', '스텐레스', 'stainless', 'sus', '304', '316'],
		['황동', '신주', 'brass'],
		['납', 'lead', 'pb'],
		['아연', 'zinc', 'zn'],
		['니켈', 'nickel', 'ni']
	];

	for (const group of groups) {
		if (group.some((alias) => normalized.includes(normalizeText(alias)))) {
			return group.map(normalizeText);
		}
	}

	return [normalized];
}

function extractResponseText(body) {
	if (typeof body?.output_text === 'string') return body.output_text;

	return (body?.output || [])
		.flatMap((item) => item.content || [])
		.map((content) => content.text || content.output_text || '')
		.join('')
		.trim();
}

function normalizeText(value) {
	return normalizeAiText(value);
}

function getImageExtension(fileName, mimeType) {
	const fromName = fileName?.split('.').pop()?.toLowerCase();
	if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) {
		return fromName === 'jpeg' ? 'jpg' : fromName;
	}
	if (mimeType === 'image/png') return 'png';
	if (mimeType === 'image/webp') return 'webp';
	if (mimeType === 'image/gif') return 'gif';
	return 'jpg';
}

function clampRatio(value) {
	if (!Number.isFinite(value)) return 0;
	if (value < 0) return 0;
	if (value > 1) return value / 100 <= 1 ? value / 100 : 1;
	return value;
}

function median(values) {
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function weightedMedian(items) {
	const sorted = [...items]
		.filter((item) => Number.isFinite(item.value) && item.value >= 0)
		.sort((a, b) => a.value - b.value);
	if (sorted.length === 0) return 0;

	const totalWeight = sorted.reduce((sum, item) => sum + Math.max(Number(item.weight) || 0, 0), 0);
	if (totalWeight <= 0) return median(sorted.map((item) => item.value));

	let cumulative = 0;
	for (const item of sorted) {
		cumulative += Math.max(Number(item.weight) || 0, 0);
		if (cumulative >= totalWeight / 2) return item.value;
	}

	return sorted[sorted.length - 1].value;
}

function selectBestRecommendation(recommendations) {
	for (const source of PRICE_SOURCE_PRIORITY) {
		const recommendation = recommendations.find((item) => item.source === source);
		if (recommendation) return recommendation;
	}

	return recommendations[0] || null;
}

function dedupeRecommendations(recommendations) {
	const seen = new Set();
	return recommendations.filter((recommendation) => {
		const key = `${recommendation.source}:${recommendation.unit_price}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}
