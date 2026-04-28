import { fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import {
	analyzeEstimateStatementFile,
	SUPPORTED_ESTIMATE_EXTENSIONS,
	MAX_ESTIMATE_FILE_SIZE
} from '$lib/server/estimateStatementAnalysis.js';

const STORAGE_BUCKET = 'estimate-statements';

const EstimateSchema = z.object({
	title: z.string().min(1, '제목을 입력해주세요').max(200, '제목은 200자 이내로 입력해주세요'),
	company_name: z.string().max(200, '업체명은 200자 이내로 입력해주세요').optional(),
	document_date: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, '날짜 형식이 올바르지 않습니다 (YYYY-MM-DD)').optional().or(z.literal('')),
	notes: z.string().max(2000, '메모는 2000자 이내로 입력해주세요').optional()
});

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const { user, profile } = locals;

	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	return {
		meta: {
			title: '산출 내역서 등록 - Metal Price Admin',
			description: '엑셀/PDF 산출 내역서를 업로드하고 AI로 분석합니다.'
		}
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	default: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		const formData = await request.formData();

		const rawData = {
			title: formData.get('title')?.toString().trim() || '',
			company_name: formData.get('company_name')?.toString().trim() || '',
			document_date: formData.get('document_date')?.toString().trim() || '',
			notes: formData.get('notes')?.toString().trim() || ''
		};

		const result = EstimateSchema.safeParse(rawData);
		if (!result.success) {
			const errors = result.error.flatten().fieldErrors;
			return fail(400, {
				error: Object.values(errors).flat()[0] || '입력값을 확인해주세요',
				values: rawData
			});
		}
		const validated = result.data;

		const file = formData.get('file');
		if (!(file instanceof File) || file.size === 0) {
			return fail(400, { error: '산출 내역서 파일을 첨부해주세요', values: rawData });
		}

		const ext = file.name.split('.').pop()?.toLowerCase() || '';
		if (!SUPPORTED_ESTIMATE_EXTENSIONS.includes(ext)) {
			return fail(400, {
				error: `지원하지 않는 파일 형식입니다 (지원: ${SUPPORTED_ESTIMATE_EXTENSIONS.join(', ')})`,
				values: rawData
			});
		}

		if (file.size > MAX_ESTIMATE_FILE_SIZE) {
			return fail(400, { error: '파일 크기는 10MB 이하여야 합니다', values: rawData });
		}

		// 1. AI 분석
		let analysis;
		try {
			analysis = await analyzeEstimateStatementFile(file);
		} catch (err) {
			console.error('Estimate analysis error:', err);
			return fail(500, {
				error: `AI 분석 실패: ${err?.message || '알 수 없는 오류'}`,
				values: rawData
			});
		}

		// 2. Storage 업로드
		const safeName = file.name.replace(/[^\w가-힣.\-]/g, '_');
		const storagePath = `${crypto.randomUUID()}/${safeName}`;
		const fileBuffer = Buffer.from(await file.arrayBuffer());

		const { error: uploadError } = await supabase.storage
			.from(STORAGE_BUCKET)
			.upload(storagePath, fileBuffer, {
				contentType: file.type || undefined,
				upsert: false
			});

		if (uploadError) {
			console.error('Storage upload error:', uploadError);
			return fail(500, {
				error: `원본 파일 업로드 실패: ${uploadError.message}`,
				values: rawData
			});
		}

		// 3. DB insert
		const aiDate = analysis.extracted_json?.extracted_fields?.document_date || null;
		const aiCompany = analysis.extracted_json?.extracted_fields?.company_name || null;

		const { data: inserted, error: insertError } = await supabase
			.from('estimate_statements')
			.insert({
				title: validated.title,
				company_name: validated.company_name || aiCompany || null,
				document_date: validated.document_date || aiDate || null,
				notes: validated.notes || null,
				source_file_name: analysis.source_file_name,
				source_file_type: analysis.source_file_type,
				source_file_size: analysis.source_file_size,
				source_file_path: storagePath,
				extracted_text: analysis.extracted_text || null,
				extracted_html: analysis.extracted_html || null,
				extracted_json: analysis.extracted_json || null,
				analysis_model: analysis.model_used || null,
				analysis_warnings: analysis.warnings?.length ? analysis.warnings : null,
				status: 'active',
				created_by: user.id,
				updated_by: user.id
			})
			.select('id')
			.single();

		if (insertError) {
			console.error('Insert error:', insertError);
			// 업로드된 파일 정리
			await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
			return fail(500, {
				error: '산출 내역서 등록에 실패했습니다',
				values: rawData
			});
		}

		throw redirect(303, `/admin/contracts/estimates/${inserted.id}`);
	}
};
