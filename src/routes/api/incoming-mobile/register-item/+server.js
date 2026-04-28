import { json } from '@sveltejs/kit';
import { buildItemAiMetadataPayload, normalizeAiText } from '$lib/server/aiItemMetadata.js';
import { sanitizeItemName, validateItemName } from '$lib/validation/itemName.js';

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

export async function POST({ request, locals }) {
	const { supabase, user, profile } = locals;

	if (!user || profile?.role !== 'admin') {
		return json({ success: false, error: '관리자 권한이 필요합니다.' }, { status: 403 });
	}

	let formData;
	try {
		formData = await request.formData();
	} catch {
		return json({ success: false, error: '요청을 해석할 수 없습니다.' }, { status: 400 });
	}

	const imageFile = formData.get('image');
	const itemNameRaw = formData.get('item_name')?.toString().trim() || '';
	const descriptionRaw = formData.get('description')?.toString().trim() || '';
	const compositionJson = formData.get('composition_estimate')?.toString() || '[]';
	const aiAnalysisId = formData.get('ai_analysis_id')?.toString().trim() || '';
	const aiAnalysisJson = formData.get('ai_analysis')?.toString() || '{}';

	if (!(imageFile instanceof File) || imageFile.size === 0) {
		return json({ success: false, error: '상품 이미지가 필요합니다.' }, { status: 400 });
	}
	if (imageFile.size > MAX_IMAGE_SIZE) {
		return json({ success: false, error: '이미지는 8MB 이하만 업로드 가능합니다.' }, { status: 400 });
	}
	if (!ALLOWED_IMAGE_TYPES.has(imageFile.type || '')) {
		return json({ success: false, error: 'JPG/PNG/WebP 이미지만 업로드할 수 있습니다.' }, { status: 400 });
	}

	if (!itemNameRaw) {
		return json({ success: false, error: '상품명을 입력해주세요.' }, { status: 400 });
	}
	const sanitizedItemName = sanitizeItemName(itemNameRaw);
	if (!sanitizedItemName) {
		return json({ success: false, error: '상품명에 사용할 수 있는 글자가 없습니다. 상품명을 수정해주세요.' }, { status: 400 });
	}
	const itemNameValidation = validateItemName(sanitizedItemName);
	if (!itemNameValidation.success) {
		return json({ success: false, error: itemNameValidation.error }, { status: 400 });
	}
	const itemName = itemNameValidation.value;
	const itemNameSanitized = itemName !== itemNameRaw;

	let compositionEstimate = [];
	try {
		const parsed = JSON.parse(compositionJson);
		if (Array.isArray(parsed)) compositionEstimate = parsed;
	} catch {
		compositionEstimate = [];
	}

	const { data: pricesData, error: pricesError } = await supabase
		.from('prices')
		.select('metal_name')
		.eq('is_active', true);

	if (pricesError) {
		console.error('[register-item] prices 조회 실패:', pricesError);
		return json({ success: false, error: '금속 단가 조회에 실패했습니다.' }, { status: 500 });
	}

	const knownMetals = (pricesData || []).map((row) => row.metal_name).filter(Boolean);
	const composition = mapComposition(compositionEstimate, knownMetals);
	const aiMetadataSource = await loadAiAnalysisMetadata(supabase, aiAnalysisId, aiAnalysisJson, {
		itemName,
		compositionEstimate
	});
	const itemAiMetadata = buildItemAiMetadataPayload({
		analysis: aiMetadataSource.analysis,
		itemName,
		embedding: aiMetadataSource.embedding,
		embeddingModel: aiMetadataSource.embeddingModel
	});

	const extension = getExtension(imageFile.type, imageFile.name);
	const fileName = `${Date.now()}-${crypto.randomUUID()}.${extension}`;
	const filePath = `items/${fileName}`;

	const { error: uploadError } = await supabase.storage
		.from('product-images')
		.upload(filePath, imageFile, {
			contentType: imageFile.type || 'image/jpeg',
			upsert: false
		});

	if (uploadError) {
		console.error('[register-item] 이미지 업로드 실패:', uploadError);
		return json({ success: false, error: '이미지 업로드에 실패했습니다.' }, { status: 500 });
	}

	const { data: urlData } = supabase.storage.from('product-images').getPublicUrl(filePath);
	const imageUrl = urlData?.publicUrl || null;

	const { data: newItem, error: insertError } = await supabase
		.from('items')
		.insert({
			item_name: itemName,
			description: descriptionRaw || null,
			image_url: imageUrl,
			composition,
			...itemAiMetadata,
			created_by: user.id,
			updated_by: user.id
		})
		.select('id, item_name, image_url, composition, estimated_value_per_kg, ai_tags, ai_normalized_key, ai_quality_grade')
		.single();

	if (insertError || !newItem) {
		console.error('[register-item] items INSERT 실패:', insertError);
		await supabase.storage.from('product-images').remove([filePath]).catch(() => null);

		const message =
			insertError?.code === '23505'
				? '같은 이름의 활성 상품이 이미 있습니다.'
				: insertError?.message || '상품 등록에 실패했습니다.';
		return json({ success: false, error: message }, { status: 400 });
	}

	return json({
		success: true,
		item: newItem,
		item_name_sanitized: itemNameSanitized,
		original_item_name: itemNameSanitized ? itemNameRaw : undefined,
		sanitized_item_name: itemNameSanitized ? itemName : undefined
	});
}

