import { json } from '@sveltejs/kit';
import { GEMINI_API_KEY } from '$env/static/private';
import { GoogleGenAI } from '@google/genai';
import { getMetalPrices } from '$lib/services/metalPriceService.js';

/**
 * AI 기반 엘리베이터 입찰 분석 API
 * POST /api/elevator-bids/analyze
 * Body: { bid_id: string, force_refresh?: boolean }
 */

// Gemini AI 클라이언트 초기화
const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

/** @type {import('./$types').RequestHandler} */
export async function POST({ request, locals }) {
	const { supabase, user, profile } = locals;

	// 1. 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		return json({
			success: false,
			error: '관리자 권한이 필요합니다.'
		}, { status: 403 });
	}

	// API 키 확인
	if (!GEMINI_API_KEY) {
		console.error('[AI ANALYZE] GEMINI_API_KEY가 설정되지 않았습니다.');
		return json({
			success: false,
			error: 'AI 서비스가 설정되지 않았습니다.'
		}, { status: 500 });
	}

	try {
		const body = await request.json();
		const { bid_id, force_refresh = false } = body;

		if (!bid_id) {
			return json({
				success: false,
				error: 'bid_id가 필요합니다.'
			}, { status: 400 });
		}

		// 2. 현재 입찰 데이터 조회
		const { data: currentBid, error: bidError } = await supabase
			.from('elevator_bids')
			.select(`
				*,
				bid_results:elevator_bid_results(*)
			`)
			.eq('id', bid_id)
			.single();

		if (bidError || !currentBid) {
			return json({
				success: false,
				error: '입찰 데이터를 찾을 수 없습니다.'
			}, { status: 404 });
		}

		// 진행중 상태만 분석 가능
		if (currentBid.status !== 'ongoing') {
			return json({
				success: false,
				error: '진행중인 입찰만 분석할 수 있습니다.'
			}, { status: 400 });
		}

		// 3. 기존 분석 결과 확인 - force_refresh가 아닌 경우에만
		if (!force_refresh) {
			console.log('[AI ANALYZE] 캐시 확인 중... bid_id:', bid_id);

			const { data: cachedAnalysis, error: cacheError } = await supabase
				.from('elevator_bid_analyses')
				.select('*')
				.eq('bid_id', bid_id)
				.order('created_at', { ascending: false })
				.limit(1)
				.maybeSingle();

			if (cacheError) {
				console.error('[AI ANALYZE] 캐시 조회 오류:', cacheError);
			}

			if (cachedAnalysis) {
				console.log('[AI ANALYZE] 캐시된 분석 결과 반환:', bid_id, '생성일:', cachedAnalysis.created_at);
				return json({
					success: true,
					data: {
						...cachedAnalysis,
						is_cached: true
					}
				});
			}

			console.log('[AI ANALYZE] 캐시 없음, 새 분석 진행');
		} else {
			console.log('[AI ANALYZE] 강제 재분석 요청:', bid_id);
		}

		// 4. 과거 완료된 입찰 데이터 조회 (최대 50건)
		const { data: historicalBids, error: histError } = await supabase
			.from('elevator_bids')
			.select(`
				id,
				announcement_title,
				announcement_date,
				region_sido,
				region_sigungu,
				sale_type,
				items_info,
				bid_results:elevator_bid_results(rank, company_name, bid_amount)
			`)
			.eq('status', 'completed')
			.order('announcement_date', { ascending: false })
			.limit(50);

		if (histError) {
			console.error('[AI ANALYZE] 과거 입찰 조회 오류:', histError);
		}

		// 5. 금속 시세 조회 (국제 시세 + 국내 시세)
		console.log('[AI ANALYZE] 금속 시세 조회 시작...');
		const metalPrices = await getMetalPrices(supabase);
		console.log('[AI ANALYZE] 금속 시세 조회 완료 - 소스:', metalPrices.sources?.join(', '));

		// 6. Gemini API 호출을 위한 프롬프트 구성
		const prompt = buildPrompt(currentBid, historicalBids || [], metalPrices || []);

		// 7. Gemini 3 Pro API 호출 (SDK 사용)
		const aiResponse = await callGeminiAPI(prompt);

		if (!aiResponse.success) {
			return json({
				success: false,
				error: aiResponse.error || 'AI 분석에 실패했습니다.'
			}, { status: 500 });
		}

		// 8. 응답 파싱
		const analysisResult = parseGeminiResponse(aiResponse.data);

		// 9. DB에 저장 (upsert)
		const { data: savedAnalysis, error: saveError } = await supabase
			.from('elevator_bid_analyses')
			.upsert({
				bid_id: bid_id,
				predicted_amount: analysisResult.predicted_amount,
				predicted_per_unit: analysisResult.predicted_per_unit,
				confidence_level: analysisResult.confidence_level,
				insights: analysisResult.insights,
				similar_bids: analysisResult.similar_bids,
				raw_response: aiResponse.data,
				model_used: 'gemini-3-pro-preview',
				created_by: user.id
			}, {
				onConflict: 'bid_id'
			})
			.select()
			.single();

		if (saveError) {
			console.error('[AI ANALYZE] 분석 결과 저장 오류:', saveError);
			// 저장 실패해도 결과는 반환
		}

		return json({
			success: true,
			data: {
				...analysisResult,
				id: savedAnalysis?.id,
				created_at: savedAnalysis?.created_at || new Date().toISOString(),
				is_cached: false
			}
		});

	} catch (error) {
		console.error('[AI ANALYZE] 오류:', error);
		return json({
			success: false,
			error: '분석 중 오류가 발생했습니다.'
		}, { status: 500 });
	}
}

