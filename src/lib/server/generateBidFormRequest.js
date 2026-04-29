import { json } from '@sveltejs/kit';
import { generateBidFormFromBid } from '$lib/server/generateBidFormFromBid.js';
import { normalizeBidFormExtraction } from '$lib/server/elevatorAnnouncementAnalysis.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleGenerateBidFormRequest({ request, locals, bidId: bidIdFromPath = '' }) {
	const { supabase, user, profile } = locals;
	if (!user || profile?.role !== 'admin') {
		return json({ success: false, error: '관리자 권한이 필요합니다' }, { status: 403 });
	}

	let body = {};
	try {
		body = await request.json();
	} catch {
		body = {};
	}

	const bidId = resolveBidId({ body, request, bidIdFromPath });
	const winningRank = Number(body?.winning_rank || 1);
	if (!bidId || !UUID_RE.test(bidId)) {
		return json({ success: false, error: 'bid_id가 유효하지 않습니다' }, { status: 400 });
	}
	if (!Number.isFinite(winningRank) || winningRank < 1) {
		return json({ success: false, error: 'winning_rank가 유효하지 않습니다' }, { status: 400 });
	}

	const { data: bid, error: bidError } = await supabase
		.from('elevator_bids')
		.select('*, bid_results:elevator_bid_results(*)')
		.eq('id', bidId)
		.single();

	if (bidError || !bid) {
		return json({ success: false, error: '입찰 정보를 찾을 수 없습니다' }, { status: 404 });
	}

	const bidForm = normalizeBidFormExtraction(bid.bid_form_extract_json);
	if (!bidForm.detected) {
		return json({
			success: false,
			error: '이 입찰정보에는 입찰서 양식이 없습니다. 공고문 AI 분석으로 입찰서 양식을 먼저 저장해주세요.'
		}, { status: 400 });
	}

	let result;
	try {
		result = await generateBidFormFromBid({ bid, bidForm, winningRank });
	} catch (err) {
		console.error('[generate-bid-form] error:', err);
		return json(
			{ success: false, error: `입찰서 생성 실패: ${err?.message || '알 수 없는 오류'}` },
			{ status: 500 }
		);
	}

	const title = `${bidForm.title || '입찰서'}${result.company_name ? ` - ${result.company_name}` : ''}${
		bid.complex_name ? ` (${bid.complex_name})` : ''
	}`;

	const { data: inserted, error: insertError } = await supabase
		.from('generated_bid_forms')
		.insert({
			bid_id: bidId,
			title,
			template_title: bidForm.title || '입찰서',
			template_source_label: bidForm.source_label || null,
			generated_html: result.html,
			generated_json: result.generated_json,
			variables_used: result.variables_used,
			ai_warnings: result.warnings?.length ? result.warnings : null,
			analysis_model: result.model_used,
			winning_rank: result.winning_rank,
			company_name: result.company_name,
			bid_amount: result.bid_amount,
			created_by: user.id
		})
		.select('id, title, template_title, template_source_label, ai_warnings, analysis_model, winning_rank, company_name, bid_amount, created_at')
		.single();

	if (insertError) {
		console.error('[generate-bid-form] insert error:', insertError);
		return json({ success: false, error: 'DB 저장 실패: ' + insertError.message }, { status: 500 });
	}

	return json({
		success: true,
		data: {
			...inserted,
			generated_html: result.html,
			generated_json: result.generated_json,
			variables_used: result.variables_used,
			warnings: result.warnings || [],
			confidence: result.confidence,
			target_count: result.target_count
		}
	});
}

function resolveBidId({ body, request, bidIdFromPath }) {
	const url = new URL(request.url);
	const bodyCandidates = [
		bidIdFromPath,
		body?.bid_id,
		body?.bidId,
		body?.id,
		url.searchParams.get('bid_id'),
		url.searchParams.get('bidId')
	].map((value) => String(value || '').trim());
	const fromExplicitSource = bodyCandidates.find((value) => UUID_RE.test(value));
	if (fromExplicitSource) return fromExplicitSource;

	const referer = request.headers.get('referer') || '';
	try {
		const refererUrl = new URL(referer);
		const match = refererUrl.pathname.match(/\/admin\/elevator-bids\/([^/]+)/);
		const fromReferer = String(match?.[1] || '').trim();
		if (UUID_RE.test(fromReferer)) return fromReferer;
	} catch {
		// referer가 없거나 URL 파싱이 불가능하면 아래에서 빈 값으로 처리한다.
	}

	return '';
}
