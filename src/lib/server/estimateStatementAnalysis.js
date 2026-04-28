import { env } from '$env/dynamic/private';
import { extractTextFromFile } from '$lib/server/documentParser.js';
import * as cheerio from 'cheerio';

export const ESTIMATE_STATEMENT_SCHEMA_VERSION = 2;
export const SUPPORTED_ESTIMATE_EXTENSIONS = ['pdf', 'xlsx', 'xls'];
export const MAX_ESTIMATE_FILE_SIZE = 10 * 1024 * 1024;

const DEFAULT_MODEL = 'gpt-5.5';
const DEFAULT_FALLBACK_MODEL = 'gpt-4.1-mini';
const TEXT_TRUNCATE_LIMIT = 120000;

const MIME_TYPES = {
	pdf: 'application/pdf',
	xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
	xls: 'application/vnd.ms-excel'
};

// 공통 line_items 항목 정의 (XLSX/PDF 공통, 좌표는 XLSX에서만 활용)
const LINE_ITEM_PROPERTIES = {
	category: { type: 'string' },
	name: { type: 'string' },
	spec: { type: 'string' },
	unit: { type: 'string' },
	quantity: { type: 'number' },
	unit_price: { type: 'number' },
	amount: { type: 'number' },
	note: { type: 'string' },
	cells: {
		type: 'object',
		additionalProperties: false,
		required: ['sheet', 'name', 'quantity', 'unit_price', 'amount'],
		properties: {
			sheet: { type: 'string' },
			name: { type: ['object', 'null'], additionalProperties: false, required: ['row', 'col'], properties: { row: { type: 'integer' }, col: { type: 'integer' } } },
			quantity: { type: ['object', 'null'], additionalProperties: false, required: ['row', 'col'], properties: { row: { type: 'integer' }, col: { type: 'integer' } } },
			unit_price: { type: ['object', 'null'], additionalProperties: false, required: ['row', 'col'], properties: { row: { type: 'integer' }, col: { type: 'integer' } } },
			amount: { type: ['object', 'null'], additionalProperties: false, required: ['row', 'col'], properties: { row: { type: 'integer' }, col: { type: 'integer' } } }
		}
	}
};

const CELL_LOCATION_FIELDS = [
	'document_title',
	'document_date',
	'company_name',
	'recipient_name',
	'project_name',
	'project_location',
	'supply_amount',
	'vat_amount',
	'total_amount'
];

const CELL_LOCATIONS_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: CELL_LOCATION_FIELDS,
	properties: Object.fromEntries(
		CELL_LOCATION_FIELDS.map((f) => [
			f,
			{
				type: ['object', 'null'],
				additionalProperties: false,
				required: ['sheet', 'row', 'col'],
				properties: {
					sheet: { type: 'string' },
					row: { type: 'integer' },
					col: { type: 'integer' }
				}
			}
		])
	)
};

// 표준 필드에 없지만 입찰별로 변할 수 있는 모든 셀(대표자, 단지명, 보증금 등) 자유 형식
const VARIABLES_SCHEMA = {
	type: 'array',
	items: {
		type: 'object',
		additionalProperties: false,
		required: ['key', 'label', 'value', 'sheet', 'row', 'col'],
		properties: {
			key: { type: 'string' }, // snake_case 영문 식별자 (예: representative_name)
			label: { type: 'string' }, // 한국어 짧은 라벨 (예: 대표자)
			value: { type: 'string' }, // 현재 셀에 적힌 값
			sheet: { type: ['string', 'null'] }, // XLSX 좌표 (PDF는 null)
			row: { type: ['integer', 'null'] },
			col: { type: ['integer', 'null'] }
		}
	}
};

const ESTIMATE_EXTRACTION_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: ['extracted_fields', 'line_items', 'summary', 'warnings', 'confidence', 'rendered_html'],
	properties: {
		extracted_fields: {
			type: 'object',
			additionalProperties: false,
			required: [
				'document_title',
				'document_date',
				'company_name',
				'recipient_name',
				'project_name',
				'project_location',
				'currency',
				'supply_amount',
				'vat_amount',
				'total_amount',
				'cell_locations',
				'variables'
			],
			properties: {
				document_title: { type: 'string' },
				document_date: { type: 'string' },
				company_name: { type: 'string' },
				recipient_name: { type: 'string' },
				project_name: { type: 'string' },
				project_location: { type: 'string' },
				currency: { type: 'string' },
				supply_amount: { type: 'number' },
				vat_amount: { type: 'number' },
				total_amount: { type: 'number' },
				cell_locations: CELL_LOCATIONS_SCHEMA,
				variables: VARIABLES_SCHEMA
			}
		},
		line_items: {
			type: 'array',
			items: {
				type: 'object',
				additionalProperties: false,
				required: ['category', 'name', 'spec', 'unit', 'quantity', 'unit_price', 'amount', 'note', 'cells'],
				properties: LINE_ITEM_PROPERTIES
			}
		},
		summary: { type: 'string' },
		warnings: { type: 'array', items: { type: 'string' } },
		confidence: { type: 'number' },
		// PDF: AI가 원본 레이아웃을 모방한 HTML. XLSX: 빈 문자열(코드가 sheet_to_html로 합성)
		rendered_html: { type: 'string' }
	}
};

