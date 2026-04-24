import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { getMetalPrices } from '$lib/services/metalPriceService.js';

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
	'image/jpeg',
	'image/jpg',
	'image/png',
	'image/webp',
	'image/gif'
]);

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
		const imageBuffer = Buffer.from(await imageFile.arrayBuffer());
		const analysis = await analyzeImage({
			imageBuffer,
			mimeType,
			prices,
			metalPrices,
			transactionType
		});

		const historyRows = await loadHistoricalRows(supabase, analysis, transactionType);
		const embedding = await createEmbedding(buildEmbeddingText(analysis));
		const similarRecords = embedding ? await loadSimilarRecords(supabase, embedding, transactionType) : [];
		const priceRecommendations = buildPriceRecommendations({
			analysis,
			prices,
			metalPrices,
			historyRows,
			similarRecords
		});

		const storagePath = await uploadImage(supabase, imageFile, user.id, mimeType);
		const savedAnalysis = await saveAnalysis({
			supabase,
			userId: user.id,
			storagePath,
			analysis,
			embedding,
			priceRecommendations
		});

		return json({
			success: true,
			data: {
				analysis,
				analysis_id: savedAnalysis?.id || null,
				storage_path: storagePath,
				matched_item_id: null,
				matched_item_name: null,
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
	let model = env.OPENAI_VISION_MODEL || 'gpt-5.4';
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
	try {
		const response = await fetch('https://api.openai.com/v1/embeddings', {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${env.OPENAI_API_KEY}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				model: env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small',
				input
			})
		});

		const body = await response.json().catch(() => null);
		if (!response.ok) {
			console.warn('[INCOMING MOBILE AI] 임베딩 생성 실패:', body?.error?.message || response.status);
			return null;
		}

		return body?.data?.[0]?.embedding || null;
	} catch (error) {
		console.warn('[INCOMING MOBILE AI] 임베딩 생성 예외:', error.message);
		return null;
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

async function saveAnalysis({ supabase, userId, storagePath, analysis, embedding, priceRecommendations }) {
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
		embedding,
		model_used: analysis._model_used || env.OPENAI_VISION_MODEL || 'gpt-5.4',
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

function buildPriceRecommendations({ analysis, prices, metalPrices, historyRows, similarRecords }) {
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
		.map((row) => Number(row.incoming_item?.unit_price))
		.filter((price) => Number.isFinite(price) && price >= 0);
	if (similarPrices.length > 0) {
		recommendations.push({
			source: 'photo_similarity',
			label: '유사 사진',
			unit_price: Math.round(average(similarPrices)),
			reason: `AI 유사도 기반 거래 ${similarPrices.length}건 평균`
		});
	}

	return dedupeRecommendations(recommendations).filter((item) => item.unit_price >= 0).slice(0, 4);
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

function buildEmbeddingText(analysis) {
	return [
		analysis.detected_item_name,
		analysis.normalized_item_key,
		analysis.description,
		analysis.condition,
		analysis.quality_grade,
		...(analysis.tags || []),
		...(analysis.contaminants || []),
		...(analysis.composition_estimate || []).map((component) => `${component.metal} ${component.estimated_ratio} ${component.evidence}`)
	].filter(Boolean).join('\n');
}

function buildNameCandidates(analysis) {
	return [
		analysis.detected_item_name,
		analysis.normalized_item_key,
		...(analysis.tags || []),
		...(analysis.composition_estimate || []).map((component) => component.metal)
	]
		.filter(Boolean)
		.map(normalizeText)
		.filter((value) => value.length >= 2);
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
	return String(value || '')
		.toLowerCase()
		.replace(/[\s()[\]{}_\-.,/\\]/g, '');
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

function average(values) {
	return values.reduce((sum, value) => sum + value, 0) / values.length;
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
