import { json } from '@sveltejs/kit';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/elevator-bids/generate-bid-form/[id]
 * 단건 상세 조회 (HTML 본문 포함)
 */
export async function GET({ params, locals }) {
	const { supabase, user, profile } = locals;
	if (!user || profile?.role !== 'admin') {
		return json({ success: false, error: '관리자 권한이 필요합니다' }, { status: 403 });
	}
	if (!UUID_RE.test(params.id)) {
		return json({ success: false, error: '올바른 ID 형식이 아닙니다' }, { status: 400 });
	}

	const { data, error } = await supabase
		.from('generated_bid_forms')
		.select('*')
		.eq('id', params.id)
		.eq('is_active', true)
		.single();

	if (error || !data) {
		return json({ success: false, error: '데이터를 찾을 수 없습니다' }, { status: 404 });
	}

	return json({ success: true, data });
}

/**
 * DELETE /api/elevator-bids/generate-bid-form/[id]
 * 소프트 삭제
 */
export async function DELETE({ params, locals }) {
	const { supabase, user, profile } = locals;
	if (!user || profile?.role !== 'admin') {
		return json({ success: false, error: '관리자 권한이 필요합니다' }, { status: 403 });
	}
	if (!UUID_RE.test(params.id)) {
		return json({ success: false, error: '올바른 ID 형식이 아닙니다' }, { status: 400 });
	}

	const { error } = await supabase
		.from('generated_bid_forms')
		.update({ is_active: false })
		.eq('id', params.id);

	if (error) {
		return json({ success: false, error: '삭제 실패: ' + error.message }, { status: 500 });
	}

	return json({ success: true });
}
