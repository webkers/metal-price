-- 템플릿 변수별 사용자 지정 고정값
ALTER TABLE public.estimate_statements
    ADD COLUMN IF NOT EXISTS template_defaults JSONB DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.estimate_statements.template_defaults IS
'템플릿 변수별 사용자 지정 고정값. 형식: { "extracted_fields.representative_name": "김나연", "line_items[0].unit_price": "3033000", ... }';
