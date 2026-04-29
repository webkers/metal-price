import { handleGenerateBidFormRequest } from '$lib/server/generateBidFormRequest.js';

/**
 * POST /api/elevator-bids/[bid_id]/generate-bid-form
 * URL 경로에 입찰 ID를 포함해 클라이언트 body 누락이나 referrer 정책과 무관하게 생성한다.
 */
export async function POST(event) {
	return handleGenerateBidFormRequest({
		...event,
		bidId: event.params.bid_id
	});
}