export function getEstimateExtension(filename) {
	return filename.split('.').pop()?.toLowerCase() || '';
}

export async function analyzeEstimateStatementFile(file) {
	if (!env.OPENAI_API_KEY) {
		throw new Error('OPENAI_API_KEY가 설정되지 않았습니다.');
	}

	if (!(file instanceof File) || file.size === 0) {
		throw new Error('분석할 산출 내역서 파일을 선택해주세요.');
	}

	if (file.size > MAX_ESTIMATE_FILE_SIZE) {
		throw new Error('산출 내역서 파일은 10MB 이하로 업로드해주세요.');
	}

	const extension = getEstimateExtension(file.name);
	if (!SUPPORTED_ESTIMATE_EXTENSIONS.includes(extension)) {
		throw new Error(`지원하지 않는 파일 형식입니다. 지원 형식: ${SUPPORTED_ESTIMATE_EXTENSIONS.join(', ')}`);
	}

	const warnings = [];
	let extractedText = '';
	let workbook = null; // XLSX 전용

	if (extension === 'pdf') {
		const extractResult = await extractTextFromFile(file);
		if (extractResult.success) {
			extractedText = extractResult.content || '';
		} else {
			warnings.push(extractResult.error || 'PDF 텍스트 추출 실패. AI 첨부 분석 사용.');
		}
	} else {
		try {
			workbook = await extractWorkbookForAnalysis(file);
			extractedText = workbook.combinedText;
		} catch (error) {
			throw new Error(`엑셀 파싱 실패: ${error.message}`);
		}
	}

	let model = env.OPENAI_ESTIMATE_MODEL || DEFAULT_MODEL;
	const fallbackModel =
		env.OPENAI_ESTIMATE_FALLBACK_MODEL || env.OPENAI_VISION_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL;

	let { response, body } = await createOpenAIEstimateResponse({
		model,
		file,
		extension,
		extractedText
	});

	if (!response.ok && shouldRetryWithFallback(body, model, fallbackModel)) {
		model = fallbackModel;
		({ response, body } = await createOpenAIEstimateResponse({
			model,
			file,
			extension,
			extractedText
		}));
	}

	if (!response.ok) {
		const message = body?.error?.message || `OpenAI API 오류 (${response.status})`;
		throw new Error(message);
	}

	const outputText = extractResponseText(body);
	if (!outputText) {
		throw new Error('AI 분석 응답이 비어 있습니다.');
	}

	let parsed;
	try {
		parsed = JSON.parse(outputText);
	} catch (error) {
		console.error('[ESTIMATE STATEMENT AI] JSON 파싱 실패:', outputText);
		throw new Error('AI 분석 결과를 파싱할 수 없습니다.');
	}

	const extraction = normalizeEstimateExtraction(parsed);

	// 최종 HTML 분기
	let finalHtml;
	if (extension === 'pdf') {
		// AI 생성 HTML 사용 (위험 태그 제거 후)
		const aiHtml = sanitizeAiHtml(parsed?.rendered_html || '');
		finalHtml = aiHtml.trim()
			? `<div class="estimate-faithful estimate-pdf">${aiHtml}</div>`
			: renderEstimateStatementHtmlFallback(extraction);
		if (!aiHtml.trim()) {
			warnings.push('AI가 레이아웃 HTML을 생성하지 못해 기본 양식으로 폴백되었습니다.');
		}
	} else {
		// XLSX: 시트별 sheet_to_html + data-bind 주입
		finalHtml = composeWorkbookHtml(workbook.sheets, extraction);
	}

	// data-bind 셀을 템플릿 변수 토큰({{ 단가#1 }})으로 변환
	finalHtml = convertBindsToTokens(finalHtml);

	return {
		extracted_text: extractedText.trim(),
		extracted_html: finalHtml,
		extracted_json: {
			...extraction,
			meta: {
				schema_version: ESTIMATE_STATEMENT_SCHEMA_VERSION,
				source_file_name: file.name,
				source_file_type: extension,
				model_used: model
			}
		},
		source_file_name: file.name,
		source_file_type: extension,
		source_file_size: file.size,
		model_used: model,
		warnings: [...warnings, ...extraction.warnings].filter(Boolean)
	};
}

// =====================================================
// XLSX 파싱
// =====================================================

