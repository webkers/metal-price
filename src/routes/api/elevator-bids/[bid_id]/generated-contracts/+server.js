import { json } from '@sveltejs/kit';

/**
 * 특정 입찰에 대한 생성된 계약서 목록 조회 API
 * GET /api/elevator-bids/[bid_id]/generated-contracts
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

	const { bid_id } = params;

	if (!bid_id) {
		return json({
			success: false,
			error: 'bid_id가 필요합니다.'
		}, { status: 400 });
	}

	try {
		// 2. 생성된 계약서 목록 조회 (템플릿 정보 JOIN)
		const { data, error } = await supabase
			.from('generated_contracts')
			.select(`
				id,
				bid_id,
				contract_template_id,
				winning_rank,
				company_name,
				bid_amount,
				created_at,
				created_by,
				updated_at,
				updated_by,
				contracts:contract_template_id (
					id,
					title,
					company_name
				)
			`)
			.eq('bid_id', bid_id)
			.order('created_at', { ascending: false });

		if (error) {
			console.error('[GENERATED CONTRACTS LIST] 조회 오류:', error);
			return json({
				success: false,
				error: '계약서 목록을 불러올 수 없습니다.'
			}, { status: 500 });
		}

		return json({
			success: true,
			data: data || []
		});

	} catch (error) {
		console.error('[GENERATED CONTRACTS LIST] 오류:', error);
		return json({
			success: false,
			error: '계약서 목록 조회 중 오류가 발생했습니다.'
		}, { status: 500 });
	}
}
