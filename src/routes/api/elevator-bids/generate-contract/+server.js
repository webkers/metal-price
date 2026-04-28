import { json } from '@sveltejs/kit';
import { GEMINI_API_KEY } from '$env/static/private';
import { GoogleGenAI } from '@google/genai';

/**
 * AI 기반 계약서 생성 API
 * POST /api/elevator-bids/generate-contract
 * Body: { bid_id: string, contract_template_id: string, winning_rank: number }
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
		console.error('[CONTRACT GENERATE] GEMINI_API_KEY가 설정되지 않았습니다.');
		return json({
			success: false,
			error: 'AI 서비스가 설정되지 않았습니다.'
		}, { status: 500 });
	}

	try {
		const body = await request.json();
		const { bid_id, contract_template_id, winning_rank } = body;

		// 2. 입력 검증
		if (!bid_id || !contract_template_id || !winning_rank) {
			return json({
				success: false,
				error: '필수 파라미터가 누락되었습니다. (bid_id, contract_template_id, winning_rank)'
			}, { status: 400 });
		}

		// 3. 입찰 데이터 조회
		const { data: bid, error: bidError } = await supabase
			.from('elevator_bids')
			.select(`
				*,
				bid_results:elevator_bid_results(*)
			`)
			.eq('id', bid_id)
			.single();

		if (bidError || !bid) {
			console.error('[CONTRACT GENERATE] 입찰 조회 오류:', bidError);
			return json({
				success: false,
				error: '입찰 데이터를 찾을 수 없습니다.'
			}, { status: 404 });
		}

		// 4. 완료 상태 확인
		if (bid.status !== 'completed') {
			return json({
				success: false,
				error: '완료된 입찰만 계약서를 생성할 수 있습니다.'
			}, { status: 400 });
		}

		// 5. 해당 순위의 낙찰업체 찾기
		const winningCompany = bid.bid_results?.find(r => r.rank === winning_rank);
		if (!winningCompany) {
			return json({
				success: false,
				error: `${winning_rank}순위 낙찰업체를 찾을 수 없습니다.`
			}, { status: 404 });
		}

		// 6. 계약서 템플릿 조회
		const { data: template, error: templateError } = await supabase
			.from('contracts')
			.select('*')
			.eq('id', contract_template_id)
			.single();

		if (templateError || !template) {
			console.error('[CONTRACT GENERATE] 템플릿 조회 오류:', templateError);
			return json({
				success: false,
				error: '계약서 템플릿을 찾을 수 없습니다.'
			}, { status: 404 });
		}

		// 7. Gemini API를 통한 계약서 생성
		console.log('[CONTRACT GENERATE] 계약서 생성 시작...');
		console.log('[CONTRACT GENERATE] 입찰:', bid.announcement_title);
		console.log('[CONTRACT GENERATE] 낙찰업체:', winningCompany.company_name);
		console.log('[CONTRACT GENERATE] 템플릿:', template.title);

		const prompt = buildContractPrompt(bid, winningCompany, template);
		const aiResponse = await callGeminiAPI(prompt);

		if (!aiResponse.success) {
			return json({
				success: false,
				error: aiResponse.error || '계약서 생성에 실패했습니다.'
			}, { status: 500 });
		}

		// 8. DB에 저장
		const { data: savedContract, error: saveError } = await supabase
			.from('generated_contracts')
			.insert({
				bid_id: bid_id,
				contract_template_id: contract_template_id,
				winning_rank: winning_rank,
				company_name: winningCompany.company_name,
				bid_amount: winningCompany.bid_amount,
				generated_content: aiResponse.data,
				created_by: user.id
			})
			.select()
			.single();

		if (saveError) {
			console.error('[CONTRACT GENERATE] 저장 오류:', saveError);
			// 저장 실패해도 생성된 계약서는 반환
		}

		return json({
			success: true,
			data: {
				id: savedContract?.id,
				generated_content: aiResponse.data,
				company_name: winningCompany.company_name,
				bid_amount: winningCompany.bid_amount,
				created_at: savedContract?.created_at || new Date().toISOString()
			}
		});

	} catch (error) {
		console.error('[CONTRACT GENERATE] 오류:', error);
		return json({
			success: false,
			error: '계약서 생성 중 오류가 발생했습니다.'
		}, { status: 500 });
	}
}

/**
 * 계약서 생성 프롬프트 구성
 */