async function extractWorkbookForAnalysis(file) {
	const xlsx = await import('xlsx');
	const buffer = Buffer.from(await file.arrayBuffer());
	const workbook = xlsx.read(buffer, { type: 'buffer', cellDates: true });

	const sheets = workbook.SheetNames.map((name) => {
		const sheet = workbook.Sheets[name];

		// (A) 시각적 HTML — sheet_to_html 그대로
		const rawHtml = xlsx.utils.sheet_to_html(sheet, { header: '', footer: '' });

		// (B) AI용 좌표 텍스트 — 빈 셀은 생략, 너무 길어지지 않게
		const rows = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' });
		const indexedText = rows
			.map((row, rIdx) => {
				const cells = (row || [])
					.map((v, cIdx) => {
						const text = String(v ?? '').replace(/\s+/g, ' ').trim();
						return text ? `[C${cIdx}=${text}]` : '';
					})
					.filter(Boolean)
					.join(' ');
				return cells ? `R${rIdx}: ${cells}` : '';
			})
			.filter(Boolean)
			.join('\n');

		return { name, rawHtml, indexedText };
	});

	const combinedText = sheets
		.map((s) => `[시트: ${s.name}]\n${s.indexedText}`)
		.join('\n\n')
		.slice(0, TEXT_TRUNCATE_LIMIT);

	return { sheets, combinedText };
}

// =====================================================
// XLSX HTML 합성 + data-bind 주입
// =====================================================

function composeWorkbookHtml(sheets, extraction) {
	const sectionsHtml = sheets
		.map(({ name, rawHtml }) => {
			const annotated = injectDataBinds(rawHtml, extraction, name);
			const heading =
				sheets.length > 1
					? `<h3 class="estimate-sheet-title">${escapeHtml(name)}</h3>`
					: '';
			return `<section class="estimate-sheet" data-sheet="${escapeHtml(name)}">${heading}${annotated}</section>`;
		})
		.join('\n');

	return `<div class="estimate-faithful estimate-xlsx">${sectionsHtml}</div>`;
}

/**
 * sheet_to_html 출력에 data-bind 속성을 주입한다.
 * 병합 셀(rowspan/colspan)을 고려한 가상 그리드 좌표로 매핑.
 */
function injectDataBinds(rawHtml, extraction, sheetName) {
	if (!rawHtml || typeof rawHtml !== 'string') return rawHtml || '';

	let $;
	try {
		$ = cheerio.load(`<div id="__est_root">${rawHtml}</div>`, { decodeEntities: false });
	} catch (error) {
		console.warn('[ESTIMATE] cheerio parse failed:', error?.message);
		return rawHtml;
	}

	const $rows = $('#__est_root table tr');
	if ($rows.length === 0) return $('#__est_root').html() || rawHtml;

	const grid = buildVirtualGrid($, $rows);

	// line_items의 표준 필드 한국어 라벨 (data-label용)
	const lineItemLabel = {
		name: '품명',
		quantity: '수량',
		unit_price: '단가',
		amount: '금액'
	};
	const stdLabel = {
		document_title: '문서명',
		document_date: '작성일',
		company_name: '업체명',
		recipient_name: '수신처',
		project_name: '공사명',
		project_location: '현장위치',
		supply_amount: '공급가액',
		vat_amount: '부가세',
		total_amount: '합계금액'
	};

	// 1) line_items 좌표 → data-bind + data-label
	(extraction.line_items || []).forEach((item, idx) => {
		const cells = item?.cells || {};
		if (cells.sheet && cells.sheet !== sheetName) return;
		['name', 'quantity', 'unit_price', 'amount'].forEach((field) => {
			const pos = cells[field];
			if (!pos || typeof pos.row !== 'number' || typeof pos.col !== 'number') return;
			const $cell = grid[pos.row]?.[pos.col];
			if (!$cell) return;
			$cell.attr('data-bind', `line_items[${idx}].${field}`);
			$cell.attr('data-label', `${lineItemLabel[field] || field}#${idx + 1}`);
		});
	});

	// 2) extracted_fields.cell_locations → data-bind + data-label
	const locs = extraction.extracted_fields?.cell_locations || {};
	Object.entries(locs).forEach(([field, pos]) => {
		if (!pos || typeof pos.row !== 'number' || typeof pos.col !== 'number') return;
		if (pos.sheet && pos.sheet !== sheetName) return;
		const $cell = grid[pos.row]?.[pos.col];
		if (!$cell) return;
		$cell.attr('data-bind', `extracted_fields.${field}`);
		if (stdLabel[field]) $cell.attr('data-label', stdLabel[field]);
	});

	// 3) extracted_fields.variables → data-bind + data-label (자유 형식 추가 변수)
	const variables = extraction.extracted_fields?.variables || [];
	variables.forEach((v) => {
		if (!v || typeof v.row !== 'number' || typeof v.col !== 'number') return;
		if (v.sheet && v.sheet !== sheetName) return;
		const $cell = grid[v.row]?.[v.col];
		if (!$cell) return;
		// 이미 표준 필드로 마킹된 셀은 건너뜀 (중복 방지)
		if ($cell.attr('data-bind')) return;
		$cell.attr('data-bind', `extracted_fields.${v.key}`);
		if (v.label) $cell.attr('data-label', v.label);
	});

	return $('#__est_root').html() || rawHtml;
}

/**
 * cheerio rows에서 가상 (row, col) → $cell 매핑 그리드 생성.
 * rowspan/colspan을 고려한 표준 테이블 좌표 알고리즘.
 */
