-- =============================================
-- Item AI Metadata
-- =============================================
-- 설명: 상품에 AI 대표 메타데이터와 벡터를 저장하고,
-- 사진 분석 결과와 가장 유사한 상품을 찾기 위한 RPC를 제공한다.
-- =============================================

ALTER TABLE public.incoming_ai_analyses
ADD COLUMN IF NOT EXISTS market_snapshot JSONB DEFAULT '{}'::JSONB,
ADD COLUMN IF NOT EXISTS recommendation_context JSONB DEFAULT '{}'::JSONB,
ADD COLUMN IF NOT EXISTS best_recommended_unit_price NUMERIC(12,2)
  CHECK (best_recommended_unit_price IS NULL OR best_recommended_unit_price >= 0),
ADD COLUMN IF NOT EXISTS embedding_model TEXT,
ADD COLUMN IF NOT EXISTS prompt_version TEXT DEFAULT 'incoming-photo-v1',
ADD COLUMN IF NOT EXISTS analysis_schema_version INTEGER DEFAULT 1
  CHECK (analysis_schema_version > 0);

ALTER TABLE public.items
ADD COLUMN IF NOT EXISTS ai_normalized_key TEXT,
ADD COLUMN IF NOT EXISTS ai_tags TEXT[] DEFAULT '{}'::TEXT[],
ADD COLUMN IF NOT EXISTS ai_materials JSONB DEFAULT '[]'::JSONB,
ADD COLUMN IF NOT EXISTS ai_quality_grade TEXT DEFAULT 'unknown'
  CHECK (ai_quality_grade IN ('high', 'medium', 'low', 'unknown')),
ADD COLUMN IF NOT EXISTS ai_shape_tags TEXT[] DEFAULT '{}'::TEXT[],
ADD COLUMN IF NOT EXISTS ai_condition TEXT,
ADD COLUMN IF NOT EXISTS ai_contaminants TEXT[] DEFAULT '{}'::TEXT[],
ADD COLUMN IF NOT EXISTS ai_metadata JSONB DEFAULT '{}'::JSONB,
ADD COLUMN IF NOT EXISTS ai_embedding extensions.vector(1536),
ADD COLUMN IF NOT EXISTS ai_embedding_model TEXT,
ADD COLUMN IF NOT EXISTS ai_metadata_updated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_items_ai_normalized_key
ON public.items(ai_normalized_key)
WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_items_ai_tags
ON public.items USING GIN(ai_tags);

CREATE INDEX IF NOT EXISTS idx_items_ai_shape_tags
ON public.items USING GIN(ai_shape_tags);

CREATE INDEX IF NOT EXISTS idx_items_ai_materials
ON public.items USING GIN(ai_materials);

CREATE INDEX IF NOT EXISTS idx_items_ai_embedding
ON public.items
USING HNSW (ai_embedding extensions.vector_cosine_ops)
WHERE ai_embedding IS NOT NULL AND is_active = true;

UPDATE public.items
SET
  ai_normalized_key = regexp_replace(lower(COALESCE(item_name, '')), '[^0-9a-z가-힣]+', '', 'g'),
  ai_tags = ARRAY_REMOVE(ARRAY[
    regexp_replace(lower(COALESCE(item_name, '')), '[^0-9a-z가-힣]+', '', 'g')
  ], ''),
  ai_metadata_updated_at = COALESCE(ai_metadata_updated_at, NOW())
WHERE ai_normalized_key IS NULL
  AND item_name IS NOT NULL;

