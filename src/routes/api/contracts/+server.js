import { json } from '@sveltejs/kit';

/**
 * 활성 계약서 템플릿 목록 조회 API
 * GET /api/contracts
 *
 * Response: { success: boolean, data: Contract[] }
 */

/** @type {import('./$types').RequestHandler} */
export async function GET({ locals }) {
	const { supabase, user, profile } = locals;

	// 1. 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		return json({
			success: false,
			error: '관리자 권한이 필요합니다.'
		}, { status: 403 });
	}

	try {
		// 2. 활성 계약서 템플릿 조회
		const { data: contracts, error } = await supabase
			.from('contracts')
			.select('id, title, company_name, status, is_active, created_at')
			.eq('status', 'active')
			.eq('is_active', true)
			.order('created_at', { ascending: false });

		if (error) {
			console.error('[CONTRACTS API] 조회 오류:', error);
			return json({
				success: false,
				error: '계약서 템플릿 조회에 실패했습니다.'
			}, { status: 500 });
		}

		return json({
			success: true,
			data: contracts || []
		});

	} catch (error) {
		console.error('[CONTRACTS API] 오류:', error);
		return json({
			success: false,
			error: '계약서 템플릿 조회 중 오류가 발생했습니다.'
		}, { status: 500 });
	}
}
