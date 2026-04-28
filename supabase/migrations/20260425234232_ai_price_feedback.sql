-- =============================================
-- Incoming Mobile AI Price Feedback
-- =============================================
-- 설명: AI 추천가와 실제 확정 단가를 비교 저장하고, 이후 시세 보정 추천에 활용한다.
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

CREATE TABLE IF NOT EXISTS public.incoming_price_feedback (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  incoming_item_id UUID NOT NULL REFERENCES public.incoming_items(id) ON DELETE CASCADE,
  ai_analysis_id UUID REFERENCES public.incoming_ai_analyses(id) ON DELETE SET NULL,
  transaction_type TEXT NOT NULL DEFAULT 'incoming'
    CHECK (transaction_type IN ('incoming', 'outgoing')),
  incoming_date DATE,
  item_id UUID REFERENCES public.items(id) ON DELETE SET NULL,
  item_name TEXT,
  normalized_item_key TEXT,
  quality_grade TEXT DEFAULT 'unknown'
    CHECK (quality_grade IN ('high', 'medium', 'low', 'unknown')),
  tags TEXT[] DEFAULT '{}'::TEXT[],
  condition TEXT,
  contaminants TEXT[] DEFAULT '{}'::TEXT[],
  weight_kg NUMERIC(10,2),
  deduction_kg NUMERIC(10,2) DEFAULT 0 CHECK (deduction_kg >= 0),
  net_weight_kg NUMERIC(10,2)
    GENERATED ALWAYS AS (GREATEST(COALESCE(weight_kg, 0) - COALESCE(deduction_kg, 0), 0)) STORED,
  actual_unit_price NUMERIC(12,2) NOT NULL CHECK (actual_unit_price >= 0),
  actual_total_price NUMERIC(15,2),
  recommended_unit_price NUMERIC(12,2)
    CHECK (recommended_unit_price IS NULL OR recommended_unit_price >= 0),
  recommendation_source TEXT,
  recommendation_sources JSONB DEFAULT '[]'::JSONB,
  market_unit_price NUMERIC(12,2)
    CHECK (market_unit_price IS NULL OR market_unit_price >= 0),
  final_to_market_ratio NUMERIC(12,6)
    CHECK (final_to_market_ratio IS NULL OR final_to_market_ratio >= 0),
  prediction_error NUMERIC(12,2),
  prediction_error_pct NUMERIC(10,4),
  market_snapshot JSONB DEFAULT '{}'::JSONB,
  analysis_summary JSONB DEFAULT '{}'::JSONB,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT incoming_price_feedback_one_per_item UNIQUE (incoming_item_id)
);

ALTER TABLE public.incoming_price_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Only admins can view incoming price feedback"
ON public.incoming_price_feedback;
CREATE POLICY "Only admins can view incoming price feedback"
  ON public.incoming_price_feedback
  FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "Only admins can insert incoming price feedback"
ON public.incoming_price_feedback;
CREATE POLICY "Only admins can insert incoming price feedback"
  ON public.incoming_price_feedback
  FOR INSERT
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admins can update incoming price feedback"
ON public.incoming_price_feedback;
CREATE POLICY "Only admins can update incoming price feedback"
  ON public.incoming_price_feedback
  FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Only admins can delete incoming price feedback"
ON public.incoming_price_feedback;
CREATE POLICY "Only admins can delete incoming price feedback"
  ON public.incoming_price_feedback
  FOR DELETE
  USING (public.is_admin());

CREATE INDEX IF NOT EXISTS idx_incoming_price_feedback_analysis
ON public.incoming_price_feedback(ai_analysis_id);

CREATE INDEX IF NOT EXISTS idx_incoming_price_feedback_type_date
ON public.incoming_price_feedback(transaction_type, incoming_date DESC);

CREATE INDEX IF NOT EXISTS idx_incoming_price_feedback_item_key
ON public.incoming_price_feedback(normalized_item_key);

CREATE INDEX IF NOT EXISTS idx_incoming_price_feedback_item_name
ON public.incoming_price_feedback(item_name);

CREATE INDEX IF NOT EXISTS idx_incoming_price_feedback_tags
ON public.incoming_price_feedback USING GIN(tags);

CREATE INDEX IF NOT EXISTS idx_incoming_price_feedback_created_by
ON public.incoming_price_feedback(created_by);

CREATE OR REPLACE FUNCTION public.handle_incoming_price_feedback_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS incoming_price_feedback_update_trigger
ON public.incoming_price_feedback;

CREATE TRIGGER incoming_price_feedback_update_trigger
  BEFORE UPDATE ON public.incoming_price_feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_incoming_price_feedback_update();

DROP VIEW IF EXISTS public.incoming_price_feedback_summary;

CREATE VIEW public.incoming_price_feedback_summary
WITH (security_invoker = true)
AS
SELECT
  transaction_type,
  COALESCE(NULLIF(normalized_item_key, ''), item_name, 'unknown') AS item_key,
  MAX(item_name) AS sample_item_name,
  quality_grade,
  COUNT(*) AS feedback_count,
  PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY actual_unit_price) AS median_actual_unit_price,
  AVG(actual_unit_price) AS avg_actual_unit_price,
  MIN(actual_unit_price) AS min_actual_unit_price,
  MAX(actual_unit_price) AS max_actual_unit_price,
  PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY final_to_market_ratio)
    FILTER (WHERE final_to_market_ratio IS NOT NULL) AS median_final_to_market_ratio,
  AVG(ABS(prediction_error_pct))
    FILTER (WHERE prediction_error_pct IS NOT NULL) AS avg_abs_prediction_error_pct,
  MAX(incoming_date) AS last_incoming_date,
  MAX(created_at) AS last_feedback_at
FROM public.incoming_price_feedback
GROUP BY
  transaction_type,
  COALESCE(NULLIF(normalized_item_key, ''), item_name, 'unknown'),
  quality_grade;

COMMENT ON TABLE public.incoming_price_feedback IS 'AI 추천 단가와 실제 확정 거래 단가의 차이를 저장하는 피드백 데이터';
COMMENT ON VIEW public.incoming_price_feedback_summary IS 'AI 가격 피드백을 상품/품질/거래유형별로 요약한 컨텍스트 절약용 뷰';
