import { handleGenerateBidFormRequest } from '$lib/server/generateBidFormRequest.js';

/**
 * POST /api/elevator-bids/generate-bid-form
 * 입력: { bid_id, winning_rank? } 또는 referer/query의 bid_id
 * 처리: 저장된 입찰서 양식 + 입찰정보 → AI 필드 판정 → HTML 치환 → DB 저장
 */
export async function POST(event) {
	return handleGenerateBidFormRequest(event);
}