WITH latest_item_analysis AS (
  SELECT DISTINCT ON (incoming.item_id)
    incoming.item_id,
    analysis.detected_item_name,
    analysis.normalized_item_key,
    analysis.tags,
    analysis.condition,
    analysis.quality_grade,
    analysis.composition_estimate,
    analysis.contaminants,
    analysis.confidence,
    analysis.analysis_json,
    analysis.embedding,
    analysis.embedding_model,
    analysis.created_at
  FROM public.incoming_ai_analyses AS analysis
  JOIN public.incoming_items AS incoming
    ON incoming.id = analysis.incoming_item_id
  WHERE incoming.item_id IS NOT NULL
  ORDER BY incoming.item_id, analysis.created_at DESC
),
prepared_item_analysis AS (
  SELECT
    latest.item_id,
    NULLIF(
      regexp_replace(
        lower(COALESCE(latest.normalized_item_key, latest.detected_item_name, '')),
        '[^0-9a-z가-힣]+',
        '',
        'g'
      ),
      ''
    ) AS ai_normalized_key,
    ARRAY(
      SELECT DISTINCT tag_key
      FROM (
        SELECT NULLIF(regexp_replace(lower(tag), '[^0-9a-z가-힣]+', '', 'g'), '') AS tag_key
        FROM unnest(COALESCE(latest.tags, '{}'::TEXT[])) AS tag
        UNION ALL
        SELECT NULLIF(regexp_replace(lower(COALESCE(latest.detected_item_name, '')), '[^0-9a-z가-힣]+', '', 'g'), '')
        UNION ALL
        SELECT NULLIF(regexp_replace(lower(COALESCE(component.value->>'metal', '')), '[^0-9a-z가-힣]+', '', 'g'), '')
        FROM jsonb_array_elements(COALESCE(latest.composition_estimate, '[]'::JSONB)) AS component(value)
      ) AS normalized_tags
      WHERE tag_key IS NOT NULL
        AND length(tag_key) >= 2
    ) AS ai_tags,
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'metal', component.value->>'metal',
            'normalized_metal', NULLIF(regexp_replace(lower(COALESCE(component.value->>'metal', '')), '[^0-9a-z가-힣]+', '', 'g'), ''),
            'estimated_ratio', component.value->'estimated_ratio',
            'evidence', component.value->>'evidence'
          )
        )
        FROM jsonb_array_elements(COALESCE(latest.composition_estimate, '[]'::JSONB)) AS component(value)
        WHERE NULLIF(regexp_replace(lower(COALESCE(component.value->>'metal', '')), '[^0-9a-z가-힣]+', '', 'g'), '') IS NOT NULL
      ),
      '[]'::JSONB
    ) AS ai_materials,
    COALESCE(latest.quality_grade, 'unknown') AS ai_quality_grade,
    ARRAY(
      SELECT DISTINCT shape_key
      FROM (
        SELECT keyword AS shape_key
        FROM unnest(ARRAY[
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
        ]) AS keyword
        WHERE regexp_replace(
          lower(COALESCE(latest.detected_item_name, '') || ' ' || COALESCE(latest.normalized_item_key, '') || ' ' || COALESCE(latest.condition, '')),
          '[^0-9a-z가-힣]+',
          '',
          'g'
        ) LIKE '%' || keyword || '%'
      ) AS shape_matches
    ) AS ai_shape_tags,
    latest.condition AS ai_condition,
    ARRAY(
      SELECT DISTINCT contaminant_key
      FROM (
        SELECT NULLIF(regexp_replace(lower(contaminant), '[^0-9a-z가-힣]+', '', 'g'), '') AS contaminant_key
        FROM unnest(COALESCE(latest.contaminants, '{}'::TEXT[])) AS contaminant
      ) AS normalized_contaminants
      WHERE contaminant_key IS NOT NULL
    ) AS ai_contaminants,
    jsonb_build_object(
      'detected_item_name', latest.detected_item_name,
      'normalized_item_key', latest.normalized_item_key,
      'condition', latest.condition,
      'quality_grade', COALESCE(latest.quality_grade, 'unknown'),
      'tags', COALESCE(to_jsonb(latest.tags), '[]'::JSONB),
      'composition_estimate', COALESCE(latest.composition_estimate, '[]'::JSONB),
      'contaminants', COALESCE(to_jsonb(latest.contaminants), '[]'::JSONB),
      'confidence', latest.confidence
    ) AS ai_metadata,
    latest.embedding AS ai_embedding,
    latest.embedding_model AS ai_embedding_model,
    latest.created_at AS ai_metadata_updated_at
  FROM latest_item_analysis AS latest
)
UPDATE public.items AS item
SET
  ai_normalized_key = COALESCE(prepared.ai_normalized_key, item.ai_normalized_key),
  ai_tags = CASE WHEN CARDINALITY(prepared.ai_tags) > 0 THEN prepared.ai_tags ELSE item.ai_tags END,
  ai_materials = prepared.ai_materials,
  ai_quality_grade = prepared.ai_quality_grade,
  ai_shape_tags = prepared.ai_shape_tags,
  ai_condition = prepared.ai_condition,
  ai_contaminants = prepared.ai_contaminants,
  ai_metadata = prepared.ai_metadata,
  ai_embedding = prepared.ai_embedding,
  ai_embedding_model = prepared.ai_embedding_model,
  ai_metadata_updated_at = prepared.ai_metadata_updated_at