/**
 * AI 프롬프트 구성
 */
function buildPrompt(currentBid, historicalBids, metalPrices) {
	// 현재 입찰 총대수 계산
	const totalQuantity = currentBid.items_info?.reduce((sum, item) =>
		sum + (parseInt(item.quantity) || 0), 0) || 0;

	// 과거 입찰 데이터 요약
	const historicalSummary = historicalBids.map(bid => {
		const qty = bid.items_info?.reduce((sum, item) =>
			sum + (parseInt(item.quantity) || 0), 0) || 0;
		const firstBid = bid.bid_results?.find(r => r.rank === 1);
		const perUnit = firstBid?.bid_amount && qty > 0
			? Math.round(firstBid.bid_amount / qty)
			: null;

		return {
			date: bid.announcement_date,
			region: `${bid.region_sido} ${bid.region_sigungu}`,
			sale_type: bid.sale_type,
			quantity: qty,
			items: bid.items_info?.map(i => ({
				type: i.weight_type,
				value: i.weight_value,
				floors: i.floors
			})),
			winning_amount: firstBid?.bid_amount,
			per_unit: perUnit,
			winner: firstBid?.company_name
		};
	}).filter(b => b.winning_amount);

	// 국제 시세 요약 (구리, 알루미늄)
	const internationalSummary = (metalPrices.international || []).map(p => ({
		name: p.metal_name,
		price_krw_per_kg: p.price_per_kg,
		price_usd_per_kg: p.price_usd_per_kg?.toFixed(2),
		original_price: p.original_price,
		original_unit: p.original_unit,
		description: p.description,
		source: p.source
	}));

	// 국내 시세 요약 (철, 고철 등)
	const localSummary = (metalPrices.local || []).map(p => ({
		name: p.metal_name,
		price_per_kg: p.price_per_kg,
		change: p.change_percentage
	}));

	const prompt = `당신은 엘리베이터 매입 입찰 전문 분석가입니다. 과거 입찰 데이터와 현재 금속 시세를 기반으로 예상 낙찰가를 분석해주세요.

## 현재 분석 대상 입찰
- 공고명: ${currentBid.announcement_title}
- 공고일: ${currentBid.announcement_date}
- 지역: ${currentBid.region_sido} ${currentBid.region_sigungu} ${currentBid.region_eupmyeondong || ''}
- 구분: ${currentBid.sale_type === 'full' ? '전체매각' : '부분매각'}
- 총대수: ${totalQuantity}대
- 물건 상세:
${JSON.stringify(currentBid.items_info, null, 2)}

## 현재 금속 시세

### 국제 시세 (실시간, LME 기준)
${JSON.stringify(internationalSummary, null, 2)}
- 환율: 1 USD = ${metalPrices.exchangeRate?.rate || 'N/A'} KRW (${metalPrices.exchangeRate?.source || 'N/A'})
- 조회 시간: ${metalPrices.fetchedAt || 'N/A'}

### 국내 시세 (관리자 등록)
${JSON.stringify(localSummary, null, 2)}

### 시세 참고사항
- 구리/알루미늄: 국제 선물 시세 기준 (Yahoo Finance - CME/LME)
- 철/고철/기타: 국내 시세 기준 (관리자 입력)
- 데이터 소스: ${metalPrices.sources?.join(', ') || 'N/A'}

## 과거 완료된 입찰 데이터 (${historicalSummary.length}건)
${JSON.stringify(historicalSummary.slice(0, 30), null, 2)}

## 분석 요청
위 데이터를 기반으로 다음 형식의 JSON으로만 응답해주세요:

{
  "predicted_amount": 예상 낙찰 총액 (숫자),
  "predicted_per_unit": 대당 예상 금액 (숫자),
  "confidence_level": "low" | "medium" | "high",
  "insights": [
    "분석 인사이트 1 (금속 시세 동향 포함)",
    "분석 인사이트 2",
    "분석 인사이트 3"
  ],
  "similar_bids": [
    {
      "date": "유사 입찰 날짜",
      "region": "지역",
      "quantity": 대수,
      "winning_amount": 낙찰금액,
      "similarity_reason": "유사 이유"
    }
  ]
}

주의사항:
1. 반드시 유효한 JSON만 출력하세요 (마크다운 코드블록 없이)
2. 금액은 원 단위 숫자로
3. confidence_level은 데이터 유사성과 충분성에 따라 결정
4. insights에 국제 금속 시세 동향과 그 영향을 포함
5. similar_bids는 가장 유사한 과거 입찰 최대 3건`;

	return prompt;
}

