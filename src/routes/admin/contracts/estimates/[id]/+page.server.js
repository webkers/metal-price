import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import {
	analyzeEstimateStatementFile,
	convertBindsToTokens,
	extractTemplateTokens
} from '$lib/server/estimateStatementAnalysis.js';
import * as cheerio from 'cheerio';

const STORAGE_BUCKET = 'estimate-statements';
const OVERLAY_PREFIX = 'overlays';
const MAX_OVERLAY_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED_OVERLAY_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

const UpdateSchema = z.object({
	title: z.string().min(1, '제목을 입력해주세요').max(200),
	company_name: z.string().max(200).optional(),
	document_date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, '날짜 형식이 올바르지 않습니다').optional().or(z.literal('')),
	notes: z.string().max(2000).optional(),
	status: z.enum(['active', 'archived']).default('active')
});

const OverlayItemSchema = z.object({
	id: z.string().min(1),
	storage_path: z.string().min(1),
	x: z.number(),
	y: z.number(),
	width: z.number().min(8),
	height: z.number().min(8),
	z: z.number().int().optional()
});

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, params }) {
	const { supabase, user, profile } = locals;

	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	const { data: statement, error: loadError } = await supabase
		.from('estimate_statements')
		.select('*')
		.eq('id', params.id)
		.eq('is_active', true)
		.single();

	if (loadError || !statement) {
		throw error(404, '산출 내역서를 찾을 수 없습니다');
	}

	let downloadUrl = null;
	if (statement.source_file_path) {
		const { data: signed } = await supabase.storage
			.from(STORAGE_BUCKET)
			.createSignedUrl(statement.source_file_path, 60 * 10);
		downloadUrl = signed?.signedUrl || null;
	}

	// JIT: data-bind 셀을 템플릿 토큰으로 변환 (멱등성 보장 — 옛 input/플레인텍스트 모두 처리)
	if (statement.extracted_html) {
		statement.extracted_html = convertBindsToTokens(statement.extracted_html);
	}

	// 오버레이 이미지에 signed URL 부여
	const overlays = Array.isArray(statement.overlay_images) ? statement.overlay_images : [];
	const overlaysWithUrl = await Promise.all(
		overlays.map(async (overlay) => {
			if (!overlay?.storage_path) return overlay;
			const { data: signed } = await supabase.storage
				.from(STORAGE_BUCKET)
				.createSignedUrl(overlay.storage_path, 60 * 60); // 1시간
			return { ...overlay, url: signed?.signedUrl || null };
		})
	);

	// 템플릿 토큰 추출 (하단 고정값 입력 패널용)
	const templateTokens = extractTemplateTokens(statement.extracted_html || '');
	const templateDefaults = (statement.template_defaults && typeof statement.template_defaults === 'object')
		? statement.template_defaults
		: {};

	return {
		statement,
		downloadUrl,
		overlays: overlaysWithUrl,
		templateTokens,
		templateDefaults,
		meta: {
			title: `${statement.title} - 산출 내역서`,
			description: '산출 내역서 상세'
		}
	};
}

// extractTemplateTokens는 이제 $lib/server/estimateStatementAnalysis.js에서 export 됨

