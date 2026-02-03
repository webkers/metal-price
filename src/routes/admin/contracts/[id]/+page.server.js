import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { extractTextFromFile, SUPPORTED_EXTENSIONS } from '$lib/server/documentParser.js';

// Zod 검증 스키마
const ContractSchema = z.object({
	title: z.string().min(1, '제목을 입력해주세요').max(200, '제목은 200자 이내로 입력해주세요'),
	company_name: z.string().min(1, '업체명을 입력해주세요').max(200, '업체명은 200자 이내로 입력해주세요'),
	business_number: z.string()
		.regex(/^(\d{3}-\d{2}-\d{5})?$/, '사업자번호 형식이 올바르지 않습니다 (예: 000-00-00000)')
		.optional()
		.or(z.literal('')),
	address: z.string().max(500, '사업장 주소는 500자 이내로 입력해주세요').optional(),
	representative_name: z.string().max(100, '대표자명은 100자 이내로 입력해주세요').optional(),
	phone: z.string()
		.regex(/^((\d{2,4}-\d{3,4}-\d{4})|(\d{4}-\d{4}))?$/, '전화번호 형식이 올바르지 않습니다 (예: 02-1234-5678, 010-1234-5678, 1588-1234)')
		.optional()
		.or(z.literal('')),
	status: z.enum(['active', 'archived']),
	notes: z.string().max(2000, '메모는 2000자 이내로 입력해주세요').optional(),
	extracted_text: z.string().optional()
});

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, params }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	const { id } = params;

	// UUID 형식 검증
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
		throw error(400, '올바른 ID 형식이 아닙니다');
	}

	try {
		// 계약서 조회
		const { data: contract, error: contractError } = await supabase
			.from('contracts')
			.select('*')
			.eq('id', id)
			.eq('is_active', true)
			.single();

		if (contractError || !contract) {
			throw error(404, '계약서를 찾을 수 없습니다');
		}

		return {
			contract,
			meta: {
				title: `${contract.title} - 계약서 관리`,
				description: '계약서 상세 정보를 확인하고 수정합니다.'
			}
		};
	} catch (err) {
		if (err?.status) throw err;
		console.error('Page load error:', err);
		throw error(500, '페이지를 불러오는데 실패했습니다');
	}
}

/** @type {import('./$types').Actions} */
export const actions = {
	// 계약서 수정
	update: async ({ locals, params, request }) => {
		const { supabase, user, profile } = locals;
		const { id } = params;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();

			// 폼 데이터 추출
			const rawData = {
				title: formData.get('title')?.toString().trim() || '',
				company_name: formData.get('company_name')?.toString().trim() || '',
				business_number: formData.get('business_number')?.toString().trim() || '',
				address: formData.get('address')?.toString().trim() || '',
				representative_name: formData.get('representative_name')?.toString().trim() || '',
				phone: formData.get('phone')?.toString().trim() || '',
				status: formData.get('status')?.toString() || 'active',
				notes: formData.get('notes')?.toString().trim() || '',
				extracted_text: formData.get('extracted_text')?.toString() || ''
			};

			// Zod 검증
			const result = ContractSchema.safeParse(rawData);

			if (!result.success) {
				const errors = result.error.flatten().fieldErrors;
				return fail(400, {
					error: Object.values(errors).flat()[0] || '입력값을 확인해주세요',
					values: rawData
				});
			}

			const validated = result.data;

			// 기존 계약서 조회
			const { data: existing, error: selectError } = await supabase
				.from('contracts')
				.select('source_file_name, source_file_type, extracted_text')
				.eq('id', id)
				.eq('is_active', true)
				.single();

			if (selectError || !existing) {
				return fail(404, { error: '계약서를 찾을 수 없습니다' });
			}

			// 새 파일에서 텍스트 추출
			const file = formData.get('file');
			let sourceFileName = existing.source_file_name;
			let sourceFileType = existing.source_file_type;
			let extractedText = validated.extracted_text || existing.extracted_text;
			let fileChanged = false;

			if (file && file instanceof File && file.size > 0) {
				// 파일 타입 확인
				const ext = file.name.split('.').pop()?.toLowerCase();
				if (!['pdf', 'hwp'].includes(ext || '')) {
					return fail(400, {
						error: 'PDF 또는 HWP 파일만 업로드 가능합니다',
						values: rawData
					});
				}

				// 파일 크기 확인 (10MB)
				if (file.size > 10 * 1024 * 1024) {
					return fail(400, {
						error: '파일 크기는 10MB 이하여야 합니다',
						values: rawData
					});
				}

				sourceFileName = file.name;
				sourceFileType = ext || null;
				fileChanged = true;

				// 텍스트 추출 (documentParser 사용)
				const extractionResult = await extractTextFromFile(file);

				if (!extractionResult.success) {
					console.warn('Text extraction warning:', extractionResult.error);
					// 추출 실패해도 계속 진행
				} else {
					extractedText = extractionResult.content;
				}
			}

			// DB 업데이트
			const { error: updateError } = await supabase
				.from('contracts')
				.update({
					title: validated.title,
					company_name: validated.company_name,
					business_number: validated.business_number || null,
					address: validated.address || null,
					representative_name: validated.representative_name || null,
					phone: validated.phone || null,
					status: validated.status,
					notes: validated.notes || null,
					source_file_name: sourceFileName,
					source_file_type: sourceFileType,
					extracted_text: extractedText,
					updated_at: new Date().toISOString(),
					updated_by: user.id
				})
				.eq('id', id);

			if (updateError) {
				console.error('Update error:', updateError);
				return fail(500, { error: '계약서 수정에 실패했습니다' });
			}

			return {
				success: true,
				message: fileChanged ? '계약서가 수정되었습니다. 새 파일에서 텍스트가 추출되었습니다.' : '계약서가 수정되었습니다'
			};

		} catch (err) {
			console.error('Update action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 계약서 삭제
	delete: async ({ locals, params }) => {
		const { supabase, user, profile } = locals;
		const { id } = params;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			// 기존 계약서 조회
			const { data: existing, error: selectError } = await supabase
				.from('contracts')
				.select('title')
				.eq('id', id)
				.eq('is_active', true)
				.single();

			if (selectError || !existing) {
				return fail(404, { error: '계약서를 찾을 수 없습니다' });
			}

			// 소프트 삭제
			const { error: deleteError } = await supabase
				.from('contracts')
				.update({
					is_active: false,
					updated_at: new Date().toISOString(),
					updated_by: user.id
				})
				.eq('id', id);

			if (deleteError) {
				console.error('Delete error:', deleteError);
				return fail(500, { error: '계약서 삭제에 실패했습니다' });
			}

			// 목록 페이지로 리다이렉트
			throw redirect(303, '/admin/contracts');

		} catch (err) {
			if (err?.status === 303) throw err;
			console.error('Delete action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 추출 텍스트 초기화
	clearText: async ({ locals, params }) => {
		const { supabase, user, profile } = locals;
		const { id } = params;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const { error: updateError } = await supabase
				.from('contracts')
				.update({
					source_file_name: null,
					source_file_type: null,
					extracted_text: null,
					updated_at: new Date().toISOString(),
					updated_by: user.id
				})
				.eq('id', id)
				.eq('is_active', true);

			if (updateError) {
				console.error('Clear text error:', updateError);
				return fail(500, { error: '텍스트 초기화에 실패했습니다' });
			}

			return {
				success: true,
				message: '추출된 텍스트가 초기화되었습니다'
			};

		} catch (err) {
			console.error('ClearText action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
