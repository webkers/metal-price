import { json } from '@sveltejs/kit';
import { generateEstimateFromBid } from '$lib/server/generateEstimateFromBid.js';

/**
 * POST /api/elevator-bids/generate-estimate
 * 입력: { bid_id, template_id }
 * 처리: 입찰+템플릿 → AI 변수 채우기 → HTML 치환 → DB 저장
 */
export async function POST({ request, locals }) {
	const { supabase, user, profile } = locals;
	if (!user || profile?.role !== 'admin') {
		return json({ success: false, error: '관리자 권한이 필요합니다' }, { status: 403 });
	}

	let body;
	try {
		body = await request.json();
	} catch {
		return json({ success: false, error: '잘못된 요청 본문' }, { status: 400 });
	}

	const bidId = body?.bid_id;
	const templateId = body?.template_id;
	const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
	if (!bidId || !uuidRe.test(bidId)) {
		return json({ success: false, error: 'bid_id가 유효하지 않습니다' }, { status: 400 });
	}
	if (!templateId || !uuidRe.test(templateId)) {
		return json({ success: false, error: 'template_id가 유효하지 않습니다' }, { status: 400 });
	}

	// 입찰 조회
	const { data: bid, error: bidError } = await supabase
		.from('elevator_bids')
		.select('*, bid_results:elevator_bid_results(*)')
		.eq('id', bidId)
		.single();
	if (bidError || !bid) {
		return json({ success: false, error: '입찰 정보를 찾을 수 없습니다' }, { status: 404 });
	}

	// 템플릿 조회
	const { data: template, error: templateError } = await supabase
		.from('estimate_statements')
		.select('id, title, extracted_html, extracted_json, template_defaults, overlay_images')
		.eq('id', templateId)
		.eq('is_active', true)
		.single();
	if (templateError || !template) {
		return json({ success: false, error: '산출 내역서 템플릿을 찾을 수 없습니다' }, { status: 404 });
	}

	// AI + 치환
	let result;
	try {
		result = await generateEstimateFromBid({ bid, template });
	} catch (err) {
		console.error('[generate-estimate] error:', err);
		return json(
			{ success: false, error: `생성 실패: ${err?.message || '알 수 없는 오류'}` },
			{ status: 500 }
		);
	}

	// 제목 (입찰 + 템플릿 정보 결합)
	const top = (bid.bid_results || []).find((r) => r.rank === 1) || (bid.bid_results || [])[0] || null;
	const title = `${template.title}${top?.company_name ? ` - ${top.company_name}` : ''}${
		bid.complex_name ? ` (${bid.complex_name})` : ''
	}`;

	const overlayImages = Array.isArray(template.overlay_images) ? template.overlay_images : [];

	const { data: inserted, error: insertError } = await supabase
		.from('generated_estimates')
		.insert({
			bid_id: bidId,
			template_id: templateId,
			title,
			template_title: template.title,
			generated_html: result.html,
			variables_used: result.variables_used,
			overlay_images: overlayImages,
			ai_warnings: result.warnings?.length ? result.warnings : null,
			analysis_model: result.model_used,
			created_by: user.id
		})
		.select('id, title, template_title, ai_warnings, analysis_model, created_at')
		.single();

	if (insertError) {
		console.error('[generate-estimate] insert error:', insertError);
		return json({ success: false, error: 'DB 저장 실패: ' + insertError.message }, { status: 500 });
	}

	// 오버레이 이미지에 signed URL 부여 (클라이언트가 즉시 렌더할 수 있도록)
	const overlaysWithUrl = await Promise.all(
		overlayImages.map(async (ov) => {
			if (!ov?.storage_path) return ov;
			const { data: signed } = await supabase.storage
				.from('estimate-statements')
				.createSignedUrl(ov.storage_path, 60 * 60);
			return { ...ov, url: signed?.signedUrl || null };
		})
	);

	return json({
		success: true,
		data: {
			...inserted,
			generated_html: result.html,
			variables_used: result.variables_used,
			overlay_images: overlaysWithUrl,
			warnings: result.warnings || [],
			ai_used: result.ai_used,
			token_count: result.token_count,
			items_count: result.items_count,
			row_count_adjusted: result.row_count_adjusted
		}
	});
}
