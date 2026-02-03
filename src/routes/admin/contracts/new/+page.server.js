import { fail, redirect } from '@sveltejs/kit';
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
	notes: z.string().max(2000, '메모는 2000자 이내로 입력해주세요').optional()
});

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const { user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	return {
		meta: {
			title: '계약서 등록 - Metal Price Admin',
			description: '새 계약서를 등록합니다.'
		}
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	default: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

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
				notes: formData.get('notes')?.toString().trim() || ''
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

			// 파일에서 텍스트 추출
			const file = formData.get('file');
			let sourceFileName = null;
			let sourceFileType = null;
			let extractedText = null;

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

				// 텍스트 추출 (documentParser 사용)
				const extractionResult = await extractTextFromFile(file);

				if (!extractionResult.success) {
					console.warn('Text extraction warning:', extractionResult.error);
					// 추출 실패해도 계속 진행 (텍스트 없이 저장)
				} else {
					extractedText = extractionResult.content;
				}
			}

			const { data: contract, error: insertError } = await supabase
				.from('contracts')
				.insert({
					title: validated.title,
					company_name: validated.company_name,
					business_number: validated.business_number || null,
					address: validated.address || null,
					representative_name: validated.representative_name || null,
					phone: validated.phone || null,
					source_file_name: sourceFileName,
					source_file_type: sourceFileType,
					extracted_text: extractedText,
					notes: validated.notes || null,
					status: 'active',
					created_by: user.id,
					updated_by: user.id
				})
				.select('id')
				.single();

			if (insertError) {
				console.error('Insert error:', insertError);
				return fail(500, {
					error: '계약서 등록에 실패했습니다',
					values: rawData
				});
			}

			// 성공 시 상세 페이지로 리다이렉트 (추출 결과 확인 가능)
			throw redirect(303, `/admin/contracts/${contract.id}`);

		} catch (err) {
			// redirect는 catch되면 안됨
			if (err?.status === 303) throw err;

			console.error('Create action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
