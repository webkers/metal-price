/**
 * 입찰 정보 + 산출 내역서 템플릿을 결합해 변수가 채워진 HTML을 생성한다.
 *
 * 흐름:
 * 1. 템플릿 HTML에서 토큰 추출
 * 2. 변수를 두 그룹으로 분리:
 *    A. template_defaults에 값이 있는 변수 → 그 값 그대로 사용 (AI 호출 안 함)
 *    B. 값이 없는 변수 → AI(gpt-5.5)에 입찰 정보로 채우라고 요청
 * 3. 최종 매핑 = defaults(A) + AI(B). 충돌 시 defaults 무조건 승리
 * 4. cheerio로 .template-token을 텍스트로 치환
 */

import { env } from '$env/dynamic/private';
import * as cheerio from 'cheerio';
import { extractTemplateTokens } from '$lib/server/estimateStatementAnalysis.js';

const DEFAULT_MODEL = 'gpt-5.5';
const DEFAULT_FALLBACK_MODEL = 'gpt-4.1-mini';
const PROMPT_LIMIT = 60000;

const FILL_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: ['filled_variables', 'warnings', 'confidence'],
	properties: {
		filled_variables: {
			type: 'array',
			items: {
				type: 'object',
				additionalProperties: false,
				required: ['bind', 'value', 'rationale'],
				properties: {
					bind: { type: 'string' },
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
 * 메인 진입점.
 * @param {object} args
 * @param {object} args.bid - elevator_bids 한 행 (+ bid_results)
 * @param {object} args.template - estimate_statements 한 행
 * @returns {Promise<{html, variables_used, warnings, model_used, ai_used}>}
 */
export async function generateEstimateFromBid({ bid, template }) {
	if (!template?.extracted_html) {
		throw new Error('템플릿에 분석된 HTML이 없습니다.');
	}

	// ★ 입찰 items_info 개수에 맞춰 line_items 행 수 동적 조정
	const itemsCount = Array.isArray(bid.items_info) ? bid.items_info.length : 0;
	let adjustedHtml = itemsCount > 0
		? adjustLineItemRows(template.extracted_html, itemsCount)
		: template.extracted_html;

	// ★ 컬럼 너비를 명시한 <colgroup> 자동 삽입 — table-layout: fixed의 첫 행 colspan 문제 회피
	adjustedHtml = injectColgroupForLineItemTables(adjustedHtml);

	const tokens = extractTemplateTokens(adjustedHtml);
	const defaults = template.template_defaults && typeof template.template_defaults === 'object'
		? template.template_defaults
		: {};

	// 그룹 분리
	const hasFixedValue = (bind) => {
		const v = defaults[bind];
		return v != null && String(v).trim() !== '';
	};
	const tokensWithDefault = tokens.filter((t) => hasFixedValue(t.bind));
	const tokensNeedingAi = tokens.filter((t) => !hasFixedValue(t.bind));

	let aiResult = { filled_variables: [], warnings: [], model: null };
	if (tokensNeedingAi.length > 0) {
		aiResult = await callOpenAIForEstimateFill({
			bid,
			tokensToFill: tokensNeedingAi,
			fixedContext: tokensWithDefault.map((t) => ({
				bind: t.bind,
				label: t.label,
				fixed_value: defaults[t.bind]
			}))
		});
	}

	// 최종 매핑: AI 결과 위에 defaults를 무조건 덮어씀
	const finalValues = {};
	(aiResult.filled_variables || []).forEach(({ bind, value }) => {
		if (typeof bind !== 'string' || !bind) return;
		finalValues[bind] = { value: String(value ?? ''), source: 'ai' };
	});
	Object.entries(defaults).forEach(([bind, value]) => {
		if (value == null) return;
		const strVal = String(value);
		if (strVal.trim() === '') return;
		finalValues[bind] = { value: strVal, source: 'default' };
	});

	// HTML 치환 (행 수가 조정된 HTML 사용)
	const valuesForReplace = Object.fromEntries(
		Object.entries(finalValues).map(([k, v]) => [k, v.value])
	);
	const html = applyValuesToHtml(adjustedHtml, valuesForReplace);

	return {
		html,
		variables_used: finalValues,
		warnings: aiResult.warnings || [],
		model_used: aiResult.model,
		ai_used: tokensNeedingAi.length > 0,
		token_count: tokens.length,
		items_count: itemsCount,
		row_count_adjusted: itemsCount > 0 && adjustedHtml !== template.extracted_html
	};
}

/**
 * 템플릿 HTML 안의 line_items[N] 행 수를 targetCount에 맞춰 조정한다.
 * - 부족하면 마지막 행 복제 (인덱스 자동 증가)
 * - 많으면 마지막 행부터 제거
 * - 모든 행의 인덱스를 0부터 sequential로 재작성하여 AI 입력의 정합성 보장
 */
export function adjustLineItemRows(html, targetCount) {
	if (!html) return html;
	if (!Number.isFinite(targetCount) || targetCount < 0) return html;

	let $;
	try {
		$ = cheerio.load(`<div id="__r">${html}</div>`, { decodeEntities: false });
	} catch (err) {
		console.warn('[adjustLineItemRows] cheerio parse failed:', err?.message);
		return html;
	}

	// 1) line_items 토큰을 포함한 <tr> 식별
	const lineItemRows = [];
	$('#__r tr').each((_, tr) => {
		const $tr = $(tr);
		let hasLineItem = false;
		$tr.find('[data-template-bind]').each((_, el) => {
			const bind = $(el).attr('data-template-bind') || '';
			if (/^line_items\[\d+\]/.test(bind)) {
				hasLineItem = true;
				return false; // each 중단
			}
		});
		if (hasLineItem) {
			lineItemRows.push($tr);
		}
	});

	if (lineItemRows.length === 0) return html;

	const currentCount = lineItemRows.length;
	const diff = targetCount - currentCount;

	// 2) 행 추가 (마지막 행 복제)
	if (targetCount > currentCount) {
		const $lastRow = lineItemRows[currentCount - 1];
		let $insertAfter = $lastRow;
		for (let i = 0; i < targetCount - currentCount; i++) {
			const $clone = $lastRow.clone();
			$insertAfter.after($clone);
			$insertAfter = $clone;
			lineItemRows.push($clone);
		}
	}
	// 3) 행 제거 (DOM 마지막 line_items 행부터)
	else if (targetCount < currentCount) {
		for (let i = targetCount; i < currentCount; i++) {
			lineItemRows[i].remove();
		}
		lineItemRows.length = targetCount;
	}

	// ★ 3.5) line_items 행 수가 변하면 rowspan 셀들도 함께 조정
	// (예: 좌측 "구분" 컬럼의 rowspan="7" 셀이 line_items 1개 추가 시 rowspan="8"이 되어야
	//  합계행까지 자기 영역으로 포함하고 합계금액 cell이 올바른 컬럼에 위치함)
	if (diff !== 0) {
		// 첫 번째 line_items 행 이전에 시작하는 rowspan 셀을 찾아 조정
		// (즉 line_items 영역을 통과하는 rowspan)
		const $firstLineItem = lineItemRows[0] || null;
		if ($firstLineItem) {
			// $firstLineItem의 모든 이전 형제(tr)들을 검사
			let $cur = $firstLineItem.prev();
			while ($cur.length > 0) {
				$cur.find('[rowspan]').each((_, el) => {
					const $el = $(el);
					const oldRowspan = parseInt($el.attr('rowspan') || '1', 10);
					if (oldRowspan > 1) {
						const newRowspan = Math.max(1, oldRowspan + diff);
						$el.attr('rowspan', String(newRowspan));
					}
				});
				$cur = $cur.prev();
			}
		}
	}

	// 4) 모든 행의 인덱스를 0부터 sequential로 재작성
	lineItemRows.forEach(($tr, newIdx) => {
		// td/th의 data-bind 갱신
		$tr.find('[data-bind]').each((_, el) => {
			const $el = $(el);
			const bind = $el.attr('data-bind') || '';
			if (/^line_items\[\d+\]/.test(bind)) {
				$el.attr('data-bind', bind.replace(/^line_items\[\d+\]/, `line_items[${newIdx}]`));
			}
		});
		// span.template-token의 data-template-bind/title/text/original-value 갱신
		$tr.find('.template-token[data-template-bind]').each((_, el) => {
			const $el = $(el);
			const bind = $el.attr('data-template-bind') || '';
			if (/^line_items\[\d+\]/.test(bind)) {
				const newBind = bind.replace(/^line_items\[\d+\]/, `line_items[${newIdx}]`);
				$el.attr('data-template-bind', newBind);
				$el.attr('title', newBind);
				// 새로 복제된 행의 경우 원본 값을 비움
				$el.attr('data-original-value', '');
				// "{{ 단가#3 }}" 형태의 텍스트에서 #N → #(newIdx+1)
				const text = $el.text() || '';
				$el.text(text.replace(/#\d+/, `#${newIdx + 1}`));
			}
		});
	});

	return $('#__r').html() || html;
}

/**
 * line_items 토큰을 가진 table에 <colgroup>을 자동 삽입한다.
 *
 * 배경: AI가 만든 산출 내역 표는 보통 첫 행이 `<td colspan="4">입찰 내용 상세</td>`
 * 같은 단일 셀로 시작한다. 이 경우 `table-layout: fixed`가 컬럼 너비를 제대로
 * 결정하지 못해(첫 행에 정상적인 N개 컬럼이 없으므로) 합계행의 amount 셀이
 * 0폭으로 압축되는 문제가 발생.
 *
 * 해결: line_items 행의 셀 수를 기반으로 명시적 너비를 가진 <colgroup>을 추가.
 * fixed-layout은 colgroup을 우선 사용하므로 첫 행의 colspan을 무시하고 정상 작동.
 *
 * 멱등성: 이미 colgroup이 있으면 건너뜀.
 */
export function injectColgroupForLineItemTables(html) {
	if (!html) return html;
	let $;
	try {
		$ = cheerio.load(`<div id="__r">${html}</div>`, { decodeEntities: false });
	} catch (err) {
		console.warn('[injectColgroupForLineItemTables] parse failed:', err?.message);
		return html;
	}

	$('#__r table').each((_, tableEl) => {
		const $table = $(tableEl);
		// line_items 토큰을 포함한 table만 대상
		const hasLineItems = $table.find('[data-template-bind^="line_items["]').length > 0;
		if (!hasLineItems) return;
		// 이미 colgroup이 있으면 skip (멱등성)
		if ($table.find('> colgroup').length > 0) return;

		// line_items 데이터 행의 셀 수 파악 (가장 신뢰할 수 있는 컬럼 수 기준)
		let cellCount = 0;
		$table.find('tr').each((_, tr) => {
			const $tr = $(tr);
			if ($tr.find('[data-template-bind^="line_items["]').length > 0) {
				cellCount = $tr.find('td, th').length;
				return false; // each 중단
			}
		});
		if (cellCount === 0) return;

		const widths = computeColumnWidths(cellCount);
		const cols = widths.map((w) => `<col style="width:${w}%">`).join('');
		$table.prepend(`<colgroup>${cols}</colgroup>`);
	});

	return $('#__r').html() || html;
}

/**
 * line_items 행의 셀 수에 따른 권장 컬럼 너비.
 * 한국어 산출 내역서 일반 패턴 기준 추정 비율.
 */
function computeColumnWidths(n) {
	const presets = {
		3: [50, 20, 30], // 항목 / 수량 / 산출금액
		4: [36, 22, 14, 28], // 항목 / 단가 / 수량 / 산출금액
		5: [22, 22, 18, 12, 26] // 분류 / 항목 / 단가 / 수량 / 산출금액
	};
	if (presets[n]) return presets[n];
	// 그 외: 균등 분배
	const w = Math.round((100 / n) * 100) / 100;
	return Array(n).fill(w);
}

/**
 * cheerio로 .template-token을 텍스트 노드로 치환.
 * 매핑에 없거나 빈 값은 토큰 그대로 유지.
 * 금액 필드는 자동으로 한국 원화 포맷팅 (1,000단위 콤마 + "원").
 */
export function applyValuesToHtml(html, valuesByBind) {
	if (!html) return '';
	let $;
	try {
		$ = cheerio.load(`<div id="__r">${html}</div>`, { decodeEntities: false });
	} catch (err) {
		console.warn('[generateEstimateFromBid] cheerio parse failed:', err?.message);
		return html;
	}

	$('#__r .template-token').each((_, el) => {
		const $el = $(el);
		const bind = $el.attr('data-template-bind') || '';
		if (!bind) return;
		const val = valuesByBind?.[bind];
		if (val == null || String(val).trim() === '') return; // 빈 값이면 토큰 유지
		const display = formatValueForDisplay(bind, val);
		// 금액 필드는 nowrap span으로 감싸 "X원"이 두 줄로 깨지지 않게 함
		// (한글 vs 라틴 경계에서 word-break: keep-all가 줄바꿈을 허용하기 때문)
		if (isMonetaryBind(bind)) {
			$el.replaceWith(wrapMonetaryWithNowrap(display));
		} else {
			$el.replaceWith(escapeHtml(display));
		}
	});

	return $('#__r').html() || html;
}

/**
 * 금액 텍스트를 nowrap span으로 감싸 "X원" 단위는 항상 한 줄로 유지.
 * "X원 (VAT 별도)" 같은 경우 첫 공백 기준으로 분리해 두 개의 nowrap span으로 만듦
 * → 셀이 좁으면 그 사이에서 줄바꿈 허용.
 */
function wrapMonetaryWithNowrap(formatted) {
	if (!formatted) return '';
	const text = String(formatted);
	// "X원" 다음의 첫 공백을 기준으로 메인 + 부가 텍스트 분리
	const m = text.match(/^(.+?원)\s+(.+)$/);
	if (m) {
		const [, money, suffix] = m;
		return `<span style="white-space:nowrap">${escapeHtml(money)}</span> <span style="white-space:nowrap">${escapeHtml(suffix)}</span>`;
	}
	return `<span style="white-space:nowrap">${escapeHtml(text)}</span>`;
}

/**
 * bind 경로에 따라 원화 포맷 적용 여부를 결정.
 * line_items[N].unit_price, .amount / extracted_fields.*_amount, *_price, deposit, cost 등
 */
function isMonetaryBind(bind) {
	if (!bind || typeof bind !== 'string') return false;
	const lastSegment = bind.split('.').pop().toLowerCase();
	const exact = new Set([
		'amount',
		'unit_price',
		'price',
		'total_amount',
		'supply_amount',
		'vat_amount',
		'deposit',
		'cost',
		'fee',
		'subtotal',
		'sum'
	]);
	if (exact.has(lastSegment)) return true;
	return /(_amount|_price|_cost|_fee|_payment|_deposit|_total|_sum)$/.test(lastSegment);
}

/**
 * 원화용 포맷팅. 이미 콤마/원이 있는 값은 보존.
 */
function formatKrwForDisplay(value) {
	if (value == null) return '';
	const str = String(value).trim();
	if (str === '') return '';
	// 이미 콤마/원/통화기호가 들어있으면 그대로 사용
	if (/[원,₩]/.test(str)) return str;
	// 순수 숫자(소수점/음수 포함)만 변환
	if (!/^-?\d+(\.\d+)?$/.test(str)) return str;
	const num = Number(str);
	if (!Number.isFinite(num)) return str;
	const formatted = new Intl.NumberFormat('ko-KR').format(Math.round(num));
	return `${formatted}원`;
}

/**
 * 최종 합계금액(total_amount)에 해당하는 bind 식별.
 * 표준 `extracted_fields.total_amount` 외에 사용자 정의 변수가 _total_amount/_grand_total로 끝나는 경우도 포함.
 */
function isFinalTotalBind(bind) {
	if (!bind || typeof bind !== 'string') return false;
	const last = bind.split('.').pop().toLowerCase();
	return last === 'total_amount' || /(_grand_total|_final_total|_final_amount)$/.test(last);
}

function formatValueForDisplay(bind, value) {
	if (!isMonetaryBind(bind)) return String(value ?? '');

	const formatted = formatKrwForDisplay(value);
	if (!formatted) return '';

	// 최종 합계금액에는 자동으로 "(VAT 별도)" 부가
	// 단, 원본 값에 이미 VAT/부가세/별도/포함 표기가 있으면 그대로 사용
	if (isFinalTotalBind(bind) && !/VAT|부가세|별도|포함/i.test(String(value))) {
		return `${formatted} (VAT 별도)`;
	}
	return formatted;
}

async function callOpenAIForEstimateFill({ bid, tokensToFill, fixedContext }) {
	if (!env.OPENAI_API_KEY) {
		throw new Error('OPENAI_API_KEY가 설정되지 않았습니다.');
	}

	let model = env.OPENAI_ESTIMATE_MODEL || DEFAULT_MODEL;
	const fallbackModel =
		env.OPENAI_ESTIMATE_FALLBACK_MODEL || env.OPENAI_VISION_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL;

	let { response, body } = await postOpenAI({ model, bid, tokensToFill, fixedContext });

	if (!response.ok && shouldRetryWithFallback(body, model, fallbackModel)) {
		model = fallbackModel;
		({ response, body } = await postOpenAI({ model, bid, tokensToFill, fixedContext }));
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
		console.error('[generateEstimateFromBid] JSON 파싱 실패:', outputText);
		throw new Error('AI 응답을 파싱할 수 없습니다.');
	}

	return {
		filled_variables: Array.isArray(parsed?.filled_variables) ? parsed.filled_variables : [],
		warnings: Array.isArray(parsed?.warnings) ? parsed.warnings : [],
		confidence: typeof parsed?.confidence === 'number' ? parsed.confidence : 0,
		model
	};
}

async function postOpenAI({ model, bid, tokensToFill, fixedContext }) {
	const prompt = buildEstimateFillPrompt({ bid, tokensToFill, fixedContext });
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
						'당신은 한국 건설/철거/제조 업계의 입찰 정보를 받아 산출 내역서 템플릿의 변수 중 사용자가 고정값을 지정하지 않은 항목을 채우는 전문가입니다. 정확하지 않은 값은 추측하지 말고 빈 문자열로 두고 warnings에 사유를 적으세요.'
				},
				{ role: 'user', content: [{ type: 'input_text', text: prompt }] }
			],
			text: {
				format: {
					type: 'json_schema',
					name: 'estimate_fill_from_bid',
					strict: true,
					schema: FILL_SCHEMA
				}
			}
		})
	});
	const body = await response.json().catch(() => null);
	return { response, body };
}

