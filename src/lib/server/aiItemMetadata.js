const SHAPE_KEYWORDS = [
	'판넬',
	'패널',
	'문짝',
	'도어',
	'프레임',
	'샤시',
	'파이프',
	'관',
	'봉',
	'판',
	'캔',
	'모터',
	'로터',
	'전선',
	'케이블',
	'선반설',
	'칩',
	'스크랩',
	'혼합',
	'부착',
	'해체품'
];

export function normalizeAiText(value) {
	return String(value || '')
		.normalize('NFKC')
		.toLowerCase()
		.replace(/[^0-9a-z가-힣]+/g, '');
}

export function normalizeAiTags(values) {
	return unique(
		(values || [])
			.flatMap((value) => String(value || '').split(/[\s,/#|]+/))
			.map(normalizeAiText)
			.filter((value) => value.length >= 2)
	);
}

export function normalizeCompositionEstimate(compositionEstimate) {
	return (Array.isArray(compositionEstimate) ? compositionEstimate : [])
		.map((component) => {
			const metal = String(component?.metal || '').trim();
			const estimatedRatio = Number(component?.estimated_ratio);
			const normalizedMetal = normalizeAiText(metal);

			if (!metal || !normalizedMetal || !Number.isFinite(estimatedRatio) || estimatedRatio <= 0) {
				return null;
			}

			return {
				metal,
				normalized_metal: normalizedMetal,
				estimated_ratio: clampRatio(estimatedRatio),
				evidence: String(component?.evidence || '').trim() || null
			};
		})
		.filter(Boolean);
}

export function extractShapeTags(analysis = {}) {
	const haystack = normalizeAiText([
		analysis.detected_item_name,
		analysis.normalized_item_key,
		analysis.description,
		analysis.condition,
		...(analysis.tags || [])
	].filter(Boolean).join(' '));

	return unique(
		SHAPE_KEYWORDS
			.filter((keyword) => haystack.includes(normalizeAiText(keyword)))
			.map(normalizeAiText)
	);
}

export function buildItemAiMetadataPayload({ analysis = {}, itemName = '', embedding = null, embeddingModel = null } = {}) {
	const materials = normalizeCompositionEstimate(analysis.composition_estimate);
	const shapeTags = extractShapeTags(analysis);
	const contaminants = normalizeAiTags(analysis.contaminants || []);
	const normalizedKey = normalizeAiText(
		analysis.normalized_item_key || analysis.detected_item_name || itemName
	);
	const tags = normalizeAiTags([
		...(analysis.tags || []),
		analysis.detected_item_name,
		analysis.normalized_item_key,
		...materials.map((material) => material.metal),
		...shapeTags
	]);

	return {
		ai_normalized_key: normalizedKey || null,
		ai_tags: tags,
		ai_materials: materials,
		ai_quality_grade: normalizeQualityGrade(analysis.quality_grade),
		ai_shape_tags: shapeTags,
		ai_condition: analysis.condition || null,
		ai_contaminants: contaminants,
		ai_metadata: {
			detected_item_name: analysis.detected_item_name || null,
			normalized_item_key: analysis.normalized_item_key || null,
			description: analysis.description || null,
			condition: analysis.condition || null,
			quality_grade: normalizeQualityGrade(analysis.quality_grade),
			tags: Array.isArray(analysis.tags) ? analysis.tags : [],
			composition_estimate: Array.isArray(analysis.composition_estimate)
				? analysis.composition_estimate
				: [],
			contaminants: Array.isArray(analysis.contaminants) ? analysis.contaminants : [],
			confidence: Number.isFinite(Number(analysis.confidence)) ? Number(analysis.confidence) : null,
			price_notes: Array.isArray(analysis.price_notes) ? analysis.price_notes : []
		},
		ai_embedding: embedding || null,
		ai_embedding_model: embeddingModel || null,
		ai_metadata_updated_at: new Date().toISOString()
	};
}

export function buildAnalysisEmbeddingText(analysis = {}) {
	return [
		analysis.detected_item_name,
		analysis.normalized_item_key,
		analysis.description,
		analysis.condition,
		analysis.quality_grade,
		...(analysis.tags || []),
		...(analysis.contaminants || []),
		...(analysis.composition_estimate || []).map((component) =>
			`${component?.metal || ''} ${component?.estimated_ratio || ''} ${component?.evidence || ''}`
		)
	].filter(Boolean).join('\n');
}

export function buildNameCandidates(analysis = {}) {
	return normalizeAiTags([
		analysis.detected_item_name,
		analysis.normalized_item_key,
		...(analysis.tags || []),
		...(analysis.composition_estimate || []).map((component) => component?.metal)
	]);
}

export function normalizeQualityGrade(value) {
	return ['high', 'medium', 'low', 'unknown'].includes(value) ? value : 'unknown';
}

function unique(values) {
	return [...new Set(values)];
}

function clampRatio(value) {
	if (!Number.isFinite(value)) return 0;
	if (value < 0) return 0;
	if (value > 1) return value / 100 <= 1 ? value / 100 : 1;
	return value;
}
