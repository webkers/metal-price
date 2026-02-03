import { redirect, fail, error } from '@sveltejs/kit';
import { z } from 'zod';
import { extractTextFromFile, SUPPORTED_EXTENSIONS } from '$lib/server/documentParser.js';

// 물건정보 스키마
const ItemInfoSchema = z.object({
	weight_type: z.enum(['passenger', 'kg']),
	weight_value: z.number().nonnegative('무게 값은 0 이상이어야 합니다'),
	floors: z.number().int().nonnegative('층수는 0 이상이어야 합니다'),
	quantity: z.number().int().positive('대수는 1 이상이어야 합니다')
});

// 낙찰정보 스키마
const BidResultSchema = z.object({
	rank: z.number().int().positive(),
	company_name: z.string().min(1, '업체명을 입력해주세요').max(200),
	bid_amount: z.number().nonnegative('금액은 0 이상이어야 합니다')
});

// 메인 스키마
const ElevatorBidSchema = z.object({
	announcement_date: z.string()
		.min(1, '공고일을 선택해주세요')
		.regex(/^\d{4}-\d{2}-\d{2}$/, '올바른 날짜 형식이 아닙니다'),
	announcement_title: z.string()
		.min(1, '공고명을 입력해주세요')
		.max(500, '공고명은 500자 이하여야 합니다'),
	region_sido: z.string().min(1, '시/도를 선택해주세요'),
	region_sigungu: z.string().min(1, '시/군/구를 선택해주세요'),
	region_eupmyeondong: z.string().optional(),
	sale_type: z.enum(['partial', 'full'], { message: '구분을 선택해주세요' }),
	status: z.enum(['ongoing', 'completed']),
	items_info: z.array(ItemInfoSchema).min(1, '물건정보를 최소 1개 이상 입력해주세요'),
	bid_results: z.array(BidResultSchema).optional(),
	notes: z.string().optional()
}).refine(
	(data) => data.status !== 'completed' || (data.bid_results && data.bid_results.length > 0),
	{ message: '완료 상태에서는 낙찰정보를 최소 1개 이상 입력해주세요', path: ['bid_results'] }
);

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, params }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	const { id } = params;

	// UUID 형식 검증
	const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
	if (!uuidRegex.test(id)) {
		throw error(404, '잘못된 ID 형식입니다.');
	}

	// 입찰 데이터 조회
	const { data: bid, error: fetchError } = await supabase
		.from('elevator_bids')
		.select(`
			*,
			bid_results:elevator_bid_results(*)
		`)
		.eq('id', id)
		.single();

	if (fetchError || !bid) {
		console.error('입찰 조회 실패:', fetchError);
		throw error(404, '입찰 기록을 찾을 수 없습니다.');
	}

	// bid_results를 rank 순으로 정렬
	if (bid.bid_results) {
		bid.bid_results.sort((a, b) => a.rank - b.rank);
	}

	return {
		meta: {
			title: `입찰 수정 - ${bid.announcement_title} - Metal Price Admin`,
			description: '엘리베이터 매입 입찰 기록을 수정합니다.'
		},
		bid
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	update: async ({ request, locals, params }) => {
		console.log('🔵 [UPDATE ELEVATOR BID] 시작');
		const { supabase } = locals;

		// 세션 재확인
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}

		const profile = locals.profile;
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다.' });
		}

		const { id } = params;

		try {
			const formData = await request.formData();

			// 기본 필드 파싱
			const announcementDate = formData.get('announcement_date')?.toString().trim();
			const announcementTitle = formData.get('announcement_title')?.toString().trim();
			const regionSido = formData.get('region_sido')?.toString().trim();
			const regionSigungu = formData.get('region_sigungu')?.toString().trim();
			const regionEupmyeondong = formData.get('region_eupmyeondong')?.toString().trim() || undefined;
			const saleType = formData.get('sale_type')?.toString();
			const status = formData.get('status')?.toString() || 'ongoing';
			const notesRaw = formData.get('notes')?.toString().trim();
			const notes = notesRaw && notesRaw.length > 0 ? notesRaw : undefined;

			// 공고문 파일 처리
			let announcementContent = undefined;
			const announcementFile = formData.get('announcement_file');
			const clearAnnouncement = formData.get('clear_announcement') === 'true';

			if (clearAnnouncement) {
				// 공고문 내용 삭제 요청
				announcementContent = null;
			} else if (announcementFile && announcementFile instanceof File && announcementFile.size > 0) {
				console.log('🔵 [UPDATE ELEVATOR BID] 공고문 파일 업로드:', announcementFile.name, announcementFile.size);
				const extractResult = await extractTextFromFile(announcementFile);
				if (!extractResult.success) {
					console.error('❌ [UPDATE ELEVATOR BID] 공고문 파싱 실패:', extractResult.error);
					return fail(400, { error: extractResult.error });
				}
				announcementContent = extractResult.content;
				console.log('✅ [UPDATE ELEVATOR BID] 공고문 텍스트 추출 완료:', announcementContent.length, '자');
			}

			// JSONB 필드 파싱
			let itemsInfo = [];
			let bidResults = [];

			try {
				const itemsInfoStr = formData.get('items_info')?.toString();
				if (itemsInfoStr) {
					itemsInfo = JSON.parse(itemsInfoStr);
				}
			} catch (e) {
				return fail(400, { error: '물건정보 데이터가 올바르지 않습니다.' });
			}

			try {
				const bidResultsStr = formData.get('bid_results')?.toString();
				if (bidResultsStr) {
					bidResults = JSON.parse(bidResultsStr);
				}
			} catch (e) {
				return fail(400, { error: '낙찰정보 데이터가 올바르지 않습니다.' });
			}

			// Zod 검증
			const validation = ElevatorBidSchema.safeParse({
				announcement_date: announcementDate,
				announcement_title: announcementTitle,
				region_sido: regionSido,
				region_sigungu: regionSigungu,
				region_eupmyeondong: regionEupmyeondong,
				sale_type: saleType,
				status,
				items_info: itemsInfo,
				bid_results: bidResults,
				notes
			});

			if (!validation.success) {
				const errors = validation.error.errors || [];
				return fail(400, {
					error: errors[0]?.message || '입력 데이터가 유효하지 않습니다',
					fieldErrors: errors.reduce((acc, err) => {
						const field = err.path[0];
						if (field) acc[field] = err.message;
						return acc;
					}, {})
				});
			}

			// elevator_bids 테이블 UPDATE
			const updateData = {
				announcement_date: announcementDate,
				announcement_title: announcementTitle,
				region_sido: regionSido,
				region_sigungu: regionSigungu,
				region_eupmyeondong: regionEupmyeondong,
				sale_type: saleType,
				status,
				items_info: itemsInfo,
				notes,
				updated_by: user.id
			};

			// 공고문 내용 업데이트 (undefined가 아닐 때만)
			if (announcementContent !== undefined) {
				updateData.announcement_content = announcementContent;
			}

			const { error: updateError } = await supabase
				.from('elevator_bids')
				.update(updateData)
				.eq('id', id);

			if (updateError) {
				console.error('❌ [UPDATE ELEVATOR BID] UPDATE 실패:', updateError);
				return fail(400, { error: updateError.message || '수정에 실패했습니다.' });
			}

			// 기존 낙찰정보 삭제
			await supabase
				.from('elevator_bid_results')
				.delete()
				.eq('bid_id', id);

			// 새 낙찰정보 추가 (완료 상태일 경우)
			if (status === 'completed' && bidResults.length > 0) {
				const bidResultsData = bidResults.map((result) => ({
					bid_id: id,
					rank: result.rank,
					company_name: result.company_name,
					bid_amount: result.bid_amount
				}));

				const { error: resultsError } = await supabase
					.from('elevator_bid_results')
					.insert(bidResultsData);

				if (resultsError) {
					console.error('❌ [UPDATE ELEVATOR BID] bid_results INSERT 실패:', resultsError);
				}
			}

			return { success: true };

		} catch (err) {
			console.error('입찰 수정 오류:', err);
			return fail(500, { error: '서버 오류가 발생했습니다.' });
		}
	},

	delete: async ({ locals, params }) => {
		const { supabase } = locals;

		// 세션 재확인
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다.' });
		}

		const profile = locals.profile;
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다.' });
		}

		const { id } = params;

		// 삭제 (CASCADE로 bid_results도 자동 삭제)
		const { error } = await supabase
			.from('elevator_bids')
			.delete()
			.eq('id', id);

		if (error) {
			console.error('입찰 삭제 실패:', error);
			return fail(400, { error: '삭제에 실패했습니다.' });
		}

		throw redirect(303, '/admin/elevator-bids?deleted=true');
	}
};
