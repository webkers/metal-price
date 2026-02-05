import { json } from '@sveltejs/kit';

/**
 * 생성된 계약서 상세 조회/수정 API
 * GET /api/generated-contracts/[id]  - 단일 계약서 상세 조회
 * PUT /api/generated-contracts/[id]  - 계약서 내용 수정
 */

/** @type {import('./$types').RequestHandler} */
export async function GET({ params, locals }) {
	const { supabase, user, profile } = locals;

	// 1. 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		return json({
			success: false,
			error: '관리자 권한이 필요합니다.'
		}, { status: 403 });
	}

	const { id } = params;

	if (!id) {
		return json({
			success: false,
			error: '계약서 ID가 필요합니다.'
		}, { status: 400 });
	}

	try {
		// 2. 계약서 상세 조회
		const { data, error } = await supabase
			.from('generated_contracts')
			.select(`
				*,
				contracts:contract_template_id (
					id,
					title,
					company_name
				)
			`)
			.eq('id', id)
			.single();

		if (error) {
			console.error('[GENERATED CONTRACT GET] 조회 오류:', error);
			return json({
				success: false,
				error: '계약서를 찾을 수 없습니다.'
			}, { status: 404 });
		}

		return json({
			success: true,
			data
		});

	} catch (error) {
		console.error('[GENERATED CONTRACT GET] 오류:', error);
		return json({
			success: false,
			error: '계약서 조회 중 오류가 발생했습니다.'
		}, { status: 500 });
	}
}

/** @type {import('./$types').RequestHandler} */
export async function PUT({ params, request, locals }) {
	const { supabase, user, profile } = locals;

	// 1. 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		return json({
			success: false,
			error: '관리자 권한이 필요합니다.'
		}, { status: 403 });
	}

	const { id } = params;

	if (!id) {
		return json({
			success: false,
			error: '계약서 ID가 필요합니다.'
		}, { status: 400 });
	}

	try {
		const body = await request.json();
		const { generated_content } = body;

		// 2. 입력 검증
		if (!generated_content || typeof generated_content !== 'string') {
			return json({
				success: false,
				error: '계약서 내용(generated_content)이 필요합니다.'
			}, { status: 400 });
		}

		if (generated_content.trim().length === 0) {
			return json({
				success: false,
				error: '계약서 내용은 비어있을 수 없습니다.'
			}, { status: 400 });
		}

		// 3. 계약서 수정
		const { data, error } = await supabase
			.from('generated_contracts')
			.update({
				generated_content: generated_content.trim(),
				updated_at: new Date().toISOString(),
				updated_by: user.id
			})
			.eq('id', id)
			.select()
			.single();

		if (error) {
			console.error('[GENERATED CONTRACT PUT] 수정 오류:', error);
			return json({
				success: false,
				error: '계약서 수정에 실패했습니다.'
			}, { status: 500 });
		}

		if (!data) {
			return json({
				success: false,
				error: '계약서를 찾을 수 없습니다.'
			}, { status: 404 });
		}

		return json({
			success: true,
			data
		});

	} catch (error) {
		console.error('[GENERATED CONTRACT PUT] 오류:', error);
		return json({
			success: false,
			error: '계약서 수정 중 오류가 발생했습니다.'
		}, { status: 500 });
	}
}