FROM prepared_item_analysis AS prepared
WHERE item.id = prepared.item_id
  AND (
    item.ai_metadata_updated_at IS NULL
    OR prepared.ai_metadata_updated_at >= item.ai_metadata_updated_at
  );

CREATE OR REPLACE FUNCTION public.match_items_by_ai_metadata(
  query_embedding extensions.vector(1536) DEFAULT NULL,
  query_normalized_key TEXT DEFAULT NULL,
  query_tags TEXT[] DEFAULT '{}'::TEXT[],
  query_materials JSONB DEFAULT '[]'::JSONB,
  query_quality_grade TEXT DEFAULT NULL,
  match_count INT DEFAULT 5,
  min_score FLOAT DEFAULT 0.15
)
RETURNS TABLE (
  id UUID,
  item_name TEXT,
  description TEXT,
  image_url TEXT,
  composition JSONB,
  estimated_value_per_kg NUMERIC,
  ai_normalized_key TEXT,
  ai_tags TEXT[],
  ai_materials JSONB,
  ai_quality_grade TEXT,
  ai_shape_tags TEXT[],
  vector_similarity FLOAT,
  tag_overlap INT,
  material_overlap INT,
  key_score FLOAT,
  quality_score FLOAT,
  score FLOAT
)
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
WITH query_values AS (
  SELECT
    NULLIF(regexp_replace(lower(COALESCE(query_normalized_key, '')), '[^0-9a-z가-힣]+', '', 'g'), '') AS normalized_key,
    COALESCE(query_tags, '{}'::TEXT[]) AS tags,
    COALESCE(query_materials, '[]'::JSONB) AS materials,
    query_quality_grade AS quality_grade
),
query_material_keys AS (
  SELECT DISTINCT NULLIF(
    regexp_replace(
      lower(COALESCE(material.value->>'normalized_metal', material.value->>'metal', '')),
      '[^0-9a-z가-힣]+',
      '',
      'g'
    ),
    ''
  ) AS material_key
  FROM query_values,
  LATERAL jsonb_array_elements(query_values.materials) AS material(value)
),
scored AS (
  SELECT
    item.id,
    item.item_name,
    item.description,
    item.image_url,
    item.composition,
    item.estimated_value_per_kg,
    item.ai_normalized_key,
    COALESCE(item.ai_tags, '{}'::TEXT[]) AS ai_tags,
    COALESCE(item.ai_materials, '[]'::JSONB) AS ai_materials,
    COALESCE(item.ai_quality_grade, 'unknown') AS ai_quality_grade,
    COALESCE(item.ai_shape_tags, '{}'::TEXT[]) AS ai_shape_tags,
    CASE
      WHEN query_embedding IS NOT NULL AND item.ai_embedding IS NOT NULL
        THEN 1 - (item.ai_embedding <=> query_embedding)
      ELSE 0
    END::FLOAT AS vector_similarity,
    CARDINALITY(
      ARRAY(
        SELECT UNNEST(COALESCE(item.ai_tags, '{}'::TEXT[]))
        INTERSECT
        SELECT UNNEST((SELECT tags FROM query_values))
      )
    )::INT AS tag_overlap,
    (
      SELECT COUNT(DISTINCT query_material_keys.material_key)::INT
      FROM query_material_keys
      WHERE query_material_keys.material_key IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(COALESCE(item.ai_materials, '[]'::JSONB)) AS item_material(value)
          WHERE NULLIF(
            regexp_replace(
              lower(COALESCE(item_material.value->>'normalized_metal', item_material.value->>'metal', '')),
              '[^0-9a-z가-힣]+',
              '',
              'g'
            ),
            ''
          ) = query_material_keys.material_key
        )
    ) AS material_overlap,
    CASE
      WHEN (SELECT normalized_key FROM query_values) IS NULL OR item.ai_normalized_key IS NULL THEN 0
      WHEN item.ai_normalized_key = (SELECT normalized_key FROM query_values) THEN 1
      WHEN item.ai_normalized_key LIKE '%' || (SELECT normalized_key FROM query_values) || '%'
        OR (SELECT normalized_key FROM query_values) LIKE '%' || item.ai_normalized_key || '%' THEN 0.65
      ELSE 0
    END::FLOAT AS key_score,
    CASE
      WHEN (SELECT quality_grade FROM query_values) IS NOT NULL
        AND item.ai_quality_grade = (SELECT quality_grade FROM query_values) THEN 1
      ELSE 0
    END::FLOAT AS quality_score
  FROM public.items AS item
  WHERE item.is_active = true
),
ranked AS (
  SELECT
    scored.*,
    (
      scored.vector_similarity * 0.35
      + LEAST(scored.tag_overlap, 6)::FLOAT / 6 * 0.25
      + LEAST(scored.material_overlap, 3)::FLOAT / 3 * 0.15
      + scored.key_score * 0.20
      + scored.quality_score * 0.05
    )::FLOAT AS score
  FROM scored
)
SELECT
  ranked.id,
  ranked.item_name,
  ranked.description,
  ranked.image_url,
  ranked.composition,
  ranked.estimated_value_per_kg,
  ranked.ai_normalized_key,
  ranked.ai_tags,
  ranked.ai_materials,
  ranked.ai_quality_grade,
  ranked.ai_shape_tags,
  ranked.vector_similarity,
  ranked.tag_overlap,
  ranked.material_overlap,
  ranked.key_score,
  ranked.quality_score,
  ranked.score
FROM ranked
WHERE ranked.score >= min_score
ORDER BY ranked.score DESC, ranked.vector_similarity DESC, ranked.tag_overlap DESC, ranked.item_name ASC
LIMIT LEAST(GREATEST(match_count, 1), 20);
$$;

GRANT EXECUTE ON FUNCTION public.match_items_by_ai_metadata(
  extensions.vector(1536),
  TEXT,
  TEXT[],
  JSONB,
  TEXT,
  INT,
  FLOAT
) TO authenticated;

COMMENT ON COLUMN public.items.ai_normalized_key IS 'AI 분석 기반 상품 대표 정규화 키';
COMMENT ON COLUMN public.items.ai_tags IS 'AI 분석 기반 상품 대표 태그';
COMMENT ON COLUMN public.items.ai_materials IS 'AI 분석 기반 대표 성분/재질 추정';
COMMENT ON COLUMN public.items.ai_embedding IS '상품 대표 AI 메타데이터 임베딩';
COMMENT ON FUNCTION public.match_items_by_ai_metadata IS '사진 AI 분석 메타데이터와 유사한 활성 상품을 점수화해 조회한다.';
