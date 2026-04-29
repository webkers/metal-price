/**
 * 공고문에서 추출한 입찰서 양식(bid_form_extract_json)에 입찰정보를 채워
 * 최종 출력용 HTML을 생성한다.
 *
 * 산출 내역서 생성과 같은 원칙:
 * - 원본 양식의 행/열/스타일은 서버 렌더러가 보존한다.
 * - AI는 어떤 필드에 어떤 값을 넣을지 판단하는 역할만 맡는다.
 * - 코드가 최종 JSON/HTML 치환과 금액/날짜 표기 정규화를 담당한다.
 */

import { env } from '$env/dynamic/private';
import {
	normalizeBidFormExtraction,
	renderBidFormHtmlFromBidForm
} from '$lib/server/elevatorAnnouncementAnalysis.js';

const DEFAULT_MODEL = 'gpt-5.5';
const DEFAULT_FALLBACK_MODEL = 'gpt-4.1-mini';
const PROMPT_LIMIT = 50000;

const FILL_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: ['field_values', 'warnings', 'confidence'],
	properties: {
		field_values: {
			type: 'array',
			items: {
				type: 'object',
				additionalProperties: false,
				required: ['key', 'value', 'rationale'],
				properties: {
					key: { type: 'string' },
					value: { type: 'string' },
					rationale: { type: 'string' }
				}
			}
		},
		warnings: { type: 'array', items: { type: 'string' } },
		confidence: { type: 'number' }
	}
};

/**
 * @param {object} args
 * @param {object} args.bid - elevator_bids 한 행 (+ bid_results)
 * @param {object} args.bidForm - bid_form_extract_json
 * @param {number} [args.winningRank] - 입찰자/금액 기준으로 사용할 결과 순위
 */
export async function generateBidFormFromBid({ bid, bidForm, winningRank = 1 }) {
	const normalized = normalizeBidFormExtraction(bidForm);
	if (!normalized.detected) {
		throw new Error('이 입찰정보에는 저장된 입찰서 양식이 없습니다. 공고문 AI 분석으로 입찰서 양식을 먼저 저장해주세요.');
	}

	const targets = collectBidFormTargets(normalized);
	if (targets.length === 0) {
		throw new Error('입찰서 양식에서 자동 입력 가능한 필드를 찾지 못했습니다.');
	}

	const selectedResult = selectBidResult(bid, winningRank);
	const suggestions = buildSuggestedValues({ bid, targets, selectedResult });
	const aiResult = await callOpenAIForBidFormFill({ bid, targets, suggestions, selectedResult });
	const finalValues = mergeAiValuesWithSuggestions({ aiResult, suggestions, targets });
	const filledBidForm = applyValuesToBidForm(normalized, finalValues, targets);
	const html = renderBidFormHtmlFromBidForm(filledBidForm);
	const missingWarnings = buildMissingInfoWarnings({ targets, finalValues, selectedResult });

	return {
		html,
		generated_json: filledBidForm,
		variables_used: finalValues,
		warnings: [...(aiResult.warnings || []), ...missingWarnings].filter(Boolean),
		model_used: aiResult.model,
		confidence: aiResult.confidence,
		target_count: targets.length,
		winning_rank: selectedResult?.rank || null,
		company_name: selectedResult?.company_name || null,
		bid_amount: resolveBidAmount({ bid, selectedResult }) || null
	};
}

export function collectBidFormTargets(bidFormInput) {
	const bidForm = normalizeBidFormExtraction(bidFormInput);
	const targets = [];
	const seen = new Set();

	for (const field of bidForm.fields || []) {
		const target = makeTargetFromField(bidForm, field);
		if (!target) continue;
		const id = `${target.key}:${target.row_index}:${target.cell_index}`;
		if (seen.has(id)) continue;
		seen.add(id);
		targets.push(target);
	}

	if (!targets.some((target) => target.key === 'bid_date')) {
		bidForm.table.rows.forEach((row, rowIndex) => {
			row.cells.forEach((cell, cellIndex) => {
				if (!/년\s*월\s*일/.test(cell.text || '')) return;
				const id = `bid_date:${rowIndex}:${cellIndex}`;
				if (seen.has(id)) return;
				seen.add(id);
				targets.push({
					key: 'bid_date',
					label: '입찰일자',
					kind: 'date',
					row_index: rowIndex,
					cell_index: cellIndex,
					current_text: cell.text || '',
					source_text: cell.text || ''
				});
			});
		});
	}

	return targets;
}