export function buildEstimateFillPrompt({ bid, tokensToFill, fixedContext }) {
	// 입찰 데이터 요약
	const top = (bid.bid_results || []).find((r) => r.rank === 1) || (bid.bid_results || [])[0] || null;
	const allResults = (bid.bid_results || [])
		.slice()
		.sort((a, b) => (a.rank || 99) - (b.rank || 99))
		.map((r) => `- ${r.rank}순위: ${r.company_name || '(미상)'} / ${formatNumber(r.bid_amount)}원`)
		.join('\n');

	const itemsArr = Array.isArray(bid.items_info) ? bid.items_info : [];
	const itemsInfo = itemsArr.length
		? itemsArr
				.map((item, idx) => {
					const wt = item.weight_type === 'kg' ? `${item.weight_value}kg` : `${item.weight_value}인승`;
					const qty = parseInt(item.quantity) || 0;
					const price = parseFloat(item.unit_price) || 0;
					const amount = qty * price;
					const priceText = price > 0 ? ` / 단가 ${formatNumber(price)}원` : '';
					const amountText = amount > 0 ? ` / 금액 ${formatNumber(amount)}원` : '';
					return `  ${idx + 1}. ${wt} / ${item.floors}층 / ${qty}대${priceText}${amountText}`;
				})
				.join('\n')
		: '(없음)';

	const itemsTotalAmount = itemsArr.reduce((sum, it) => {
		const q = parseInt(it.quantity) || 0;
		const p = parseFloat(it.unit_price) || 0;
		return sum + q * p;
	}, 0);

	const summary = bid?.announcement_extract_json?.document?.summary || '';

	const fixedSection =
		fixedContext.length > 0
			? `[★ 사용자가 이미 고정한 변수 — 참고만 (절대 채우지 마세요)]\n이 변수들은 사용자가 미리 지정한 값으로 자동 채워집니다. 컨텍스트로만 활용하세요:\n` +
				fixedContext
					.map((v) => `- bind: ${v.bind} | label: ${v.label} | 고정값: "${v.fixed_value}"`)
					.join('\n')
			: '';

	const fillSection =
		`[★ 채워야 할 변수 — 입찰 정보에서 추론하세요]\n각 변수에 대해 입찰 정보에서 적합한 값을 추론하세요. 정보가 없거나 모호하면 빈 문자열로 두고 warnings에 사유를 기록하세요.\n\n채울 변수 목록:\n` +
		tokensToFill
			.map((t, idx) => `${idx + 1}. bind: ${t.bind} | label: ${t.label} | 원본 예시: "${t.originalValue || '(없음)'}"`)
			.join('\n');

	const text = `당신은 입찰 정보를 받아 산출 내역서 템플릿 중 "사용자가 고정값을 지정하지 않은 변수"만 채우는 전문가입니다.

[★ 역할 한정 — 절대 금지 사항]
당신의 역할은 오직 데이터를 분석해 변수에 들어갈 값을 결정하는 것뿐입니다.
다음을 절대 하지 마세요:
- HTML 구조 변경 (행/열 추가·삭제, 셀 병합/분리, 새 표 생성)
- 문서 제목, 양식의 헤더 텍스트, 좌측 라벨, 단위 표기 변경
- 양식에 없는 새 텍스트·주석·설명·머리말·꼬리말 추가
- 변수 외 일반 텍스트(고정 양식 텍스트) 수정
- 셀 위치 이동, 정렬 방식 변경, 글꼴/색상 변경
- 단가가 0이거나 정보가 부족하다고 임의로 항목을 합치거나 분할
- 출력 양식의 컬럼 이름(항목/단가/수량/산출금액 등) 변경

★ 양식의 모든 시각적 구조와 라벨은 코드가 그대로 유지합니다.
★ 당신은 HTML을 절대 생성하지 않습니다. 오직 filled_variables 배열의 {bind, value, rationale} JSON만 반환합니다.
★ 양식에 정의된 변수의 개수가 입찰 항목 수와 다를 수 있지만, 코드가 자동으로 행 수를 조정하므로 신경 쓰지 마세요.
★ 어떤 경우에도 "(VAT 별도)", "원" 같은 단위/통화 표기는 직접 추가하지 마세요. 코드가 자동으로 처리합니다 (숫자만 반환).

[입찰 정보]
- 공고명: ${bid.announcement_title || ''}
- 단지명: ${bid.complex_name || ''}
- 지역: ${[bid.region_sido, bid.region_sigungu, bid.region_eupmyeondong].filter(Boolean).join(' ')}
- 매각 구분: ${bid.sale_type || ''}
- 공고일: ${bid.announcement_date || ''}
- 입찰 마감일: ${bid.bid_deadline_date || ''}
- 상태: ${bid.status || ''}
- 공고 요약: ${summary}

물건 정보 (★ 산출 내역서 line_items 채우기의 1차 데이터 소스):
${itemsInfo}
- 물건 합계 금액(대수×단가): ${formatNumber(itemsTotalAmount)}원

낙찰 정보:
${allResults || '(없음)'}
- 1순위(핵심): ${top ? `${top.company_name} / ${formatNumber(top.bid_amount)}원` : '(없음)'}

${fixedSection}

${fillSection}

[규칙]
- 숫자 필드(단가/수량/금액)는 숫자만 (콤마/원 표기 없이, 예: 21994000)
- 날짜는 YYYY-MM-DD
- 업체명은 1순위 낙찰업체 사용
- ★ 산출 항목 매핑 (line_items[N].* 변수의 N은 위 "물건 정보" 목록의 순서와 1:1 대응):
  · line_items[N].quantity = 물건정보 N+1번째의 "대수"
  · line_items[N].unit_price = 물건정보 N+1번째의 "단가"
  · line_items[N].amount = 물건정보 N+1번째의 "대수 × 단가" (이미 위에 계산됨)
  · line_items[N].name / spec — 물건정보의 무게/층수 정보 활용 (예: "8인승 24층")
- 합계 금액(extracted_fields.total_amount) — 우선순위:
  1) 물건 합계 금액(대수×단가)이 0보다 크면 그 값을 사용
  2) 그렇지 않으면 1순위 낙찰가 사용
- 공급가액(supply_amount) / 부가세(vat_amount) 표기:
  · 합계가 VAT 포함이면 supply = 합계 / 1.1, vat = 합계 - supply
  · 별도 표기가 없으면 supply = 합계, vat = 0
- 단가가 0인 물건정보 항목은 line_items에서 빈 문자열로 두지 말고 0이라도 채우세요 (양식 일관성)
- 모호한 값은 빈 문자열 + warnings에 사유 기록
- 고정값 그룹의 변수는 절대 filled_variables에 포함하지 마세요

JSON Schema strict 모드로 응답:
{ filled_variables: [{bind, value, rationale}], warnings: [], confidence: 0.0-1.0 }`;

	return text.length > PROMPT_LIMIT ? text.slice(0, PROMPT_LIMIT) + '\n...(이하 생략)' : text;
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

function formatNumber(value) {
	if (!Number.isFinite(Number(value))) return '';
	return new Intl.NumberFormat('ko-KR').format(Number(value));
}

function escapeHtml(value) {
	return String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}