async function loadAiAnalysisMetadata(supabase, analysisId, fallbackJson, fallback = {}) {
	const fallbackAnalysis = parseFallbackAnalysis(fallbackJson, fallback);

	if (!isUuid(analysisId)) {
		return { analysis: fallbackAnalysis, embedding: null };
	}

	const { data, error } = await supabase
		.from('incoming_ai_analyses')
		.select(`
			id,
			detected_item_name,
			normalized_item_key,
			tags,
			condition,
			quality_grade,
			composition_estimate,
			contaminants,
			confidence,
			analysis_json,
			embedding,
			embedding_model
		`)
		.eq('id', analysisId)
		.maybeSingle();

	if (error || !data) {
		if (error) console.warn('[register-item] AI 분석 메타데이터 조회 실패:', error.message);
		return { analysis: fallbackAnalysis, embedding: null };
	}

	const analysisJson = data.analysis_json && typeof data.analysis_json === 'object'
		? data.analysis_json
		: {};

	return {
		analysis: {
			...fallbackAnalysis,
			...analysisJson,
			detected_item_name: data.detected_item_name || analysisJson.detected_item_name || fallbackAnalysis.detected_item_name,
			normalized_item_key: data.normalized_item_key || analysisJson.normalized_item_key || fallbackAnalysis.normalized_item_key,
			tags: Array.isArray(data.tags) ? data.tags : analysisJson.tags || fallbackAnalysis.tags,
			condition: data.condition || analysisJson.condition || fallbackAnalysis.condition,
			quality_grade: data.quality_grade || analysisJson.quality_grade || fallbackAnalysis.quality_grade,
			composition_estimate: Array.isArray(data.composition_estimate)
				? data.composition_estimate
				: analysisJson.composition_estimate || fallbackAnalysis.composition_estimate,
			contaminants: Array.isArray(data.contaminants)
				? data.contaminants
				: analysisJson.contaminants || fallbackAnalysis.contaminants,
			confidence: data.confidence ?? analysisJson.confidence ?? fallbackAnalysis.confidence
		},
		embedding: data.embedding || null,
		embeddingModel: data.embedding_model || null
	};
}