function buildVirtualGrid($, $rows) {
	const grid = [];

	$rows.each((rIdx, tr) => {
		if (!grid[rIdx]) grid[rIdx] = [];
		let cIdx = 0;

		$(tr)
			.children('td, th')
			.each((_, td) => {
				const $td = $(td);
				// 이미 위쪽 셀의 rowspan으로 점유된 컬럼 건너뜀
				while (grid[rIdx][cIdx] !== undefined) cIdx++;

				const colspan = parseInt($td.attr('colspan') || '1', 10) || 1;
				const rowspan = parseInt($td.attr('rowspan') || '1', 10) || 1;

				for (let r = 0; r < rowspan; r++) {
					if (!grid[rIdx + r]) grid[rIdx + r] = [];
					for (let c = 0; c < colspan; c++) {
						grid[rIdx + r][cIdx + c] = $td;
					}
				}
				cIdx += colspan;
			});
	});

	return grid;
}

// =====================================================
// data-bind 셀을 템플릿 변수 토큰으로 변환
// (예: 3,033,000 → {{ 단가#1 }})
// 추후 자동화에서 data-bind 속성을 키로 입찰 데이터로 치환
// =====================================================

const TEMPLATE_FIELD_LABELS = {
	'extracted_fields.document_title': '문서명',
	'extracted_fields.document_date': '작성일',
	'extracted_fields.company_name': '업체명',
	'extracted_fields.recipient_name': '수신처',
	'extracted_fields.project_name': '공사명',
	'extracted_fields.project_location': '현장위치',
	'extracted_fields.supply_amount': '공급가액',
	'extracted_fields.vat_amount': '부가세',
	'extracted_fields.total_amount': '합계금액',
	'extracted_fields.currency': '통화'
};

const LINE_ITEM_FIELD_LABELS = {
	name: '품명',
	spec: '규격',
	unit: '단위',
	quantity: '수량',
	unit_price: '단가',
	amount: '금액',
	note: '비고',
	category: '분류'
};

function getTemplateFieldLabel(bind) {
	if (TEMPLATE_FIELD_LABELS[bind]) return TEMPLATE_FIELD_LABELS[bind];
	const match = String(bind || '').match(/^line_items\[(\d+)\]\.(\w+)$/);
	if (match) {
		const idx = parseInt(match[1], 10) + 1;
		const fieldKr = LINE_ITEM_FIELD_LABELS[match[2]] || match[2];
		return `${fieldKr}#${idx}`;
	}
	return bind || '변수';
}

/**
 * data-bind 셀의 내용을 템플릿 변수 토큰(<span class="template-token">{{ 라벨 }}</span>)으로 변환.
 * 멱등성 보장: 이미 토큰이 있는 셀은 건너뜀.
 * 하위호환: 옛 데이터의 <input> 도 토큰으로 자동 변환 (값은 data-original-value로 보존).
 */
export function convertBindsToTokens(html) {
	if (!html || typeof html !== 'string') return html || '';

	let $;
	try {
		$ = cheerio.load(`<div id="__est_root">${html}</div>`, { decodeEntities: false });
	} catch (error) {
		console.warn('[ESTIMATE] convertBindsToTokens parse failed:', error?.message);
		return html;
	}

	$('#__est_root [data-bind]').each((_, el) => {
		const $el = $(el);
		// 이미 토큰이 있으면 건너뜀 (멱등성)
		if ($el.find('.template-token').length > 0) return;

		// 원본 값 추출: 옛 input의 value 또는 셀 텍스트
		const $input = $el.find('input').first();
		const originalValue = ($input.length > 0
			? ($input.attr('value') || '')
			: $el.text()
		).trim();

		const bind = $el.attr('data-bind') || '';
		// data-label 속성이 있으면 우선 사용, 없으면 표준 매핑에서 찾기
		const explicitLabel = $el.attr('data-label');
		const label = explicitLabel || getTemplateFieldLabel(bind);
		const tooltip = originalValue ? `${bind} (원본: ${originalValue})` : bind;

		$el.empty().append(
			`<span class="template-token" data-template-bind="${escapeAttr(bind)}" data-original-value="${escapeAttr(originalValue)}" title="${escapeAttr(tooltip)}">{{ ${escapeAttr(label)} }}</span>`
		);
	});

	return $('#__est_root').html() || html;
}

// 하위호환을 위한 별칭 (외부에서 옛 이름으로 import 하는 곳이 남아있을 수 있음)
export const convertBindsToInputs = convertBindsToTokens;

/**
 * 변환된 HTML에서 모든 .template-token을 추출해 변수 목록을 반환.
 * 중복 bind는 첫 번째만 유지.
 * 입찰별 산출 내역서 자동 생성 등에서 재사용.
 */
export function extractTemplateTokens(html) {
	if (!html) return [];
	let $;
	try {
		$ = cheerio.load(`<div id="__est_root">${html}</div>`, { decodeEntities: false });
	} catch {
		return [];
	}
	const seen = new Set();
	const tokens = [];
	$('#__est_root .template-token').each((_, el) => {
		const $el = $(el);
		const bind = $el.attr('data-template-bind') || '';
		if (!bind || seen.has(bind)) return;
		seen.add(bind);
		const originalValue = $el.attr('data-original-value') || '';
		const label = ($el.text() || '').replace(/^\{\{\s*|\s*\}\}$/g, '').trim() || bind;
		let group = 'other';
		if (bind.startsWith('line_items[')) group = 'line_items';
		else if (bind.startsWith('extracted_fields.')) group = 'extracted_fields';
		tokens.push({ bind, label, originalValue, group });
	});
	return tokens;
}

