-- 산출 내역서 위에 절대위치로 배치되는 이미지 오버레이 (도장 등) 배열
ALTER TABLE public.estimate_statements
    ADD COLUMN IF NOT EXISTS overlay_images JSONB DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.estimate_statements.overlay_images IS
'문서 위에 절대위치로 배치되는 이미지 오버레이 배열. 형식: [{id, storage_path, x, y, width, height, z}]';