function makeTargetFromField(bidForm, field) {
	const rowIndex = Number(field?.row_index);
	const cellIndex = Number(field?.cell_index);
	const row = bidForm.table.rows[rowIndex];
	const cell = row?.cells?.[cellIndex];
	if (!row || !cell || !field?.key) return null;

	return {
		key: field.key,
		label: field.label || field.key,
		kind: field.kind || 'unknown',
		row_index: rowIndex,
		cell_index: cellIndex,
		current_text: cell.text || '',
		source_text: field.source_text || ''
	};
}

function buildSuggestedValues({ bid, targets, selectedResult }) {
	const amount = resolveBidAmount({ bid, selectedResult });
	const depositRate = resolveDepositRate(bid);
	const depositAmount = amount ? Math.ceil(amount * depositRate) : 0;
	const recipient = inferRecipient({ bid, targets });
	const todayIso = getKoreaTodayIso();
	const suggestions = {};

	for (const target of targets) {
		switch (target.key) {
			case 'participant_number':
				suggestions[target.key] = '';
				break;
			case 'bid_title':
				suggestions[target.key] = bid.announcement_title || '';
				break;
			case 'bid_amount':
				suggestions[target.key] = amount ? String(Math.round(amount)) : '';
				break;
			case 'bid_deposit':
				suggestions[target.key] = depositAmount ? String(Math.round(depositAmount)) : '';
				break;
			case 'bid_date':
				suggestions[target.key] = todayIso;
				break;
			case 'company_name':
				suggestions[target.key] = selectedResult?.company_name || '';
				break;
			case 'representative_name':
			case 'corporate_registration_number':
			case 'business_registration_number':
			case 'address_phone':
				suggestions[target.key] = '';
				break;
			case 'recipient':
				suggestions[target.key] = recipient;
				break;
			default:
				suggestions[target.key] = inferValueByKind({ target, bid, selectedResult, amount }) || '';
		}
	}

	return suggestions;
}

function inferValueByKind({ target, bid, selectedResult, amount }) {
	const key = target.key || '';
	if (/title|name/.test(key) && /입찰|공고/.test(target.label || '')) {
		return bid.announcement_title || '';
	}
	if (/amount|price|금액|가액/.test(`${key} ${target.label}`)) {
		return amount ? String(Math.round(amount)) : '';
	}
	if (/company|업체|상호/.test(`${key} ${target.label}`)) {
		return selectedResult?.company_name || '';
	}
	return '';
}

async function callOpenAIForBidFormFill({ bid, targets, suggestions, selectedResult }) {
	if (!env.OPENAI_API_KEY) {
		throw new Error('OPENAI_API_KEY가 설정되지 않았습니다.');
	}

	let model = env.OPENAI_BID_FORM_MODEL || env.OPENAI_ESTIMATE_MODEL || DEFAULT_MODEL;
	const fallbackModel =
		env.OPENAI_BID_FORM_FALLBACK_MODEL
		|| env.OPENAI_ESTIMATE_FALLBACK_MODEL
		|| env.OPENAI_VISION_FALLBACK_MODEL
		|| DEFAULT_FALLBACK_MODEL;

	let { response, body } = await postOpenAI({ model, bid, targets, suggestions, selectedResult });

	if (!response.ok && shouldRetryWithFallback(body, model, fallbackModel)) {
		model = fallbackModel;
		({ response, body } = await postOpenAI({ model, bid, targets, suggestions, selectedResult }));
	}

	if (!response.ok) {
		const message = body?.error?.message || `OpenAI API 오류 (${response.status})`;
		throw new Error(message);
	}

	const outputText = extractResponseText(body);
	if (!outputText) {
		throw new Error('AI 응답이 비어 있습니다.');
	}

	let parsed;
	try {
		parsed = JSON.parse(outputText);
	} catch {
		console.error('[generateBidFormFromBid] JSON 파싱 실패:', outputText);
		throw new Error('AI 응답을 파싱할 수 없습니다.');
	}

	return {
		field_values: Array.isArray(parsed?.field_values) ? parsed.field_values : [],
		warnings: Array.isArray(parsed?.warnings) ? parsed.warnings : [],
		confidence: typeof parsed?.confidence === 'number' ? parsed.confidence : 0,
		model
	};
}