/** @type {import('./$types').Actions} */
export const actions = {
	update: async ({ locals, request, params }) => {
		const { supabase, user, profile } = locals;
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		const formData = await request.formData();
		const rawData = {
			title: formData.get('title')?.toString().trim() || '',
			company_name: formData.get('company_name')?.toString().trim() || '',
			document_date: formData.get('document_date')?.toString().trim() || '',
			notes: formData.get('notes')?.toString().trim() || '',
			status: formData.get('status')?.toString() || 'active'
		};

		const result = UpdateSchema.safeParse(rawData);
		if (!result.success) {
			const errors = result.error.flatten().fieldErrors;
			return fail(400, { error: Object.values(errors).flat()[0] || '입력값을 확인해주세요' });
		}
		const v = result.data;

		const { error: updateError } = await supabase
			.from('estimate_statements')
			.update({
				title: v.title,
				company_name: v.company_name || null,
				document_date: v.document_date || null,
				notes: v.notes || null,
				status: v.status,
				updated_at: new Date().toISOString(),
				updated_by: user.id
			})
			.eq('id', params.id);

		if (updateError) {
			console.error('Update error:', updateError);
			return fail(500, { error: '저장에 실패했습니다' });
		}

		return { success: true, message: '저장되었습니다' };
	},

	reanalyze: async ({ locals, params }) => {
		const { supabase, user, profile } = locals;
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		const { data: statement, error: loadError } = await supabase
			.from('estimate_statements')
			.select('source_file_path, source_file_name, source_file_type')
			.eq('id', params.id)
			.single();

		if (loadError || !statement?.source_file_path) {
			return fail(404, { error: '원본 파일을 찾을 수 없습니다' });
		}

		const { data: blob, error: downloadError } = await supabase.storage
			.from(STORAGE_BUCKET)
			.download(statement.source_file_path);

		if (downloadError || !blob) {
			console.error('Download error:', downloadError);
			return fail(500, { error: '원본 파일 다운로드 실패' });
		}

		const file = new File([blob], statement.source_file_name || 'document', {
			type: blob.type || undefined
		});

		let analysis;
		try {
			analysis = await analyzeEstimateStatementFile(file);
		} catch (err) {
			console.error('Reanalyze error:', err);
			return fail(500, { error: `재분석 실패: ${err?.message || '알 수 없는 오류'}` });
		}

		const aiDate = analysis.extracted_json?.extracted_fields?.document_date || null;
		const aiCompany = analysis.extracted_json?.extracted_fields?.company_name || null;

		const { error: updateError } = await supabase
			.from('estimate_statements')
			.update({
				extracted_text: analysis.extracted_text || null,
				extracted_html: analysis.extracted_html || null,
				extracted_json: analysis.extracted_json || null,
				analysis_model: analysis.model_used || null,
				analysis_warnings: analysis.warnings?.length ? analysis.warnings : null,
				company_name: aiCompany || undefined,
				document_date: aiDate || undefined,
				updated_at: new Date().toISOString(),
				updated_by: user.id
			})
			.eq('id', params.id);

		if (updateError) {
			console.error('Reanalyze update error:', updateError);
			return fail(500, { error: '재분석 결과 저장 실패' });
		}

		return { success: true, message: '재분석이 완료되었습니다' };
	},

	// HTML 직접 편집 저장
	saveHtml: async ({ locals, request, params }) => {
		const { supabase, user, profile } = locals;
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		const formData = await request.formData();
		const rawHtml = formData.get('html')?.toString() || '';

		if (!rawHtml.trim()) {
			return fail(400, { error: 'HTML이 비어있습니다' });
		}

		// 간단 sanitize: script/iframe/style/on*/javascript: 제거
		let safeHtml;
		try {
			safeHtml = sanitizeHtml(rawHtml);
		} catch (err) {
			return fail(400, { error: 'HTML 파싱 실패: ' + err.message });
		}

		const { error: updateError } = await supabase
			.from('estimate_statements')
			.update({
				extracted_html: safeHtml,
				updated_at: new Date().toISOString(),
				updated_by: user.id
			})
			.eq('id', params.id);

		if (updateError) {
			console.error('saveHtml error:', updateError);
			return fail(500, { error: 'HTML 저장 실패' });
		}

		return { success: true, message: 'HTML이 저장되었습니다' };
	},

	// 오버레이 이미지 업로드
	uploadOverlay: async ({ locals, request, params }) => {
		const { supabase, user, profile } = locals;
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		const formData = await request.formData();
		const file = formData.get('file');

		if (!(file instanceof File) || file.size === 0) {
			return fail(400, { error: '이미지 파일을 선택해주세요' });
		}
		if (file.size > MAX_OVERLAY_SIZE) {
			return fail(400, { error: '이미지는 5MB 이하만 업로드 가능합니다' });
		}
		if (!ALLOWED_OVERLAY_TYPES.includes(file.type)) {
			return fail(400, { error: 'PNG/JPEG/WEBP/GIF 형식만 업로드 가능합니다' });
		}

		const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
		const overlayId = crypto.randomUUID();
		const storagePath = `${OVERLAY_PREFIX}/${params.id}/${overlayId}.${ext}`;
		const fileBuffer = Buffer.from(await file.arrayBuffer());

		const { error: uploadError } = await supabase.storage
			.from(STORAGE_BUCKET)
			.upload(storagePath, fileBuffer, {
				contentType: file.type,
				upsert: false
			});

		if (uploadError) {
			console.error('Overlay upload error:', uploadError);
			return fail(500, { error: '이미지 업로드 실패: ' + uploadError.message });
		}

		const { data: signed } = await supabase.storage
			.from(STORAGE_BUCKET)
			.createSignedUrl(storagePath, 60 * 60);

		return {
			success: true,
			overlay: {
				id: overlayId,
				storage_path: storagePath,
				url: signed?.signedUrl || null,
				x: 100,
				y: 100,
				width: 120,
				height: 120,
				z: 10
			}
		};
	},

	// 오버레이 위치/크기 일괄 저장
	saveOverlays: async ({ locals, request, params }) => {
		const { supabase, user, profile } = locals;
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		const formData = await request.formData();
		const rawJson = formData.get('overlays')?.toString() || '[]';

		let parsed;
		try {
			parsed = JSON.parse(rawJson);
		} catch {
			return fail(400, { error: 'overlays JSON 파싱 실패' });
		}
		if (!Array.isArray(parsed)) {
			return fail(400, { error: 'overlays는 배열이어야 합니다' });
		}

		const result = z.array(OverlayItemSchema).safeParse(parsed);
		if (!result.success) {
			return fail(400, { error: 'overlay 데이터 형식 오류' });
		}

		// signed url 등은 저장하지 않고 storage_path 등만 저장
		const cleaned = result.data.map(({ id, storage_path, x, y, width, height, z }) => ({
			id,
			storage_path,
			x,
			y,
			width,
			height,
			z: z ?? 10
		}));

		const { error: updateError } = await supabase
			.from('estimate_statements')
			.update({
				overlay_images: cleaned,
				updated_at: new Date().toISOString(),
				updated_by: user.id
			})
			.eq('id', params.id);

		if (updateError) {
			console.error('saveOverlays error:', updateError);
			return fail(500, { error: '오버레이 저장 실패' });
		}

		return { success: true, message: '오버레이가 저장되었습니다' };
	},

	// 오버레이 삭제
	deleteOverlay: async ({ locals, request, params }) => {
		const { supabase, user, profile } = locals;
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		const formData = await request.formData();
		const overlayId = formData.get('id')?.toString();
		if (!overlayId) return fail(400, { error: '오버레이 id가 필요합니다' });

		const { data: existing } = await supabase
			.from('estimate_statements')
			.select('overlay_images')
			.eq('id', params.id)
			.single();

		const overlays = Array.isArray(existing?.overlay_images) ? existing.overlay_images : [];
		const target = overlays.find((o) => o.id === overlayId);
		const remaining = overlays.filter((o) => o.id !== overlayId);

		const { error: updateError } = await supabase
			.from('estimate_statements')
			.update({
				overlay_images: remaining,
				updated_at: new Date().toISOString(),
				updated_by: user.id
			})
			.eq('id', params.id);

		if (updateError) {
			console.error('deleteOverlay error:', updateError);
			return fail(500, { error: '오버레이 삭제 실패' });
		}

		// Storage 정리 (실패해도 진행)
		if (target?.storage_path) {
			await supabase.storage.from(STORAGE_BUCKET).remove([target.storage_path]);
		}

		return { success: true, message: '오버레이가 삭제되었습니다' };
	},

	// 템플릿 변수 고정값 저장
	saveTemplateDefaults: async ({ locals, request, params }) => {
		const { supabase, user, profile } = locals;
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		const formData = await request.formData();
		const rawJson = formData.get('defaults')?.toString() || '{}';

		let defaults;
		try {
			defaults = JSON.parse(rawJson);
		} catch {
			return fail(400, { error: '고정값 JSON 파싱 실패' });
		}
		if (!defaults || typeof defaults !== 'object' || Array.isArray(defaults)) {
			return fail(400, { error: '고정값은 객체여야 합니다' });
		}

		// key/value 검증: 문자열만, 너무 긴 값 잘라냄
		const cleaned = {};
		for (const [k, v] of Object.entries(defaults)) {
			if (typeof k !== 'string' || k.length > 200) continue;
			if (v == null) continue;
			const strVal = String(v).slice(0, 2000);
			if (strVal.trim().length === 0) continue; // 빈 값은 저장 안 함
			cleaned[k] = strVal;
		}

		const { error: updateError } = await supabase
			.from('estimate_statements')
			.update({
				template_defaults: cleaned,
				updated_at: new Date().toISOString(),
				updated_by: user.id
			})
			.eq('id', params.id);

		if (updateError) {
			console.error('saveTemplateDefaults error:', updateError);
			return fail(500, { error: '고정값 저장 실패' });
		}

		return { success: true, message: '고정값이 저장되었습니다' };
	},

	delete: async ({ locals, params }) => {
		const { supabase, user, profile } = locals;
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		const { data: statement } = await supabase
			.from('estimate_statements')
			.select('source_file_path, overlay_images')
			.eq('id', params.id)
			.single();

		const { error: deleteError } = await supabase
			.from('estimate_statements')
			.update({
				is_active: false,
				updated_at: new Date().toISOString(),
				updated_by: user.id
			})
			.eq('id', params.id);

		if (deleteError) {
			console.error('Delete error:', deleteError);
			return fail(500, { error: '삭제에 실패했습니다' });
		}

		const pathsToRemove = [];
		if (statement?.source_file_path) pathsToRemove.push(statement.source_file_path);
		if (Array.isArray(statement?.overlay_images)) {
			for (const o of statement.overlay_images) {
				if (o?.storage_path) pathsToRemove.push(o.storage_path);
			}
		}
		if (pathsToRemove.length > 0) {
			await supabase.storage.from(STORAGE_BUCKET).remove(pathsToRemove);
		}

		throw redirect(303, '/admin/contracts?tab=estimates');
	}
};

const DANGEROUS_TAGS = ['script', 'iframe', 'object', 'embed', 'link', 'meta', 'style'];
const DANGEROUS_ATTR_PREFIX = /^on/i;

function sanitizeHtml(html) {
	const $ = cheerio.load(`<div id="__r">${html}</div>`, { decodeEntities: false });
	DANGEROUS_TAGS.forEach((tag) => $(`#__r ${tag}`).remove());
	$('#__r *').each((_, el) => {
		const attribs = el.attribs || {};
		Object.keys(attribs).forEach((name) => {
			if (DANGEROUS_ATTR_PREFIX.test(name)) $(el).removeAttr(name);
			if (
				(name === 'href' || name === 'src') &&
				/^\s*javascript:/i.test(attribs[name] || '')
			) {
				$(el).removeAttr(name);
			}
		});
	});
	return $('#__r').html() || '';
}
