import { redirect, fail } from '@sveltejs/kit';
import { z } from 'zod';
import { extractTextFromFile } from '$lib/server/documentParser.js';
import {
	extractBidFormFromFile,
	getAnnouncementExtension,
	normalizeAnnouncementExtraction,
	normalizeBidFormExtraction,
	renderAnnouncementHtmlFromExtraction,
	renderBidFormHtmlFromBidForm,
	renderBidFormHtmlFromExtraction
} from '$lib/server/elevatorAnnouncementAnalysis.js';

// 물건정보 스키마
const ItemInfoSchema = z.object({
	weight_type: z.enum(['passenger', 'kg']),
	weight_value: z.number().nonnegative('무게 값은 0 이상이어야 합니다'),
	floors: z.number().int().nonnegative('층수는 0 이상이어야 합니다'),
	quantity: z.number().int().positive('대수는 1 이상이어야 합니다'),
	unit_price: z.number().nonnegative('단가는 0 이상이어야 합니다').optional().default(0)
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
	bid_deadline_date: z.string()
		.min(1, '입찰 마감일을 선택해주세요')
		.regex(/^\d{4}-\d{2}-\d{2}$/, '올바른 날짜 형식이 아닙니다'),
	announcement_title: z.string()
		.min(1, '공고명을 입력해주세요')
		.max(500, '공고명은 500자 이하여야 합니다'),
	complex_name: z.string()
		.max(200, '단지명은 200자 이하여야 합니다')
		.optional(),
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
export async function load({ locals }) {
	const { user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	return {
		meta: {
			title: '신규 입찰 등록 - Metal Price Admin',
			description: '새로운 엘리베이터 매입 입찰 기록을 등록합니다.'
		}
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	create: async ({ request, locals }) => {
		console.log('🔵 [CREATE ELEVATOR BID] 시작');
		const { supabase } = locals;

		// 세션 재확인
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			console.log('❌ [CREATE ELEVATOR BID] 세션 없음');
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}

		const profile = locals.profile;
		if (!user || profile?.role !== 'admin') {
			console.log('❌ [CREATE ELEVATOR BID] 권한 없음');
			return fail(403, { error: '관리자 권한이 필요합니다.' });
		}

		try {
			const formData = await request.formData();
			console.log('🔵 [CREATE ELEVATOR BID] FormData 수신');

			// 기본 필드 파싱
			const announcementDate = formData.get('announcement_date')?.toString().trim();
			const bidDeadlineDate = formData.get('bid_deadline_date')?.toString().trim() || announcementDate;
			const announcementTitle = formData.get('announcement_title')?.toString().trim();
			const complexNameRaw = formData.get('complex_name')?.toString().trim();
			const complexName = complexNameRaw && complexNameRaw.length > 0 ? complexNameRaw : undefined;
			const regionSido = formData.get('region_sido')?.toString().trim();
			const regionSigungu = formData.get('region_sigungu')?.toString().trim();
			const regionEupmyeondong = formData.get('region_eupmyeondong')?.toString().trim() || undefined;
			const saleType = formData.get('sale_type')?.toString();
			const status = formData.get('status')?.toString() || 'ongoing';
			const notesRaw = formData.get('notes')?.toString().trim();
			const notes = notesRaw && notesRaw.length > 0 ? notesRaw : undefined;

			// 공고문 파일/AI 분석 결과 처리
			let announcementContent = null;
			let announcementContentHtml = null;
			let announcementExtractJson = null;
			let announcementSourceFileName = null;
			let announcementSourceFileType = null;
			let announcementAiModel = null;
			let announcementAiExtractedAt = null;
			let bidFormHtml = null;
			let bidFormExtractJson = null;
			const announcementFile = formData.get('announcement_file');
			const analyzedContent = formData.get('announcement_content')?.toString().trim();
			const analyzedJsonRaw = formData.get('announcement_extract_json')?.toString();
			const analyzedBidFormJsonRaw = formData.get('bid_form_extract_json')?.toString();

			if (analyzedContent) {
				announcementContent = analyzedContent;
				announcementSourceFileName = formData.get('announcement_source_file_name')?.toString().trim() || null;
				announcementSourceFileType = formData.get('announcement_source_file_type')?.toString().trim() || null;
				announcementAiModel = formData.get('announcement_ai_model')?.toString().trim() || null;
				announcementAiExtractedAt = formData.get('announcement_ai_extracted_at')?.toString().trim() || null;

				if (analyzedJsonRaw) {
					try {
						announcementExtractJson = normalizeAnnouncementExtraction(JSON.parse(analyzedJsonRaw));
						announcementContentHtml = renderAnnouncementHtmlFromExtraction(announcementExtractJson);
						bidFormHtml = renderBidFormHtmlFromExtraction(announcementExtractJson, announcementContent);
						bidFormExtractJson = announcementExtractJson.bid_form?.detected ? announcementExtractJson.bid_form : null;
					} catch (error) {
						console.warn('[CREATE ELEVATOR BID] 공고문 AI JSON 파싱 실패:', error.message);
					}
				}

				if (!bidFormExtractJson && analyzedBidFormJsonRaw) {
					try {
						const bidForm = normalizeBidFormExtraction(JSON.parse(analyzedBidFormJsonRaw));
						if (bidForm.detected) {
							bidFormExtractJson = bidForm;
							bidFormHtml = renderBidFormHtmlFromBidForm(bidForm);
						}
					} catch (error) {
						console.warn('[CREATE ELEVATOR BID] 입찰서 양식 JSON 파싱 실패:', error.message);
					}
				}
			} else if (announcementFile && announcementFile instanceof File && announcementFile.size > 0) {
				console.log('🔵 [CREATE ELEVATOR BID] 공고문 파일 업로드:', announcementFile.name, announcementFile.size);
				const extractResult = await extractTextFromFile(announcementFile);
				if (!extractResult.success) {
					console.error('❌ [CREATE ELEVATOR BID] 공고문 파싱 실패:', extractResult.error);
					return fail(400, { error: extractResult.error });
				}
				announcementContent = extractResult.content;
				announcementSourceFileName = announcementFile.name;
				announcementSourceFileType = getAnnouncementExtension(announcementFile.name);
				const fallbackBidForm = await extractBidFormFromFile(announcementFile, announcementContent);
				if (fallbackBidForm.detected) {
					bidFormExtractJson = fallbackBidForm;
					bidFormHtml = renderBidFormHtmlFromBidForm(fallbackBidForm);
				}
				console.log('✅ [CREATE ELEVATOR BID] 공고문 텍스트 추출 완료:', announcementContent.length, '자');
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

			console.log('🔵 [CREATE ELEVATOR BID] 파싱된 데이터:', {
				announcementDate,
				bidDeadlineDate,
				announcementTitle,
				complexName,
				regionSido,
				regionSigungu,
				saleType,
				status,
				itemsInfo: itemsInfo.length,
				bidResults: bidResults.length
			});

			// Zod 검증
			const validation = ElevatorBidSchema.safeParse({
				announcement_date: announcementDate,
				bid_deadline_date: bidDeadlineDate,
				announcement_title: announcementTitle,
				complex_name: complexName,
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
				console.error('❌ [CREATE ELEVATOR BID] Zod 검증 실패:', errors);
				return fail(400, {
					error: errors[0]?.message || '입력 데이터가 유효하지 않습니다',
					fieldErrors: errors.reduce((acc, err) => {
						const field = err.path[0];
						if (field) acc[field] = err.message;
						return acc;
					}, {})
				});
			}
			console.log('✅ [CREATE ELEVATOR BID] Zod 검증 통과');

			// elevator_bids 테이블에 INSERT
			const insertData = {
				announcement_date: announcementDate,
				bid_deadline_date: bidDeadlineDate,
				announcement_title: announcementTitle,
				region_sido: regionSido,
				region_sigungu: regionSigungu,
				region_eupmyeondong: regionEupmyeondong,
				sale_type: saleType,
				status,
				items_info: itemsInfo,
				notes,
				created_by: user.id,
				updated_by: user.id
			};

			if (complexName) {
				insertData.complex_name = complexName;
			}

			// 공고문 내용이 있으면 추가
			if (announcementContent) {
				insertData.announcement_content = announcementContent;
				insertData.announcement_content_html = announcementContentHtml;
				insertData.announcement_extract_json = announcementExtractJson || {};
				insertData.announcement_source_file_name = announcementSourceFileName;
				insertData.announcement_source_file_type = announcementSourceFileType;
				insertData.announcement_ai_model = announcementAiModel;
				insertData.announcement_ai_extracted_at = announcementAiExtractedAt || null;
				insertData.bid_form_html = bidFormHtml;
				insertData.bid_form_extract_json = bidFormExtractJson || {};
				insertData.bid_form_ai_model = bidFormHtml ? announcementAiModel : null;
				insertData.bid_form_extracted_at = bidFormHtml ? (announcementAiExtractedAt || null) : null;
			}

			const { data: newBid, error: insertError } = await supabase
				.from('elevator_bids')
				.insert(insertData)
				.select()
				.single();

			if (insertError) {
				console.error('❌ [CREATE ELEVATOR BID] INSERT 실패:', insertError);
				return fail(400, { error: insertError.message || '입찰 등록에 실패했습니다.' });
			}

			console.log('✅ [CREATE ELEVATOR BID] elevator_bids INSERT 성공:', newBid.id);

			// 상태가 'completed'이고 낙찰정보가 있으면 INSERT
			if (status === 'completed' && bidResults.length > 0) {
				const bidResultsData = bidResults.map((result) => ({
					bid_id: newBid.id,
					rank: result.rank,
					company_name: result.company_name,
					bid_amount: result.bid_amount
				}));

				const { error: resultsError } = await supabase
					.from('elevator_bid_results')
					.insert(bidResultsData);

				if (resultsError) {
					console.error('❌ [CREATE ELEVATOR BID] bid_results INSERT 실패:', resultsError);
					// 메인 레코드는 생성됨, 경고만 로그
				} else {
					console.log('✅ [CREATE ELEVATOR BID] bid_results INSERT 성공:', bidResults.length);
				}
			}

			return { success: true, id: newBid.id };

		} catch (err) {
			if (err.status === 303) {
				throw err;
			}
			console.error('입찰 등록 처리 오류:', err);
			return fail(500, { error: '서버 오류가 발생했습니다.' });
		}
	}
};