async function postOpenAI({ model, bid, targets, suggestions, selectedResult }) {
	const prompt = buildBidFormFillPrompt({ bid, targets, suggestions, selectedResult });
	const response = await fetch('https://api.openai.com/v1/responses', {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${env.OPENAI_API_KEY}`,
			'Content-Type': 'application/json'
		},
		body: JSON.stringify({
			model,
			input: [
				{
					role: 'system',
					content:
						'당신은 한국 입찰서 양식에 들어갈 값을 입찰정보에서 판정하는 문서 작성 보조자입니다. HTML이나 표 구조를 만들지 말고, 제공된 필드 key별 값만 JSON으로 반환하세요. 근거 없는 사업자번호, 대표자, 주소는 절대 추측하지 마세요.'
				},
				{ role: 'user', content: [{ type: 'input_text', text: prompt }] }
			],
			text: {
				format: {
					type: 'json_schema',
					name: 'bid_form_fill_from_bid',
					strict: true,
					schema: FILL_SCHEMA
				}
			}
		})
	});
	const body = await response.json().catch(() => null);
	return { response, body };
}

export function buildBidFormFillPrompt({ bid, targets, suggestions, selectedResult }) {
	const allResults = (bid.bid_results || [])
		.slice()
		.sort((a, b) => (a.rank || 99) - (b.rank || 99))
		.map((result) => `- ${result.rank}순위: ${result.company_name || '(업체명 없음)'} / ${formatNumber(result.bid_amount)}원`)
		.join('\n');
	const items = Array.isArray(bid.items_info) ? bid.items_info : [];
	const itemsInfo = items.length
		? items.map((item, index) => {
			const type = item.weight_type === 'kg' ? `${item.weight_value}kg` : `${item.weight_value}인승`;
			const quantity = Number(item.quantity || 0);
			const unitPrice = Number(item.unit_price || 0);
			const amount = quantity * unitPrice;
			return `${index + 1}. ${type} / ${item.floors || 0}층 / ${quantity}대 / 단가 ${formatNumber(unitPrice)}원 / 금액 ${formatNumber(amount)}원`;
		}).join('\n')
		: '(없음)';
	const amount = resolveBidAmount({ bid, selectedResult });
	const recipient = inferRecipient({ bid, targets });
	const documentSummary = bid?.announcement_extract_json?.document?.summary || '';
	const depositText = bid?.announcement_extract_json?.document?.deposit || '';

	const targetLines = targets.map((target, index) => {
		const suggested = suggestions[target.key] || '';
		return `${index + 1}. key=${target.key} | label=${target.label} | kind=${target.kind} | 현재칸="${target.current_text || ''}" | 추천값="${suggested}"`;
	}).join('\n');

	const text = `아래 입찰정보를 바탕으로 입찰서 양식 필드에 들어갈 값을 정하세요.

[역할 제한]
- HTML, CSS, 표, 문장 구조를 생성하지 마세요.
- 제공된 key 목록 외의 새 필드를 만들지 마세요.
- "현재칸"의 라벨/서식 문구는 코드가 유지합니다. 당신은 값만 결정하세요.
- 사업자등록번호, 법인등록번호, 대표자명, 주소/전화번호처럼 입찰정보에 없는 값은 추측하지 말고 빈 문자열로 두세요.
- company_name은 선택된 순위의 업체명을 입찰자 후보로 사용할 수 있습니다. 실제 제출자 정보와 다를 수 있으면 warnings에 남기세요.
- 금액은 숫자만 반환하세요. 콤마, 원, 금/원정/￦ 표기는 코드가 처리합니다.
- 날짜는 YYYY-MM-DD로 반환하세요.

[입찰 기본 정보]
- 공고명: ${bid.announcement_title || ''}
- 단지명: ${bid.complex_name || ''}
- 지역: ${[bid.region_sido, bid.region_sigungu, bid.region_eupmyeondong].filter(Boolean).join(' ')}
- 매각 구분: ${bid.sale_type === 'full' ? '전체매각' : '부분매각'}
- 공고일: ${bid.announcement_date || ''}
- 입찰 마감일: ${bid.bid_deadline_date || ''}
- 공고 요약: ${documentSummary}
- 공고문 보증금 문구: ${depositText || '(없음)'}
- 수신처 후보: ${recipient || '(없음)'}

[물건 정보]
${itemsInfo}

[입찰/낙찰 결과]
${allResults || '(없음)'}
- 선택된 기준 순위: ${selectedResult ? `${selectedResult.rank}순위 / ${selectedResult.company_name} / ${formatNumber(selectedResult.bid_amount)}원` : '(없음)'}
- 입찰가액 후보: ${amount ? `${formatNumber(amount)}원` : '(없음)'}

[채울 필드]
${targetLines}

[반환 규칙]
- 추천값이 입찰정보와 맞으면 그대로 사용하세요.
- 정보가 부족한 필드는 value를 빈 문자열로 반환하세요.
- bid_deposit은 공고문 보증금 문구가 명확하지 않으면 입찰가액의 5%를 사용하세요.
- recipient는 현재칸에 이미 "귀중" 수신처가 있으면 그 값을 보존하세요.

JSON Schema strict 모드로 응답:
{ "field_values": [{ "key": "bid_amount", "value": "1230000", "rationale": "..." }], "warnings": [], "confidence": 0.0-1.0 }`;

	return text.length > PROMPT_LIMIT ? `${text.slice(0, PROMPT_LIMIT)}\n...(이하 생략)` : text;
}

function mergeAiValuesWithSuggestions({ aiResult, suggestions, targets }) {
	const targetKeys = new Set(targets.map((target) => target.key));
	const values = {};

	for (const item of aiResult.field_values || []) {
		const key = String(item?.key || '').trim();
		if (!targetKeys.has(key)) continue;
		const value = String(item?.value ?? '').trim();
		if (!value) continue;
		values[key] = {
			value,
			source: 'ai',
			rationale: String(item?.rationale || '').trim()
		};
	}

	for (const target of targets) {
		if (values[target.key]) continue;
		const suggested = String(suggestions[target.key] ?? '').trim();
		if (!suggested) continue;
		values[target.key] = {
			value: suggested,
			source: 'system',
			rationale: '입찰정보에서 명확하게 산출 가능한 기본값'
		};
	}

	return values;
}

export function applyValuesToBidForm(bidFormInput, valuesByKey, targetsInput = null) {
	const bidForm = normalizeBidFormExtraction(bidFormInput);
	const filled = JSON.parse(JSON.stringify(bidForm));
	const targets = targetsInput || collectBidFormTargets(filled);

	for (const target of targets) {
		const mapped = valuesByKey?.[target.key];
		const rawValue = mapped?.value ?? mapped;
		if (rawValue == null || String(rawValue).trim() === '') continue;

		const row = filled.table.rows[target.row_index];
		const cell = row?.cells?.[target.cell_index];
		if (!cell) continue;

		cell.text = formatGeneratedCellText(target, rawValue);
	}

	return normalizeBidFormExtraction(filled);
}

function formatGeneratedCellText(target, value) {
	const text = String(value ?? '').trim();
	const current = String(target.current_text || '');
	if (!text) return current;

	if (target.key === 'bid_date' || target.kind === 'date') {
		const formattedDate = formatDateForBidForm(text);
		if (/년\s*월\s*일/.test(current)) {
			return current.replace(/(?:\d{4}\s*)?년\s*(?:\d{1,2}\s*)?월\s*(?:\d{1,2}\s*)?일/, formattedDate);
		}
		return formattedDate;
	}

	if (target.kind === 'currency' || /amount|price|deposit|금액|가액|보증금/.test(`${target.key} ${target.label}`)) {
		return formatCurrencyForBidForm(text);
	}

	if ((/representative|agent|signature/.test(target.key) || target.kind === 'signature') && /\(인\)/.test(current)) {
		return `${text}                         (인)`;
	}

	if (target.key === 'recipient') {
		return /귀중/.test(text) ? text : `${text} 귀중`;
	}

	return text;
}

function buildMissingInfoWarnings({ targets, finalValues, selectedResult }) {
	const warnings = [];
	const targetKeys = new Set(targets.map((target) => target.key));

	if (targetKeys.has('company_name') && selectedResult?.company_name) {
		warnings.push('상호(성명)는 선택된 입찰/낙찰 결과 업체명을 기준으로 채웠습니다. 실제 입찰자 정보와 다르면 수정이 필요합니다.');
	}

	const missingLabels = targets
		.filter((target) => ['representative_name', 'corporate_registration_number', 'business_registration_number', 'address_phone'].includes(target.key))
		.filter((target) => !finalValues[target.key]?.value)
		.map((target) => target.label);

	if (missingLabels.length > 0) {
		warnings.push(`입찰정보에 없는 업체 세부정보는 빈칸으로 두었습니다: ${missingLabels.join(', ')}`);
	}

	if (targetKeys.has('bid_amount') && !finalValues.bid_amount?.value) {
		warnings.push('입찰가액을 산정할 낙찰금액 또는 물건 단가 정보가 없습니다.');
	}

	return warnings;
}

function selectBidResult(bid, winningRank) {
	const results = Array.isArray(bid?.bid_results) ? bid.bid_results : [];
	if (results.length === 0) return null;
	const rank = Number(winningRank);
	return results.find((result) => Number(result.rank) === rank)
		|| results.slice().sort((a, b) => (a.rank || 99) - (b.rank || 99))[0]
		|| null;
}

function resolveBidAmount({ bid, selectedResult }) {
	const selectedAmount = Number(selectedResult?.bid_amount);
	if (Number.isFinite(selectedAmount) && selectedAmount > 0) return selectedAmount;

	const items = Array.isArray(bid?.items_info) ? bid.items_info : [];
	const total = items.reduce((sum, item) => {
		const quantity = Number(item.quantity || 0);
		const unitPrice = Number(item.unit_price || 0);
		return sum + quantity * unitPrice;
	}, 0);
	return total > 0 ? total : 0;
}

function resolveDepositRate(bid) {
	const text = [
		bid?.announcement_extract_json?.document?.deposit,
		bid?.announcement_content
	].filter(Boolean).join('\n');
	const percentMatch = text.match(/(\d+(?:\.\d+)?)\s*%/);
	if (percentMatch) {
		const percent = Number(percentMatch[1]);
		if (Number.isFinite(percent) && percent > 0 && percent <= 100) return percent / 100;
	}
	const fractionMatch = text.match(/100\s*분의\s*(\d+(?:\.\d+)?)/);
	if (fractionMatch) {
		const percent = Number(fractionMatch[1]);
		if (Number.isFinite(percent) && percent > 0 && percent <= 100) return percent / 100;
	}
	return 0.05;
}

function inferRecipient({ bid, targets }) {
	const currentRecipient = targets
		.find((target) => target.key === 'recipient' && /귀중/.test(target.current_text || ''))
		?.current_text;
	if (currentRecipient) return currentRecipient;
	if (bid?.complex_name) return `${bid.complex_name} 관리사무소 귀중`;
	return '';
}

function getKoreaTodayIso() {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Asia/Seoul',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(new Date());
	const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
	return `${map.year}-${map.month}-${map.day}`;
}

function formatDateForBidForm(value) {
	const text = String(value || '').trim();
	const match = text.match(/(\d{4})[-.년/\s]+(\d{1,2})[-.월/\s]+(\d{1,2})/);
	if (!match) return text;
	const [, year, month, day] = match;
	return `${year}년 ${Number(month)}월 ${Number(day)}일`;
}

function formatCurrencyForBidForm(value) {
	const number = parseKrwNumber(value);
	if (!number) return String(value || '').trim();
	return `금 ${numberToKoreanAmount(number)} 원정 (￦ ${formatNumber(number)} )`;
}

function parseKrwNumber(value) {
	const text = String(value || '').replace(/[^\d.-]/g, '');
	const number = Number(text);
	if (!Number.isFinite(number) || number <= 0) return 0;
	return Math.round(number);
}

function numberToKoreanAmount(value) {
	const number = Math.round(Number(value) || 0);
	if (number === 0) return '영';

	const digits = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
	const smallUnits = ['', '십', '백', '천'];
	const bigUnits = ['', '만', '억', '조', '경'];
	const groups = [];
	let rest = number;
	while (rest > 0) {
		groups.push(rest % 10000);
		rest = Math.floor(rest / 10000);
	}

	const groupText = (group) => {
		let result = '';
		const chars = String(group).padStart(4, '0').split('').map(Number);
		chars.forEach((digit, index) => {
			if (!digit) return;
			const unitIndex = 3 - index;
			result += `${digit === 1 && unitIndex > 0 ? '' : digits[digit]}${smallUnits[unitIndex]}`;
		});
		return result;
	};

	return groups
		.map((group, index) => group ? `${groupText(group)}${bigUnits[index]}` : '')
		.reverse()
		.filter(Boolean)
		.join(' ');
}

function formatNumber(value) {
	const number = Number(value);
	if (!Number.isFinite(number)) return '';
	return new Intl.NumberFormat('ko-KR').format(Math.round(number));
}

function extractResponseText(body) {
	if (typeof body?.output_text === 'string') return body.output_text.trim();
	return (body?.output || [])
		.flatMap((item) => item.content || [])
		.map((content) => content.text || content.output_text || '')
		.join('')
		.trim();
}

function shouldRetryWithFallback(body, model, fallbackModel) {
	if (!fallbackModel || model === fallbackModel) return false;
	const message = body?.error?.message || '';
	const code = body?.error?.code || '';
	return (
		code === 'model_not_found' ||
		/does not exist|do not have access|model.*not.*found/i.test(message)
	);
}
