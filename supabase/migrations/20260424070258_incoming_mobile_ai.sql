-- =============================================
-- Incoming Mobile AI Photo Analysis
-- =============================================
-- 설명: 모바일 입출고 사진 분석, 추천 단가, 유사 거래 검색을 위한 스키마
-- =============================================

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- 운영 DB에 이미 존재하는 입출고 보조 컬럼을 마이그레이션에도 반영한다.
ALTER TABLE public.incoming_items
ADD COLUMN IF NOT EXISTS item_id UUID REFERENCES public.items(id) ON DELETE SET NULL;

ALTER TABLE public.incoming_items
ADD COLUMN IF NOT EXISTS vendor_name TEXT;

CREATE INDEX IF NOT EXISTS idx_incoming_items_item_id
ON public.incoming_items(item_id);

CREATE INDEX IF NOT EXISTS idx_incoming_items_vendor_name
ON public.incoming_items(vendor_name)
WHERE vendor_name IS NOT NULL AND vendor_name <> '';

COMMENT ON COLUMN public.incoming_items.item_id IS '연결된 상품 ID';
COMMENT ON COLUMN public.incoming_items.vendor_name IS '거래처명';

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'incoming-photos',
  'incoming-photos',
  false,
  8388608,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Admins can view incoming photos" ON storage.objects;
CREATE POLICY "Admins can view incoming photos"
  ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'incoming-photos'
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Admins can upload incoming photos" ON storage.objects;
CREATE POLICY "Admins can upload incoming photos"
  ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'incoming-photos'
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Admins can update incoming photos" ON storage.objects;
CREATE POLICY "Admins can update incoming photos"
  ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'incoming-photos'
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  )
  WITH CHECK (
    bucket_id = 'incoming-photos'
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Admins can delete incoming photos" ON storage.objects;
CREATE POLICY "Admins can delete incoming photos"
  ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'incoming-photos'
    AND EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

CREATE TABLE IF NOT EXISTS public.incoming_ai_analyses (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  incoming_item_id UUID REFERENCES public.incoming_items(id) ON DELETE SET NULL,
  storage_path TEXT NOT NULL,
  detected_item_name TEXT,
  normalized_item_key TEXT,
  tags TEXT[] DEFAULT '{}'::TEXT[],
  condition TEXT,
  quality_grade TEXT DEFAULT 'unknown'
    CHECK (quality_grade IN ('high', 'medium', 'low', 'unknown')),
  composition_estimate JSONB DEFAULT '[]'::JSONB,
  contaminants TEXT[] DEFAULT '{}'::TEXT[],
  confidence NUMERIC(5,4)
    CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  analysis_json JSONB DEFAULT '{}'::JSONB,
  price_recommendations JSONB DEFAULT '[]'::JSONB,
  embedding extensions.vector(1536),
  model_used TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.incoming_ai_analyses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Only admins can view incoming AI analyses"
ON public.incoming_ai_analyses;
CREATE POLICY "Only admins can view incoming AI analyses"
  ON public.incoming_ai_analyses
  FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Only admins can insert incoming AI analyses"
ON public.incoming_ai_analyses;
CREATE POLICY "Only admins can insert incoming AI analyses"
  ON public.incoming_ai_analyses
  FOR INSERT
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admins can update incoming AI analyses"
ON public.incoming_ai_analyses;
CREATE POLICY "Only admins can update incoming AI analyses"
  ON public.incoming_ai_analyses
  FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admins can delete incoming AI analyses"
ON public.incoming_ai_analyses;
CREATE POLICY "Only admins can delete incoming AI analyses"
  ON public.incoming_ai_analyses
  FOR DELETE
  USING (public.is_admin());

CREATE INDEX IF NOT EXISTS idx_incoming_ai_analyses_item
ON public.incoming_ai_analyses(incoming_item_id);

CREATE INDEX IF NOT EXISTS idx_incoming_ai_analyses_created_at
ON public.incoming_ai_analyses(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_incoming_ai_analyses_created_by
ON public.incoming_ai_analyses(created_by);

CREATE INDEX IF NOT EXISTS idx_incoming_ai_analyses_detected_item
ON public.incoming_ai_analyses(detected_item_name);

CREATE INDEX IF NOT EXISTS idx_incoming_ai_analyses_tags
ON public.incoming_ai_analyses USING GIN(tags);

CREATE INDEX IF NOT EXISTS idx_incoming_ai_analyses_embedding
ON public.incoming_ai_analyses
USING HNSW (embedding extensions.vector_cosine_ops)
WHERE embedding IS NOT NULL;

CREATE OR REPLACE FUNCTION public.handle_incoming_ai_analyses_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS incoming_ai_analyses_update_trigger
ON public.incoming_ai_analyses;

CREATE TRIGGER incoming_ai_analyses_update_trigger
  BEFORE UPDATE ON public.incoming_ai_analyses
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_incoming_ai_analyses_update();

CREATE OR REPLACE FUNCTION public.match_incoming_ai_analyses(
  query_embedding extensions.vector(1536),
  match_count INT DEFAULT 5,
  match_threshold FLOAT DEFAULT 0.72,
  filter_transaction_type TEXT DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  incoming_item_id UUID,
  detected_item_name TEXT,
  tags TEXT[],
  condition TEXT,
  quality_grade TEXT,
  confidence NUMERIC,
  storage_path TEXT,
  created_at TIMESTAMPTZ,
  similarity FLOAT,
  incoming_item JSONB
)
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    analysis.id,
    analysis.incoming_item_id,
    analysis.detected_item_name,
    analysis.tags,
    analysis.condition,
    analysis.quality_grade,
    analysis.confidence,
    analysis.storage_path,
    analysis.created_at,
    1 - (analysis.embedding <=> query_embedding) AS similarity,
    CASE
      WHEN item.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', item.id,
        'incoming_date', item.incoming_date,
        'item_name', item.item_name,
        'transaction_type', item.transaction_type,
        'weight_kg', item.weight_kg,
        'deduction_kg', item.deduction_kg,
        'unit_price', item.unit_price,
        'total_price', item.total_price,
        'vehicle_number', item.vehicle_number,
        'vendor_name', item.vendor_name,
        'status', item.status
      )
    END AS incoming_item
  FROM public.incoming_ai_analyses AS analysis
  LEFT JOIN public.incoming_items AS item
    ON item.id = analysis.incoming_item_id
  WHERE analysis.embedding IS NOT NULL
    AND 1 - (analysis.embedding <=> query_embedding) >= match_threshold
    AND (
      filter_transaction_type IS NULL
      OR item.transaction_type = filter_transaction_type
      OR item.id IS NULL
    )
  ORDER BY analysis.embedding <=> query_embedding
  LIMIT LEAST(GREATEST(match_count, 1), 20);
END;
$$;

GRANT EXECUTE ON FUNCTION public.match_incoming_ai_analyses(
  extensions.vector(1536),
  INT,
  FLOAT,
  TEXT
) TO authenticated;

COMMENT ON TABLE public.incoming_ai_analyses IS '모바일 입출고 사진 AI 분석 결과 및 벡터 검색용 데이터';
COMMENT ON FUNCTION public.match_incoming_ai_analyses IS 'pgvector 코사인 유사도로 기존 사진 분석 및 연결 거래를 조회한다.';