function parseFallbackAnalysis(fallbackJson, fallback = {}) {
	let parsed = {};
	try {
		const value = JSON.parse(fallbackJson || '{}');
		if (value && typeof value === 'object' && !Array.isArray(value)) {
			parsed = value;
		}
	} catch {
		parsed = {};
	}

	return {
		detected_item_name: parsed.detected_item_name || fallback.itemName || '',
		normalized_item_key: parsed.normalized_item_key || normalizeAiText(parsed.detected_item_name || fallback.itemName),
		description: parsed.description || '',
		condition: parsed.condition || '',
		quality_grade: parsed.quality_grade || 'unknown',
		tags: Array.isArray(parsed.tags) ? parsed.tags : [],
		composition_estimate: Array.isArray(parsed.composition_estimate)
			? parsed.composition_estimate
			: fallback.compositionEstimate || [],
		contaminants: Array.isArray(parsed.contaminants) ? parsed.contaminants : [],
		confidence: parsed.confidence ?? null,
		price_notes: Array.isArray(parsed.price_notes) ? parsed.price_notes : []
	};
}

function mapComposition(estimate, knownMetals) {
	const aliasGroups = [
		['철', '고철', '스틸', 'steel', 'iron', 'fe', '생철', '중량철', '선반설'],
		['구리', '동', 'copper', 'cu', '전기동', '상동', '파동'],
		['알루미늄', '알미늄', '샤시', 'aluminum', 'aluminium', 'al', '양은'],
		['스테인리스', '스텐', '스텐레스', 'stainless', 'sus', '304', '316'],
		['황동', '신주', 'brass'],
		['납', 'lead', 'pb'],
		['아연', 'zinc', 'zn'],
		['니켈', 'nickel', 'ni']
	];

	const normalizedKnown = knownMetals.map((name) => ({ name, key: normalizeText(name) }));

	const result = {};
	for (const component of estimate) {
		const rawRatio = Number(component?.estimated_ratio);
		if (!Number.isFinite(rawRatio) || rawRatio <= 0) continue;

		const ratio = clampRatio(rawRatio);
		if (ratio <= 0) continue;

		const matchedName = matchMetalName(component?.metal, normalizedKnown, aliasGroups);
		if (!matchedName) continue;

		result[matchedName] = (result[matchedName] || 0) + ratio;
	}

	// 합이 1을 초과하면 정규화
	const sum = Object.values(result).reduce((a, b) => a + b, 0);
	if (sum > 1) {
		for (const key of Object.keys(result)) {
			result[key] = Number((result[key] / sum).toFixed(4));
		}
	} else {
		for (const key of Object.keys(result)) {
			result[key] = Number(result[key].toFixed(4));
		}
	}

	return result;
}

function matchMetalName(metal, normalizedKnown, aliasGroups) {
	const normalized = normalizeText(metal);
	if (!normalized) return null;

	// 1) 직접 매칭
	const direct = normalizedKnown.find((entry) => entry.key === normalized);
	if (direct) return direct.name;

	// 2) 별칭 그룹 → 등록된 금속 중 같은 그룹에 속한 것
	const group = aliasGroups.find((aliases) =>
		aliases.some((alias) => normalized.includes(normalizeText(alias)))
	);
	if (group) {
		const aliasKeys = group.map(normalizeText);
		const viaAlias = normalizedKnown.find((entry) =>
			aliasKeys.some((alias) => entry.key.includes(alias) || alias.includes(entry.key))
		);
		if (viaAlias) return viaAlias.name;
	}

	// 3) 부분 매칭
	const partial = normalizedKnown.find(
		(entry) => entry.key.includes(normalized) || normalized.includes(entry.key)
	);
	return partial?.name || null;
}

function normalizeText(value) {
	return normalizeAiText(value);
}

function isUuid(value) {
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || '');
}

function clampRatio(value) {
	if (!Number.isFinite(value)) return 0;
	if (value < 0) return 0;
	if (value > 1) return value / 100 <= 1 ? value / 100 : 1;
	return value;
}

function getExtension(mimeType, fileName) {
	const fromName = fileName?.split('.').pop()?.toLowerCase();
	if (fromName && /^[a-z0-9]{2,5}$/.test(fromName)) {
		return fromName === 'jpeg' ? 'jpg' : fromName;
	}
	if (mimeType === 'image/png') return 'png';
	if (mimeType === 'image/webp') return 'webp';
	return 'jpg';
}