function escapeAttr(value) {
	return String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

// =====================================================
// 위험 태그 제거 (PDF AI HTML 안전화)
// =====================================================

const DANGEROUS_TAGS = ['script', 'iframe', 'object', 'embed', 'link', 'meta', 'style'];
const DANGEROUS_ATTR_PREFIX = /^on/i;

function sanitizeAiHtml(html) {
	if (!html || typeof html !== 'string') return '';
	let $;
	try {
		$ = cheerio.load(`<div id="__est_root">${html}</div>`, { decodeEntities: false });
	} catch (error) {
		console.warn('[ESTIMATE] sanitizeAiHtml parse failed:', error?.message);
		return '';
	}

	DANGEROUS_TAGS.forEach((tag) => $(`#__est_root ${tag}`).remove());

	$('#__est_root *').each((_, el) => {
		const attribs = el.attribs || {};
		Object.keys(attribs).forEach((name) => {
			if (DANGEROUS_ATTR_PREFIX.test(name)) {
				$(el).removeAttr(name);
			}
			// javascript: URL 차단
			if (
				(name === 'href' || name === 'src') &&
				/^\s*javascript:/i.test(attribs[name] || '')
			) {
				$(el).removeAttr(name);
			}
		});
	});

	return $('#__est_root').html() || '';
}

// =====================================================
// OpenAI 호출
// =====================================================

async function createOpenAIEstimateResponse({ model, file, extension, extractedText }) {
	const content = [
		{
			type: 'input_text',
			text: buildExtractionPrompt({ extension, extractedText })
		}
	];

	if (extension === 'pdf') {
		const buffer = Buffer.from(await file.arrayBuffer());
		const mimeType = file.type || MIME_TYPES[extension] || 'application/octet-stream';
		content.push({
			type: 'input_file',
			filename: file.name,
			file_data: `data:${mimeType};base64,${buffer.toString('base64')}`
		});
	}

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
						'당신은 한국 건설/철거/제조 업계의 산출 내역서, 견적서, 명세서 문서를 구조화하는 전문 분석가입니다. 표 안의 항목/규격/수량/단가/금액을 정확히 추출하세요. 확실하지 않은 값은 빈 문자열, 0, 또는 null로 두고 임의로 추정하지 마세요.'
				},
				{
					role: 'user',
					content
				}
			],
			text: {
				format: {
					type: 'json_schema',
					name: 'estimate_statement_extraction',
					strict: true,
					schema: ESTIMATE_EXTRACTION_SCHEMA
				}
			}
		})
	});

	const body = await response.json().catch(() => null);
	return { response, body };
}