/**
 * Gemini 3 Pro API 호출 (SDK 사용)
 */
async function callGeminiAPI(prompt) {
	try {
		console.log('[GEMINI API] Gemini 3 Pro 호출 시작...');

		const response = await ai.models.generateContent({
			model: 'gemini-3-pro-preview',
			contents: prompt,
			config: {
				thinkingConfig: {
					thinkingLevel: 'low'
				},
				temperature: 0.7,
				maxOutputTokens: 4096
			}
		});

		console.log('[GEMINI API] 응답 객체:', JSON.stringify(response, null, 2).substring(0, 500));

		// Gemini 3의 응답 구조에서 텍스트 추출
		// response.candidates[0].content.parts 에서 'thought' 타입이 아닌 'text' 부분만 추출
		let text = '';

		if (response.text) {
			// SDK가 자동으로 text를 추출해주는 경우
			text = response.text;
		} else if (response.candidates && response.candidates[0]) {
			// 수동으로 추출해야 하는 경우
			const parts = response.candidates[0].content?.parts || [];
			for (const part of parts) {
				// thought 부분 제외, text 부분만 추출
				if (part.text && !part.thought) {
					text += part.text;
				}
			}
		}

		console.log('[GEMINI API] 추출된 텍스트 (처음 500자):', text.substring(0, 500));

		if (!text) {
			console.error('[GEMINI API] 응답 텍스트 없음');
			return {
				success: false,
				error: 'AI 응답이 비어있습니다.'
			};
		}

		console.log('[GEMINI API] 응답 수신 완료, 길이:', text.length);
		return {
			success: true,
			data: text
		};

	} catch (error) {
		console.error('[GEMINI API] 호출 오류:', error);
		console.error('[GEMINI API] 오류 상세:', error.stack);
		return {
			success: false,
			error: error.message || 'Gemini API 호출 실패'
		};
	}
}

/**
 * Gemini 응답 파싱
 */
function parseGeminiResponse(responseText) {
	const defaultResult = {
		predicted_amount: null,
		predicted_per_unit: null,
		confidence_level: 'low',
		insights: ['AI 분석 결과를 파싱할 수 없습니다.'],
		similar_bids: []
	};

	if (!responseText || typeof responseText !== 'string') {
		console.error('[AI ANALYZE] 응답이 비어있거나 문자열이 아님:', typeof responseText);
		return defaultResult;
	}

	console.log('[AI ANALYZE] 파싱 시도, 원본 길이:', responseText.length);
	console.log('[AI ANALYZE] 원본 응답 (처음 1000자):', responseText.substring(0, 1000));

	try {
		let jsonText = responseText.trim();

		// 1. ```json ... ``` 형식 제거
		const jsonBlockMatch = jsonText.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
		if (jsonBlockMatch) {
			jsonText = jsonBlockMatch[1].trim();
			console.log('[AI ANALYZE] 코드블록에서 JSON 추출');
		}

		// 2. JSON 객체 찾기 (중괄호로 시작하고 끝나는 부분)
		if (!jsonText.startsWith('{')) {
			const jsonStartIndex = jsonText.indexOf('{');
			const jsonEndIndex = jsonText.lastIndexOf('}');
			if (jsonStartIndex !== -1 && jsonEndIndex !== -1 && jsonEndIndex > jsonStartIndex) {
				jsonText = jsonText.substring(jsonStartIndex, jsonEndIndex + 1);
				console.log('[AI ANALYZE] JSON 객체 범위 추출:', jsonStartIndex, '-', jsonEndIndex);
			}
		}

		console.log('[AI ANALYZE] 파싱할 JSON (처음 500자):', jsonText.substring(0, 500));

		const parsed = JSON.parse(jsonText);
		console.log('[AI ANALYZE] JSON 파싱 성공:', Object.keys(parsed));

		return {
			predicted_amount: parsed.predicted_amount || null,
			predicted_per_unit: parsed.predicted_per_unit || null,
			confidence_level: ['low', 'medium', 'high'].includes(parsed.confidence_level)
				? parsed.confidence_level
				: 'low',
			insights: Array.isArray(parsed.insights) ? parsed.insights : [],
			similar_bids: Array.isArray(parsed.similar_bids) ? parsed.similar_bids.slice(0, 3) : []
		};

	} catch (error) {
		console.error('[AI ANALYZE] 응답 파싱 오류:', error.message);
		console.error('[AI ANALYZE] 원본 응답 전체:', responseText);
		return defaultResult;
	}
}