function buildContractPrompt(bid, winningCompany, template) {
	// 물건정보 요약
	const itemsSummary = (bid.items_info || []).map(item => {
		const weightLabel = item.weight_type === 'passenger'
			? `승객용 ${item.weight_value}kg`
			: item.weight_type === 'freight'
				? `화물용 ${item.weight_value}kg`
				: `${item.weight_type} ${item.weight_value}kg`;
		return `- ${weightLabel}, ${item.floors || 0}층, ${item.quantity || 1}대`;
	}).join('\n');

	const totalQuantity = (bid.items_info || []).reduce((sum, item) =>
		sum + (parseInt(item.quantity) || 0), 0);

	// 지역 정보
	const fullRegion = [bid.region_sido, bid.region_sigungu, bid.region_eupmyeondong]
		.filter(Boolean)
		.join(' ');

	// 금액 포맷
	const formattedAmount = new Intl.NumberFormat('ko-KR').format(winningCompany.bid_amount);

	// 오늘 날짜
	const today = new Date();
	const formattedDate = `${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`;

	// 을(乙) 업체 정보 구성 (contracts 템플릿에서 가져온 정보)
	const templateCompanyInfo = [
		template.company_name && `- 상호: ${template.company_name}`,
		template.address && `- 주소: ${template.address}`,
		template.phone && `- 전화번호: ${template.phone}`,
		template.representative_name && `- 대표자: ${template.representative_name}`
	].filter(Boolean).join('\n');

	const prompt = `당신은 전문 계약서 작성가입니다. 주어진 계약서 템플릿을 기반으로 새로운 계약서를 작성해주세요.

## 계약 정보

### 공고 정보
- 공고명: ${bid.announcement_title}
- 단지명: ${bid.complex_name || '-'}
- 공고일: ${bid.announcement_date}
- 입찰 마감일: ${bid.bid_deadline_date || bid.announcement_date}
- 지역: ${fullRegion}
- 구분: ${bid.sale_type === 'full' ? '전체매각' : '부분매각'}

### 물건 정보
${itemsSummary}
- 총 대수: ${totalQuantity}대

### 낙찰 정보
- 낙찰 순위: ${winningCompany.rank}순위
- 낙찰 업체: ${winningCompany.company_name}
- 낙찰 금액: ${formattedAmount}원

### 을(乙) 정보 - 계약 당사자
${templateCompanyInfo}

### 계약 일자
- 작성일: ${formattedDate}

${bid.announcement_content ? `### 공고문 원문 (참고용)
${bid.announcement_content.substring(0, 3000)}${bid.announcement_content.length > 3000 ? '...(이하 생략)' : ''}
` : ''}

## 계약서 템플릿 (을 업체: ${template.company_name})

${template.extracted_text || '(템플릿 텍스트 없음)'}

## 작성 지침

1. 위 템플릿을 기반으로 새 계약서를 작성하세요.
2. 다음 정보를 템플릿에 반영하세요:
   - 계약 대상: ${bid.announcement_title}
   - 단지명: ${bid.complex_name || '(미입력)'}
   - 계약 금액: ${formattedAmount}원 (일금 ${numberToKorean(winningCompany.bid_amount)}원정)
   - 을(乙) 정보 (contracts 테이블에서 가져옴):
     - 상호: ${template.company_name}
     - 주소: ${template.address || '(미입력)'}
     - 전화번호: ${template.phone || '(미입력)'}
     - 대표자: ${template.representative_name || '(미입력)'}
   - 물건 상세: ${totalQuantity}대 (상기 물건정보 참조)
   - 계약 일자: ${formattedDate}
3. 템플릿의 기본 구조와 조항을 유지하되, 빈칸과 날짜는 채워주세요.
4. 마크다운 형식으로 작성하세요.
5. 계약서 외 다른 설명이나 코드블록 없이 계약서 내용만 출력하세요.

## 출력 형식 (계약서 스타일)

마크다운으로 작성된 완성된 계약서만 출력해주세요. 다음 스타일을 적용하세요:
- **제목**: 계약서 제목은 H1 형식으로 가운데 정렬 효과를 위해 단독 줄에 크게 배치
- **당사자 정보**: 갑과 을의 정보는 표 형식이나 명확한 구분으로 작성
- **조항**: 각 조항은 번호를 붙여 명확히 구분 (제1조, 제2조...)
- **서명란**: 계약서 하단에 갑, 을 서명란 포함
- **날짜**: 계약 체결일 명시
`;

	return prompt;
}

/**
 * 숫자를 한글 금액으로 변환
 */
function numberToKorean(num) {
	const units = ['', '만', '억', '조'];
	const smallUnits = ['', '십', '백', '천'];
	const digits = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];

	if (num === 0) return '영';

	let result = '';
	let unitIndex = 0;

	while (num > 0) {
		const chunk = num % 10000;
		if (chunk > 0) {
			let chunkStr = '';
			let temp = chunk;
			for (let i = 0; i < 4 && temp > 0; i++) {
				const digit = temp % 10;
				if (digit > 0) {
					const digitStr = (digit === 1 && i > 0) ? '' : digits[digit];
					chunkStr = digitStr + smallUnits[i] + chunkStr;
				}
				temp = Math.floor(temp / 10);
			}
			result = chunkStr + units[unitIndex] + result;
		}
		num = Math.floor(num / 10000);
		unitIndex++;
	}

	return result;
}

/**
 * Gemini 3 Pro API 호출
 */
async function callGeminiAPI(prompt) {
	try {
		console.log('[GEMINI API] 계약서 생성 호출 시작...');

		const response = await ai.models.generateContent({
			model: 'gemini-3.1-flash-lite-preview',
			contents: prompt,
			config: {
				thinkingConfig: {
					thinkingLevel: 'low'
				},
				temperature: 0.3, // 계약서는 창의성보다 정확성 중시
				maxOutputTokens: 8192
			}
		});

		// 텍스트 추출
		let text = '';

		if (response.text) {
			text = response.text;
		} else if (response.candidates && response.candidates[0]) {
			const parts = response.candidates[0].content?.parts || [];
			for (const part of parts) {
				if (part.text && !part.thought) {
					text += part.text;
				}
			}
		}

		if (!text) {
			console.error('[GEMINI API] 계약서 생성 응답 텍스트 없음');
			return {
				success: false,
				error: 'AI 응답이 비어있습니다.'
			};
		}

		// 마크다운 코드블록 제거 (있다면)
		text = text.trim();
		if (text.startsWith('```markdown')) {
			text = text.slice(11);
		} else if (text.startsWith('```')) {
			text = text.slice(3);
		}
		if (text.endsWith('```')) {
			text = text.slice(0, -3);
		}
		text = text.trim();

		console.log('[GEMINI API] 계약서 생성 완료, 길이:', text.length);
		return {
			success: true,
			data: text
		};

	} catch (error) {
		console.error('[GEMINI API] 계약서 생성 오류:', error);
		return {
			success: false,
			error: error.message || 'Gemini API 호출 실패'
		};
	}
}