function buildExtractionPrompt({ extension, extractedText }) {
	const textForPrompt = truncateText(extractedText || '', TEXT_TRUNCATE_LIMIT);

	const formVsDataRules = `
[★ 가장 중요: 양식(고정) vs 데이터(변수) 구분]
이 산출 내역서는 추후 다른 입찰의 데이터로 같은 양식을 채워 자동 출력하는 "템플릿"으로 사용됩니다.
따라서 각 셀이 "양식의 일부"인지 "입찰별로 변하는 데이터"인지 정확히 구분해야 합니다.

▶ 양식(절대 변수로 표시하지 말 것):
- 문서 제목 자체("산출내역서", "견적서") — 단, 이 라벨이 적힌 셀의 "값"으로서 변할 수 있다면 document_title로 추출
- 표 헤더 라벨: "구분", "항목", "품명", "규격", "수량", "단가", "산출금액", "비고" 등 컬럼명
- 좌측 라벨 prefix: "사 업 명 :", "단 지 명 :", "응 찰 업 체 :", "대 표 자 :" 등 콜론 앞의 라벨 텍스트
- 단위 표기: "(단위: 원)", "원", "대", "kg" 등 고정된 단위
- 합계행/소계행의 설명 텍스트: "① 고철 산출 내역 계", "합계", "소계", "부가세" 등 ← 이 행의 "금액 셀"은 변수지만 라벨 셀은 양식
- 페이지 번호, 도장 자리 표시, 주석/안내문구

▶ 데이터(반드시 변수로 표시):
- 사업명/공사명/단지명/현장명의 실제 이름
- 응찰업체명·발주처·수신처 이름
- 대표자명, 사업자번호, 전화번호, 주소
- 모든 날짜(작성일·제출일·개찰일 등)
- 모든 금액(공급가액·부가세·합계·각 항목별 단가·금액)
- 모든 수량
- 산출 항목의 품명·규격
- 보증금·예치금 금액
- 기타 입찰 건마다 달라질 수 있는 모든 값

[공통 추출 규칙]
- document_title: 문서 상단 제목을 그대로 추출 (예: "산출내역서")
- document_date: 작성일/발행일을 YYYY-MM-DD로. 없으면 빈 문자열
- company_name: 발급(공급/응찰)업체명
- recipient_name: 수신처/거래처/발주처
- project_name: 공사명/프로젝트명/현장명
- project_location: 현장 주소나 위치
- currency: 통화 단위. 명시 없으면 "KRW"
- supply_amount/vat_amount/total_amount: 숫자 (콤마/원 제거)
- line_items: 항목별 세부 행 (합계/소계/부가세 행 제외)
  · category, name, spec, unit, quantity, unit_price, amount, note
- summary: 2~3문장 요약
- warnings: 모호하거나 누락된 항목을 한국어로
- confidence: 0.0 ~ 1.0

[★ extracted_fields.variables — 추가 변수 항목]
표준 필드(document_title/company_name/total_amount 등)에 매칭되지 않지만 입찰별로 변하는 모든 셀을 variables 배열에 추가하세요. 가능한 많이 식별하세요. 예시:
{
  "key": "representative_name",  // 영문 snake_case 식별자
  "label": "대표자",               // 한국어 짧은 라벨 (토큰 표시용)
  "value": "김나연",               // 현재 셀에 적힌 값
  "sheet": "산출내역서",          // XLSX만 채움, PDF는 null
  "row": 5,                        // XLSX만, PDF는 null
  "col": 2                         // XLSX만, PDF는 null
}
대표적인 추가 변수 후보: representative_name(대표자), complex_name(단지명), business_number(사업자번호), phone(전화), address(주소), deposit(보증금), bid_method(입찰방식), submission_period(접수기간), opening_date(개찰일) 등.
양식 헤더는 절대 variables에 넣지 마세요.
`;

	const xlsxRules = `
[XLSX 전용 규칙]
- 입력 텍스트는 시트별로 \`[시트: 이름]\`으로 구분되며, 각 행은 \`R{row}: [C{col}=값] [C{col}=값] ...\` 형식. row/col은 0부터 시작.
- line_items[i].cells.{name,quantity,unit_price,amount}: 정확한 (row, col) 좌표 필수
- extracted_fields.cell_locations.{...}: 표준 필드의 (sheet, row, col) 좌표. 없으면 null
- extracted_fields.variables[*].{sheet,row,col}: 모든 추가 변수의 좌표 필수 (없으면 해당 변수를 만들지 마세요)
- rendered_html: 빈 문자열 ""로 두세요 (코드가 sheet_to_html로 직접 렌더링)
`;

	const pdfRules = `
[PDF 전용 규칙]
- rendered_html에 원본 PDF의 시각적 구조를 최대한 그대로 모방한 HTML을 생성하세요.
  · 헤더 블록(제목, 라벨, 도장 위치)을 원본 위치 그대로 배치
  · 표는 원본의 행/열·병합 구조를 재현 (rowspan/colspan 사용 가능)
  · 합계행은 원본 강조 스타일 따라 \`<tr class="font-semibold bg-base-200">\` 등으로
  · ★ 모든 변수 데이터 셀에 두 속성을 추가하세요:
    - data-bind: 변수 식별자 경로
      · 표준 필드: data-bind="extracted_fields.<field_name>"
      · 산출 항목: data-bind="line_items[N].<field_name>"
      · 추가 변수: data-bind="extracted_fields.<snake_case_key>" (variables 배열의 key와 동일)
    - data-label: 한국어 짧은 라벨 (토큰 표시용)
      · 예: <td data-bind="extracted_fields.representative_name" data-label="대표자">김나연</td>
  · 양식(컬럼 헤더, "사 업 명 :" 같은 라벨, 단위) 셀에는 data-bind/data-label 절대 추가 금지
  · Tailwind 유틸 클래스 사용 가능 (border, p-2, text-right, font-semibold)
  · ★ 외부 wrapper 금지: max-w-*, mx-auto, w-full, p-4 같이 페이지 폭/외곽 padding을 제한하는 Tailwind 클래스를 외곽 div에 절대 사용하지 마세요. 산출 내역서는 항상 A4 페이지에 끼워 맞춰 사용되며, 이미 페이지 컨테이너가 폭과 padding을 책임집니다. 외곽에 추가 wrapper를 만들지 말고 곧바로 <h1>, <table> 등을 배치하세요. 폰트 크기는 명시하지 마세요(text-sm/text-xs/text-base 등 금지). 인쇄 페이지가 자동으로 11pt를 적용합니다.
  · ★ 표는 width:100% 가 기본. table에 max-width나 inline width를 절대 명시하지 마세요. 컬럼 너비가 필요하면 <colgroup><col style="width:N%"> 형태만 사용하세요.
  · ★ 원본 문서의 모든 텍스트는 글자 그대로 보존하세요. 특히 도장 옆의 "(인)", "[인]", "(印)", "(서명)" 같은 표기는 원본 그대로 유지하고 절대 "[도장]" 같은 다른 단어로 바꾸지 마세요.
  · ★ 이미지/사진/도장 그래픽은 HTML에 절대 출력하지 마세요. <img>, [이미지], [도장], [사진], [로고] 같은 placeholder 모두 금지. 사용자가 별도 오버레이 기능으로 이미지를 추가합니다. 단, 이미지 옆에 텍스트("(인)" 등)가 있으면 텍스트만 살리세요.
  · script/iframe/style 태그 절대 금지, on* 이벤트·javascript: URL 금지
- XLSX 좌표는 PDF에 적용되지 않음: line_items[*].cells, extracted_fields.cell_locations.*, variables[*].{sheet,row,col} 모두 null로 두세요
`;

	return `아래 산출 내역서/견적서 문서를 분석해 항목별 데이터를 JSON으로 추출하세요.
${formVsDataRules}
${extension === 'pdf' ? pdfRules : xlsxRules}

파일 형식: ${extension}
${textForPrompt ? `\n[원본 데이터]\n${textForPrompt}` : '\n로컬 텍스트가 없습니다. 첨부된 파일 자체를 분석하세요.'}`;
}

// =====================================================
// 정규화 / 폴백 렌더링
// =====================================================

export function normalizeEstimateExtraction(value) {
	const fields = value?.extracted_fields || {};
	const rawLocations = fields.cell_locations || {};

	const cellLocations = {};
	CELL_LOCATION_FIELDS.forEach((f) => {
		cellLocations[f] = normalizeCellPos(rawLocations[f]);
	});

	return {
		extracted_fields: {
			document_title: cleanString(fields.document_title),
			document_date: normalizeDate(fields.document_date),
			company_name: cleanString(fields.company_name),
			recipient_name: cleanString(fields.recipient_name),
			project_name: cleanString(fields.project_name),
			project_location: cleanString(fields.project_location),
			currency: cleanString(fields.currency) || 'KRW',
			supply_amount: clampNumber(fields.supply_amount, 0, Number.MAX_SAFE_INTEGER),
			vat_amount: clampNumber(fields.vat_amount, 0, Number.MAX_SAFE_INTEGER),
			total_amount: clampNumber(fields.total_amount, 0, Number.MAX_SAFE_INTEGER),
			cell_locations: cellLocations,
			variables: normalizeVariables(fields.variables)
		},
		line_items: normalizeLineItems(value?.line_items),
		summary: cleanString(value?.summary),
		warnings: normalizeStringArray(value?.warnings),
		confidence: clampNumber(value?.confidence, 0, 1)
	};
}

function normalizeVariables(items) {
	if (!Array.isArray(items)) return [];
	const seen = new Set();
	return items
		.map((v) => {
			const key = cleanString(v?.key)
				.toLowerCase()
				.replace(/[^a-z0-9_]/g, '_')
				.replace(/_+/g, '_')
				.replace(/^_|_$/g, '');
			const label = cleanString(v?.label);
			const value = cleanString(v?.value);
			const sheet = cleanString(v?.sheet);
			const row = Number.isInteger(v?.row) ? v.row : null;
			const col = Number.isInteger(v?.col) ? v.col : null;
			if (!key || !label) return null;
			if (seen.has(key)) return null;
			seen.add(key);
			return { key, label, value, sheet, row, col };
		})
		.filter(Boolean)
		.slice(0, 60);
}

function normalizeLineItems(items) {
	if (!Array.isArray(items)) return [];

	return items
		.map((item) => {
			const cellsRaw = item?.cells || {};
			const cells = {
				sheet: cleanString(cellsRaw.sheet),
				name: normalizeCellPos(cellsRaw.name),
				quantity: normalizeCellPos(cellsRaw.quantity),
				unit_price: normalizeCellPos(cellsRaw.unit_price),
				amount: normalizeCellPos(cellsRaw.amount)
			};
			return {
				category: cleanString(item?.category),
				name: cleanString(item?.name),
				spec: cleanString(item?.spec),
				unit: cleanString(item?.unit),
				quantity: clampNumber(item?.quantity, 0, Number.MAX_SAFE_INTEGER),
				unit_price: clampNumber(item?.unit_price, 0, Number.MAX_SAFE_INTEGER),
				amount: clampNumber(item?.amount, 0, Number.MAX_SAFE_INTEGER),
				note: cleanString(item?.note),
				cells
			};
		})
		.filter((item) => item.name || item.amount > 0 || item.quantity > 0);
}

function normalizeCellPos(value) {
	if (!value || typeof value !== 'object') return null;
	const row = Number(value.row);
	const col = Number(value.col);
	if (!Number.isInteger(row) || !Number.isInteger(col) || row < 0 || col < 0) return null;
	return {
		sheet: cleanString(value.sheet),
		row,
		col
	};
}

/**
 * AI가 PDF rendered_html을 생성하지 못했을 때 사용하는 기본 양식 폴백.
 * (XLSX는 sheet_to_html로 항상 렌더링되므로 호출되지 않음)
 */
function renderEstimateStatementHtmlFallback(extraction) {
	const fields = extraction.extracted_fields;
	const items = extraction.line_items;

	const infoRows = [
		['문서명', fields.document_title],
		['작성일', fields.document_date],
		['공급업체', fields.company_name],
		['수신처', fields.recipient_name],
		['공사/현장명', fields.project_name],
		['현장 위치', fields.project_location]
	].filter(([, v]) => v);

	const totalsRows = [];
	if (fields.supply_amount > 0) totalsRows.push(['공급가액', formatCurrency(fields.supply_amount, fields.currency)]);
	if (fields.vat_amount > 0) totalsRows.push(['부가세', formatCurrency(fields.vat_amount, fields.currency)]);
	if (fields.total_amount > 0) totalsRows.push(['합계 금액', formatCurrency(fields.total_amount, fields.currency)]);

	const itemsHtml =
		items.length > 0
			? `
		<section>
			<h3 class="mb-2 text-base font-semibold">산출 항목</h3>
			<table>
				<thead>
					<tr>
						<th>#</th><th>분류</th><th>품명</th><th>규격</th>
						<th>수량</th><th>단위</th><th>단가</th><th>금액</th><th>비고</th>
					</tr>
				</thead>
				<tbody>
					${items
						.map(
							(item, idx) => `
						<tr>
							<td>${idx + 1}</td>
							<td>${escapeHtml(item.category)}</td>
							<td data-bind="line_items[${idx}].name">${escapeHtml(item.name)}</td>
							<td>${escapeHtml(item.spec)}</td>
							<td data-bind="line_items[${idx}].quantity" data-t="n">${item.quantity ? formatNumber(item.quantity) : ''}</td>
							<td>${escapeHtml(item.unit)}</td>
							<td data-bind="line_items[${idx}].unit_price" data-t="n">${item.unit_price ? formatNumber(item.unit_price) : ''}</td>
							<td data-bind="line_items[${idx}].amount" data-t="n">${item.amount ? formatNumber(item.amount) : ''}</td>
							<td>${escapeHtml(item.note)}</td>
						</tr>`
						)
						.join('')}
				</tbody>
			</table>
		</section>
	`
			: '';

	return `
<div class="estimate-faithful estimate-fallback">
	<header class="mb-4">
		<h2 class="text-xl font-semibold">${escapeHtml(fields.document_title || '산출 내역서')}</h2>
		${extraction.summary ? `<p class="text-sm text-base-content/70 mt-1">${escapeHtml(extraction.summary)}</p>` : ''}
	</header>

	${
		infoRows.length > 0
			? `<section class="mb-4">
		<h3 class="mb-2 text-base font-semibold">기본 정보</h3>
		<table>
			<tbody>
				${infoRows
					.map(
						([label, value]) => `
					<tr>
						<th>${escapeHtml(label)}</th>
						<td data-bind="extracted_fields.${labelToField(label)}">${escapeHtml(value)}</td>
					</tr>`
					)
					.join('')}
			</tbody>
		</table>
	</section>`
			: ''
	}

	${itemsHtml}

	${
		totalsRows.length > 0
			? `<section class="mt-4">
		<h3 class="mb-2 text-base font-semibold">금액 요약</h3>
		<table>
			<tbody>
				${totalsRows
					.map(
						([label, value], idx) => `
					<tr class="${idx === totalsRows.length - 1 ? 'font-semibold bg-base-200' : ''}">
						<th>${escapeHtml(label)}</th>
						<td data-t="n">${escapeHtml(value)}</td>
					</tr>`
					)
					.join('')}
			</tbody>
		</table>
	</section>`
			: ''
	}

	${
		extraction.warnings.length > 0
			? `<section class="mt-4">
		<h3 class="mb-2 text-base font-semibold">확인 필요</h3>
		<ul class="list-disc pl-5 text-sm text-base-content/85">
			${extraction.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}
		</ul>
	</section>`
			: ''
	}
</div>`.trim();
}

function labelToField(label) {
	const map = {
		문서명: 'document_title',
		작성일: 'document_date',
		공급업체: 'company_name',
		수신처: 'recipient_name',
		'공사/현장명': 'project_name',
		'현장 위치': 'project_location'
	};
	return map[label] || label;
}

// =====================================================
// 유틸
// =====================================================

function normalizeStringArray(value) {
	if (!Array.isArray(value)) return [];
	return value.map(cleanString).filter(Boolean).slice(0, 30);
}

function cleanString(value) {
	return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function normalizeDate(value) {
	const text = cleanString(value);
	return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

function clampNumber(value, min, max) {
	const number = Number(value);
	if (!Number.isFinite(number)) return min;
	return Math.min(max, Math.max(min, number));
}

function truncateText(value, limit) {
	const text = String(value || '');
	return text.length > limit ? `${text.slice(0, limit)}\n...(이하 생략)` : text;
}

function formatNumber(value) {
	if (!Number.isFinite(Number(value))) return '';
	return new Intl.NumberFormat('ko-KR').format(Number(value));
}

function formatCurrency(value, currency = 'KRW') {
	const num = Number(value);
	if (!Number.isFinite(num) || num === 0) return '';
	if (currency === 'KRW' || !currency) {
		return `${formatNumber(num)} 원`;
	}
	return `${formatNumber(num)} ${currency}`;
}

function escapeHtml(value) {
	return String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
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
