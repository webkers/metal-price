import { env } from '$env/dynamic/private';
import { extractTextFromFile } from '$lib/server/documentParser.js';

export const ANNOUNCEMENT_ANALYSIS_SCHEMA_VERSION = 3;
export const SUPPORTED_ANNOUNCEMENT_EXTENSIONS = ['pdf', 'hwp', 'doc', 'docx'];
export const MAX_ANNOUNCEMENT_ANALYSIS_FILE_SIZE = 4 * 1024 * 1024;

const DEFAULT_MODEL = 'gpt-5.5';
const DEFAULT_FALLBACK_MODEL = 'gpt-4.1-mini';
const TEXT_TRUNCATE_LIMIT = 120000;
const DIRECT_FILE_EXTENSIONS = new Set(['pdf', 'doc', 'docx']);

const MIME_TYPES = {
	pdf: 'application/pdf',
	doc: 'application/msword',
	docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
	hwp: 'application/x-hwp'
};

const HWP_UNITS_PER_MM = 283.465;
const DEFAULT_BID_FORM_TABLE_WIDTH_MM = 169.4;
const DEFAULT_BID_FORM_COLUMN_WIDTHS_MM = [16.8, 16.8, 23.2, 23.2, 27.7, 61.7];
const DEFAULT_BID_FORM_PAGE_STYLE = {
	widthMm: 210,
	minHeightMm: 297,
	paddingTopMm: 14,
	paddingRightMm: 18,
	paddingBottomMm: 10,
	paddingLeftMm: 18,
	fontFamily: "'Batang', 'BatangChe', 'Noto Serif KR', serif",
	fontSizePt: 11,
	lineHeight: 1.36
};

const BID_FORM_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: ['detected', 'title', 'source_label', 'table', 'fields', 'notes', 'confidence'],
	properties: {
		detected: { type: 'boolean' },
		title: { type: 'string' },
		source_label: { type: 'string' },
		table: {
			type: 'object',
			additionalProperties: false,
			required: ['column_count', 'rows'],
			properties: {
				column_count: { type: 'integer' },
				rows: {
					type: 'array',
					items: {
						type: 'object',
						additionalProperties: false,
						required: ['cells'],
						properties: {
							cells: {
								type: 'array',
								items: {
									type: 'object',
									additionalProperties: false,
									required: ['text', 'colspan', 'rowspan', 'header', 'align'],
									properties: {
										text: { type: 'string' },
										colspan: { type: 'integer' },
										rowspan: { type: 'integer' },
										header: { type: 'boolean' },
										align: { type: 'string', enum: ['left', 'center', 'right'] }
									}
								}
							}
						}
					}
				}
			}
		},
		fields: {
			type: 'array',
			items: {
				type: 'object',
				additionalProperties: false,
				required: ['key', 'label', 'kind', 'row_index', 'cell_index', 'source_text'],
				properties: {
					key: { type: 'string' },
					label: { type: 'string' },
					kind: {
						type: 'string',
						enum: [
							'text',
							'date',
							'currency',
							'number',
							'business_number',
							'corporate_number',
							'phone',
							'address',
							'signature',
							'unknown'
						]
					},
					row_index: { type: 'integer' },
					cell_index: { type: 'integer' },
					source_text: { type: 'string' }
				}
			}
		},
		notes: { type: 'array', items: { type: 'string' } },
		confidence: { type: 'number' }
	}
};

const ANNOUNCEMENT_EXTRACTION_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: ['extracted_fields', 'document', 'bid_form', 'warnings', 'confidence'],
	properties: {
		extracted_fields: {
			type: 'object',
			additionalProperties: false,
			required: [
				'announcement_date',
				'bid_deadline_date',
				'complex_name',
				'announcement_title',
				'region_sido',
				'region_sigungu',
				'region_eupmyeondong',
				'sale_type',
				'status',
				'items_info'
			],
			properties: {
				announcement_date: { type: 'string' },
				bid_deadline_date: { type: 'string' },
				complex_name: { type: 'string' },
				announcement_title: { type: 'string' },
				region_sido: { type: 'string' },
				region_sigungu: { type: 'string' },
				region_eupmyeondong: { type: 'string' },
				sale_type: { type: 'string', enum: ['partial', 'full', 'unknown'] },
				status: { type: 'string', enum: ['ongoing', 'completed'] },
				items_info: {
					type: 'array',
					items: {
						type: 'object',
						additionalProperties: false,
						required: ['weight_type', 'weight_value', 'floors', 'quantity', 'evidence'],
						properties: {
							weight_type: { type: 'string', enum: ['passenger', 'kg'] },
							weight_value: { type: 'number' },
							floors: { type: 'integer' },
							quantity: { type: 'integer' },
							evidence: { type: 'string' }
						}
					}
				}
			}
		},
		document: {
			type: 'object',
			additionalProperties: false,
			required: [
				'summary',
				'location',
				'bid_method',
				'submission_period',
				'opening_date',
				'deposit',
				'eligibility',
				'important_dates',
				'sections'
			],
			properties: {
				summary: { type: 'string' },
				location: { type: 'string' },
				bid_method: { type: 'string' },
				submission_period: { type: 'string' },
				opening_date: { type: 'string' },
				deposit: { type: 'string' },
				eligibility: { type: 'array', items: { type: 'string' } },
				important_dates: {
					type: 'array',
					items: {
						type: 'object',
						additionalProperties: false,
						required: ['label', 'date', 'raw'],
						properties: {
							label: { type: 'string' },
							date: { type: 'string' },
							raw: { type: 'string' }
						}
					}
				},
				sections: {
					type: 'array',
					items: {
						type: 'object',
						additionalProperties: false,
						required: ['title', 'items'],
						properties: {
							title: { type: 'string' },
							items: { type: 'array', items: { type: 'string' } }
						}
					}
				}
			}
		},
		bid_form: BID_FORM_SCHEMA,
		warnings: { type: 'array', items: { type: 'string' } },
		confidence: { type: 'number' }
	}
};

export function getAnnouncementExtension(filename) {
	return filename.split('.').pop()?.toLowerCase() || '';
}

export async function analyzeAnnouncementFile(file) {
	if (!env.OPENAI_API_KEY) {
		throw new Error('OPENAI_API_KEY가 설정되지 않았습니다.');
	}

	if (!(file instanceof File) || file.size === 0) {
		throw new Error('분석할 공고문 파일을 선택해주세요.');
	}

	if (file.size > MAX_ANNOUNCEMENT_ANALYSIS_FILE_SIZE) {
		throw new Error('AI 분석 파일은 4MB 이하로 업로드해주세요.');
	}

	const extension = getAnnouncementExtension(file.name);
	if (!SUPPORTED_ANNOUNCEMENT_EXTENSIONS.includes(extension)) {
		throw new Error(`지원하지 않는 파일 형식입니다. 지원 형식: ${SUPPORTED_ANNOUNCEMENT_EXTENSIONS.join(', ')}`);
	}

	const warnings = [];
	let extractedText = '';

	if (extension !== 'doc') {
		const extractResult = await extractTextFromFile(file);
		if (extractResult.success) {
			extractedText = extractResult.content || '';
		} else if (extension === 'hwp') {
			throw new Error(extractResult.error || 'HWP 파일에서 텍스트를 추출할 수 없습니다.');
		} else {
			warnings.push(extractResult.error || '로컬 텍스트 추출에 실패했습니다. AI 파일 분석 결과를 사용합니다.');
		}
	}

	return performAnnouncementAnalysis({
		file,
		extension,
		extractedText,
		sourceFileName: file.name,
		sourceFileType: extension,
		localTextExtracted: Boolean(extractedText.trim()),
		warnings
	});
}

export async function analyzeAnnouncementText({
	text,
	sourceFileName = '저장된 공고문',
	sourceFileType = 'text'
} = {}) {
	if (!env.OPENAI_API_KEY) {
		throw new Error('OPENAI_API_KEY가 설정되지 않았습니다.');
	}

	const extractedText = String(text || '').trim();
	if (!extractedText) {
		throw new Error('AI 재분석에 사용할 공고문 내용이 없습니다.');
	}

	return performAnnouncementAnalysis({
		file: null,
		extension: sourceFileType || 'text',
		extractedText,
		sourceFileName,
		sourceFileType: sourceFileType || 'text',
		localTextExtracted: true,
		warnings: []
	});
}

async function performAnnouncementAnalysis({
	file,
	extension,
	extractedText,
	sourceFileName,
	sourceFileType,
	localTextExtracted,
	warnings
}) {
	let model = env.OPENAI_ANNOUNCEMENT_MODEL || DEFAULT_MODEL;
	const fallbackModel = env.OPENAI_ANNOUNCEMENT_FALLBACK_MODEL
		|| env.OPENAI_VISION_FALLBACK_MODEL
		|| DEFAULT_FALLBACK_MODEL;

	let { response, body } = await createOpenAIAnnouncementResponse({
		model,
		file,
		extension,
		extractedText
	});

	if (!response.ok && shouldRetryWithFallback(body, model, fallbackModel)) {
		model = fallbackModel;
		({ response, body } = await createOpenAIAnnouncementResponse({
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
		console.error('[ELEVATOR ANNOUNCEMENT AI] JSON 파싱 실패:', outputText);
		throw new Error('AI 분석 결과를 파싱할 수 없습니다.');
	}

	let extraction = normalizeAnnouncementExtraction(parsed);
	const structuralBidForm = file
		? await extractBidFormFromFile(file, extractedText)
		: extractBidFormFromMarkdown(extractedText);
	if (structuralBidForm.detected && (extension === 'hwp' || !extraction.bid_form.detected)) {
		extraction = {
			...extraction,
			bid_form: structuralBidForm
		};
	}

	const content = extractedText.trim() || formatPlainTextFromExtraction(extraction);
	const bidFormHtml = renderBidFormHtmlFromBidForm(extraction.bid_form);
	const bidFormExtractJson = extraction.bid_form.detected
		? {
			...extraction.bid_form,
			meta: {
				schema_version: ANNOUNCEMENT_ANALYSIS_SCHEMA_VERSION,
				source_file_name: sourceFileName,
				source_file_type: sourceFileType,
				model_used: model
			}
		}
		: {};

	return {
		announcement_content: content,
		announcement_content_html: renderAnnouncementHtmlFromExtraction(extraction),
		announcement_extract_json: {
			...extraction,
			meta: {
				schema_version: ANNOUNCEMENT_ANALYSIS_SCHEMA_VERSION,
				source_file_name: sourceFileName,
				source_file_type: sourceFileType,
				model_used: model,
				local_text_extracted: localTextExtracted
			}
		},
		bid_form_html: bidFormHtml,
		bid_form_extract_json: bidFormExtractJson,
		source_file_name: sourceFileName,
		source_file_type: sourceFileType,
		model_used: model,
		warnings: [...warnings, ...extraction.warnings, ...extraction.bid_form.notes].filter(Boolean)
	};
}

async function createOpenAIAnnouncementResponse({ model, file, extension, extractedText }) {
	const content = [
		{
			type: 'input_text',
			text: buildExtractionPrompt({ extension, extractedText })
		}
	];

	if (file && DIRECT_FILE_EXTENSIONS.has(extension)) {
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
					content: '당신은 한국 공공/민간 엘리베이터 매각 입찰 공고문을 입찰 등록 시스템에 맞게 구조화하는 문서 분석가입니다. 확실하지 않은 값은 추측하지 말고 빈 문자열, 빈 배열, 또는 0으로 반환하세요.'
				},
				{
					role: 'user',
					content
				}
			],
			text: {
				format: {
					type: 'json_schema',
					name: 'elevator_bid_announcement_extraction',
					strict: true,
					schema: ANNOUNCEMENT_EXTRACTION_SCHEMA
				}
			}
		})
	});

	const body = await response.json().catch(() => null);
	return { response, body };
}

function buildExtractionPrompt({ extension, extractedText }) {
	const textForPrompt = truncateText(extractedText || '', TEXT_TRUNCATE_LIMIT);

	return `아래 공고문을 분석해 엘리베이터 매입/매각 입찰 등록 폼에 채울 정보를 JSON으로 추출하세요.

규칙:
- announcement_date는 공고일 또는 게시일을 YYYY-MM-DD로 변환하세요. 없으면 빈 문자열입니다.
- bid_deadline_date는 입찰서 제출 마감일, 투찰 마감일, 접수 마감일, 입찰 종료일 중 가장 명확한 날짜를 YYYY-MM-DD로 변환하세요. 기간으로 표시되면 종료일을 사용하고, 없으면 빈 문자열입니다.
- complex_name은 매각 대상 아파트/주상복합/상가/건물 단지명 또는 관리대상 단지명을 200자 이하로 추출하세요. 공고명과 같게 반복하지 말고, 단지명이 명확하지 않으면 빈 문자열입니다.
- announcement_title은 공고명/입찰명을 500자 이하로 정리하세요.
- region_sido, region_sigungu, region_eupmyeondong은 설치 장소/매각 대상 위치 기준으로 추출하세요.
- sale_type은 전체 매각/일괄 매각이면 full, 일부/부분/품목별 매각이면 partial, 불명확하면 unknown입니다.
- status는 신규 공고/입찰 진행 문서이면 ongoing입니다. 낙찰 결과 문서일 때만 completed입니다.
- items_info는 엘리베이터 대수/인승/kg/층수를 확인할 수 있을 때만 추가하세요.
- 인승은 weight_type=passenger, kg 또는 톤 표기는 weight_type=kg로 반환하세요. 톤은 kg로 환산하세요.
- 수량이 명확하지 않으면 해당 물건정보는 만들지 마세요.
- document.sections에는 HTML이 아니라 짧은 제목과 bullet 텍스트만 넣으세요.
- document.important_dates에는 공고일, 입찰 마감일, 개찰일 등 일정성 날짜를 가능한 범위에서 포함하세요.
- document.summary는 HTML 출력 상단에 보일 2~4문장 요약입니다.
- bid_form은 공고문 마지막 별지/서식 중 제목이 "입찰서"인 제출 양식을 추출합니다.
- bid_form.detected는 입찰서 양식이 있으면 true, 없으면 false입니다.
- bid_form.table.rows는 원문 표의 행/열 순서, 텍스트, 병합(colspan/rowspan), 정렬을 최대한 보존하세요. 빈 칸도 빈 문자열 셀로 유지하세요.
- bid_form.fields는 차후 자동 생성 시 값을 채울 수 있는 칸을 기록합니다. 예: participant_number, bid_title, bid_amount, bid_deposit, bid_date, company_name, representative_name, corporate_registration_number, business_registration_number, address_phone, recipient.
- bid_form에는 HTML을 넣지 마세요. HTML은 서버에서 안전하게 생성합니다.
- 확신이 낮거나 모호한 내용은 warnings에 한국어로 넣으세요.

파일 형식: ${extension}
${textForPrompt ? `\n로컬 추출 텍스트:\n${textForPrompt}` : '\n로컬 추출 텍스트가 없거나 DOC 파일입니다. 첨부 파일 자체를 기준으로 분석하세요.'}`;
}

export function normalizeAnnouncementExtraction(value) {
	const fields = value?.extracted_fields || {};
	const document = value?.document || {};

	return {
		extracted_fields: {
			announcement_date: normalizeDate(fields.announcement_date),
			bid_deadline_date: normalizeDate(fields.bid_deadline_date),
			complex_name: truncateText(cleanString(fields.complex_name), 200),
			announcement_title: truncateText(cleanString(fields.announcement_title), 500),
			region_sido: cleanString(fields.region_sido),
			region_sigungu: cleanString(fields.region_sigungu),
			region_eupmyeondong: cleanString(fields.region_eupmyeondong),
			sale_type: ['partial', 'full'].includes(fields.sale_type) ? fields.sale_type : '',
			status: fields.status === 'completed' ? 'completed' : 'ongoing',
			items_info: normalizeItemsInfo(fields.items_info)
		},
			document: {
				summary: cleanString(document.summary),
				location: cleanString(document.location),
				bid_method: cleanString(document.bid_method),
				submission_period: cleanString(document.submission_period),
			opening_date: cleanString(document.opening_date),
			deposit: cleanString(document.deposit),
			eligibility: normalizeStringArray(document.eligibility),
				important_dates: normalizeImportantDates(document.important_dates),
				sections: normalizeSections(document.sections)
			},
			bid_form: normalizeBidFormExtraction(value?.bid_form),
			warnings: normalizeStringArray(value?.warnings),
			confidence: clampNumber(value?.confidence, 0, 1)
		};
	}

export function renderAnnouncementHtmlFromExtraction(extractionInput) {
	const extraction = normalizeAnnouncementExtraction(extractionInput);
	const fields = extraction.extracted_fields;
	const doc = extraction.document;
	const infoRows = [
		['공고명', fields.announcement_title],
		['단지명', fields.complex_name],
		['공고일', fields.announcement_date],
		['입찰 마감일', fields.bid_deadline_date],
		['지역', [fields.region_sido, fields.region_sigungu, fields.region_eupmyeondong].filter(Boolean).join(' ')],
		['매각 구분', fields.sale_type === 'full' ? '전체매각' : fields.sale_type === 'partial' ? '부분매각' : ''],
		['입찰 방식', doc.bid_method],
		['입찰 기간', doc.submission_period],
		['개찰일', doc.opening_date],
		['보증금/예치금', doc.deposit],
		['현장 위치', doc.location]
	].filter(([, value]) => value);

	const itemsRows = fields.items_info.map((item, index) => `
		<tr>
			<td class="px-3 py-2 border-b border-base-300 text-center">${index + 1}</td>
			<td class="px-3 py-2 border-b border-base-300">${item.weight_type === 'passenger' ? '인승' : 'kg'}</td>
			<td class="px-3 py-2 border-b border-base-300 text-right">${escapeHtml(formatNumber(item.weight_value))}</td>
			<td class="px-3 py-2 border-b border-base-300 text-right">${escapeHtml(formatNumber(item.floors))}</td>
			<td class="px-3 py-2 border-b border-base-300 text-right">${escapeHtml(formatNumber(item.quantity))}</td>
		</tr>
	`).join('');

	return `
<article class="space-y-5 text-sm leading-relaxed">
	<header class="border-b border-base-300 pb-4">
		<p class="text-xs font-semibold uppercase tracking-wide text-primary">입찰 공고문 요약</p>
		<h2 class="mt-1 text-xl font-semibold text-base-content">${escapeHtml(fields.announcement_title || '공고문')}</h2>
		${doc.summary ? `<p class="mt-2 text-base-content/80">${escapeHtml(doc.summary)}</p>` : ''}
	</header>

	${infoRows.length > 0 ? `
	<section>
		<h3 class="mb-2 text-base font-semibold text-base-content">기본 정보</h3>
		<div class="overflow-x-auto rounded border border-base-300">
			<table class="w-full border-collapse text-left">
				<tbody>
					${infoRows.map(([label, value]) => `
						<tr>
							<th class="w-32 bg-base-200 px-3 py-2 font-medium text-base-content/70">${escapeHtml(label)}</th>
							<td class="px-3 py-2">${escapeHtml(value)}</td>
						</tr>
					`).join('')}
				</tbody>
			</table>
		</div>
	</section>
	` : ''}

	${itemsRows ? `
	<section>
		<h3 class="mb-2 text-base font-semibold text-base-content">매각 대상</h3>
		<div class="overflow-x-auto rounded border border-base-300">
			<table class="w-full border-collapse">
				<thead class="bg-base-200 text-base-content/70">
					<tr>
						<th class="px-3 py-2 text-center">#</th>
						<th class="px-3 py-2 text-left">기준</th>
						<th class="px-3 py-2 text-right">값</th>
						<th class="px-3 py-2 text-right">층수</th>
						<th class="px-3 py-2 text-right">대수</th>
					</tr>
				</thead>
				<tbody>${itemsRows}</tbody>
			</table>
		</div>
	</section>
	` : ''}

	${doc.important_dates.length > 0 ? renderListSection('주요 일정', doc.important_dates.map((item) => [item.label, item.date || item.raw].filter(Boolean).join(': '))) : ''}
	${doc.eligibility.length > 0 ? renderListSection('참가 자격', doc.eligibility) : ''}
	${doc.sections.map((section) => renderListSection(section.title, section.items)).join('')}
	${extraction.warnings.length > 0 ? renderListSection('확인 필요', extraction.warnings) : ''}
	</article>`.trim();
}

export function renderBidFormHtmlFromExtraction(extractionInput, sourceText = '') {
	const extraction = normalizeAnnouncementExtraction(extractionInput);
	const bidForm = extraction.bid_form.detected
		? extraction.bid_form
		: extractBidFormFromMarkdown(sourceText);

	return renderBidFormHtmlFromBidForm(bidForm);
}

export function renderBidFormHtmlFromBidForm(bidFormInput) {
	const bidForm = normalizeBidFormExtraction(bidFormInput);
	if (!bidForm.detected || bidForm.table.rows.length === 0) return '';

	const fieldByCell = new Map(
		bidForm.fields.map((field) => [`${field.row_index}:${field.cell_index}`, field])
	);
	const title = bidForm.title || '입찰서';
	const tableContainsTitle = bidFormTableContainsText(bidForm, title);
	const tableContainsSourceLabel = bidForm.source_label
		? bidFormTableContainsText(bidForm, bidForm.source_label)
		: true;
	const layout = buildBidFormRenderLayout(bidForm.table);
	const articleStyle = styleAttribute({
		width: `${layout.page.widthMm}mm`,
		'min-height': `${layout.page.minHeightMm}mm`,
		padding: `${layout.page.paddingTopMm}mm ${layout.page.paddingRightMm}mm ${layout.page.paddingBottomMm}mm ${layout.page.paddingLeftMm}mm`,
		'font-family': layout.page.fontFamily,
		'font-size': `${layout.page.fontSizePt}pt`,
		'line-height': layout.page.lineHeight,
		'box-sizing': 'border-box'
	});
	const tableStyle = styleAttribute({
		width: `${layout.tableWidthMm}mm`,
		'border-collapse': 'collapse',
		'table-layout': 'fixed',
		border: '1.25px solid #111',
		margin: '0 auto'
	});

	return `
<article class="bid-form-faithful mx-auto bg-white text-black" style="${articleStyle}">
	${!tableContainsTitle || !tableContainsSourceLabel ? `
		<header style="width:${layout.tableWidthMm}mm;margin:0 auto 2.5mm auto;text-align:center;">
			${bidForm.source_label && !tableContainsSourceLabel ? `<p style="margin:0 0 2.5mm 0;text-align:left;font-size:10pt;font-weight:600;">${escapeHtml(bidForm.source_label)}</p>` : ''}
			${!tableContainsTitle ? `<h2 style="margin:0;font-size:16pt;font-weight:700;letter-spacing:0;text-align:center;">${escapeHtml(title)}</h2>` : ''}
		</header>
	` : ''}
	<table style="${tableStyle}">
		${renderBidFormColgroup(layout.columnWidthsMm)}
		<tbody>
			${bidForm.table.rows.map((row, rowIndex) => `
				<tr${row.style?.height_mm ? ` style="height:${row.style.height_mm}mm;"` : ''}>
					${row.cells.map((cell, cellIndex) => renderBidFormCell(cell, fieldByCell.get(`${rowIndex}:${cellIndex}`), rowIndex, cellIndex, bidForm.table.column_count)).join('')}
				</tr>
			`).join('')}
		</tbody>
	</table>
	${bidForm.notes.length > 0 ? `
		<ul style="width:${layout.tableWidthMm}mm;margin:3mm auto 0 auto;padding-left:5mm;font-size:9pt;line-height:1.45;">
			${bidForm.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('')}
		</ul>
	` : ''}
</article>`.trim();
}

export async function extractBidFormFromFile(file, fallbackText = '') {
	const extension = getAnnouncementExtension(file?.name || '');
	if (extension === 'hwp') {
		try {
			const hwpBidForm = await extractBidFormFromHwpFile(file);
			if (hwpBidForm.detected) return hwpBidForm;
		} catch (error) {
			console.warn('[ANNOUNCEMENT] HWP 입찰서 양식 구조 추출 실패:', error?.message);
		}
	}

	return extractBidFormFromMarkdown(fallbackText);
}

export function extractBidFormFromMarkdown(text) {
	const tableBlock = findBidFormMarkdownTable(text);
	if (!tableBlock.length) return emptyBidForm();

	const rows = tableBlock
		.filter((line) => !isMarkdownSeparatorRow(line))
		.map(parseMarkdownTableRow)
		.filter((cells) => cells.length > 0)
		.map((cells) => ({
			cells: cells.map((cell, cellIndex) => ({
				text: cleanCellText(cell),
				colspan: 1,
				rowspan: 1,
				header: cellIndex === 0 && /기재방법|입\s*찰\s*서|입\s*찰\s*자/.test(cell),
				align: /입\s*찰\s*서/.test(cell) ? 'center' : 'left'
			}))
		}));

	const columnCount = rows.reduce((max, row) => Math.max(max, row.cells.length), 0);
	const normalizedRows = rows.map((row) => ({
		cells: Array.from({ length: columnCount }, (_, index) => row.cells[index] || {
			text: '',
			colspan: 1,
			rowspan: 1,
			header: false,
			align: 'left'
		})
	}));

	if (!normalizedRows.some((row) => row.cells.some((cell) => /입\s*찰\s*서/.test(cell.text)))) {
		return emptyBidForm();
	}

	return normalizeBidFormExtraction({
		detected: true,
		title: inferBidFormTitle(normalizedRows),
		source_label: inferBidFormSourceLabel(normalizedRows),
		table: {
			column_count: columnCount,
			rows: normalizedRows
		},
		fields: inferBidFormFields(normalizedRows),
		notes: [],
		confidence: 0.82
	});
}

export function formatPlainTextFromExtraction(extractionInput) {
	const extraction = normalizeAnnouncementExtraction(extractionInput);
	const fields = extraction.extracted_fields;
	const doc = extraction.document;
	const lines = [
		fields.announcement_title,
		fields.complex_name && `단지명: ${fields.complex_name}`,
		fields.announcement_date && `공고일: ${fields.announcement_date}`,
		fields.bid_deadline_date && `입찰 마감일: ${fields.bid_deadline_date}`,
		doc.summary,
		doc.location && `현장 위치: ${doc.location}`,
		doc.submission_period && `입찰 기간: ${doc.submission_period}`,
		doc.opening_date && `개찰일: ${doc.opening_date}`,
		doc.deposit && `보증금/예치금: ${doc.deposit}`,
		doc.eligibility.length ? `참가 자격:\n${doc.eligibility.map((item) => `- ${item}`).join('\n')}` : '',
		doc.sections.map((section) => `${section.title}\n${section.items.map((item) => `- ${item}`).join('\n')}`).join('\n\n')
	];

	return lines.filter(Boolean).join('\n\n').trim();
}

function renderListSection(title, items) {
	const cleanItems = normalizeStringArray(items);
	if (cleanItems.length === 0) return '';

	return `
	<section>
		<h3 class="mb-2 text-base font-semibold text-base-content">${escapeHtml(title)}</h3>
		<ul class="list-disc space-y-1 pl-5 text-base-content/85">
			${cleanItems.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
		</ul>
	</section>
	`;
}

function renderBidFormCell(cell, field, rowIndex, cellIndex, columnCount) {
	const tag = cell.header ? 'th' : 'td';
	const colspan = cell.colspan > 1 ? ` colspan="${cell.colspan}"` : '';
	const rowspan = cell.rowspan > 1 ? ` rowspan="${cell.rowspan}"` : '';
	const cellStyle = buildBidFormCellStyle(cell, rowIndex, cellIndex, columnCount);
	const bindAttrs = field
		? ` data-bid-form-field="${escapeAttribute(field.key)}" data-bid-form-kind="${escapeAttribute(field.kind)}"`
		: '';
	const content = escapeHtml(cell.text).replace(/\n/g, '<br>');

	return `<${tag}${colspan}${rowspan}${bindAttrs} style="${cellStyle}">${content || '&nbsp;'}</${tag}>`;
}

function buildBidFormRenderLayout(table) {
	const layout = table?.layout || {};
	const columnWidthsMm = Array.isArray(layout.column_widths_mm) && layout.column_widths_mm.length > 0
		? normalizeColumnWidths(layout.column_widths_mm, table.column_count)
		: normalizeColumnWidths(DEFAULT_BID_FORM_COLUMN_WIDTHS_MM, table.column_count);
	const tableWidthMm = roundMm(layout.table_width_mm || sumNumbers(columnWidthsMm) || DEFAULT_BID_FORM_TABLE_WIDTH_MM);

	return {
		columnWidthsMm,
		tableWidthMm,
		page: {
			widthMm: roundMm(layout.page_width_mm || DEFAULT_BID_FORM_PAGE_STYLE.widthMm),
			minHeightMm: roundMm(layout.page_min_height_mm || DEFAULT_BID_FORM_PAGE_STYLE.minHeightMm),
			paddingTopMm: roundMm(layout.page_padding_top_mm || DEFAULT_BID_FORM_PAGE_STYLE.paddingTopMm),
			paddingRightMm: roundMm(layout.page_padding_right_mm || DEFAULT_BID_FORM_PAGE_STYLE.paddingRightMm),
			paddingBottomMm: roundMm(layout.page_padding_bottom_mm || DEFAULT_BID_FORM_PAGE_STYLE.paddingBottomMm),
			paddingLeftMm: roundMm(layout.page_padding_left_mm || DEFAULT_BID_FORM_PAGE_STYLE.paddingLeftMm),
			fontFamily: cleanCssFontFamily(layout.font_family) || DEFAULT_BID_FORM_PAGE_STYLE.fontFamily,
			fontSizePt: roundMm(layout.font_size_pt || DEFAULT_BID_FORM_PAGE_STYLE.fontSizePt),
			lineHeight: clampNumber(layout.line_height || DEFAULT_BID_FORM_PAGE_STYLE.lineHeight, 1, 2)
		}
	};
}

function renderBidFormColgroup(columnWidthsMm) {
	if (!Array.isArray(columnWidthsMm) || columnWidthsMm.length === 0) return '';

	return `<colgroup>${columnWidthsMm
		.map((width) => `<col style="width:${roundMm(width)}mm;">`)
		.join('')}</colgroup>`;
}

function buildBidFormCellStyle(cell, rowIndex, cellIndex, columnCount) {
	const style = cell.style || {};
	const inferred = inferBidFormRenderCellStyle(cell, rowIndex, cellIndex, columnCount);
	const padding = normalizePaddingMm(style, inferred.paddingMm);
	const css = {
		border: `${style.border_width_px || 1}px solid #111`,
		padding: `${padding.top}mm ${padding.right}mm ${padding.bottom}mm ${padding.left}mm`,
		'vertical-align': style.vertical_align || 'middle',
		'text-align': style.text_align || cell.align || inferred.textAlign,
		'white-space': 'pre-wrap',
		'word-break': 'keep-all',
		'overflow-wrap': 'anywhere',
		'font-size': `${style.font_size_pt || inferred.fontSizePt}pt`,
		'font-weight': style.font_weight || inferred.fontWeight,
		'line-height': style.line_height || inferred.lineHeight
	};

	if (style.width_mm) css.width = `${style.width_mm}mm`;
	if (style.height_mm || inferred.heightMm) css.height = `${style.height_mm || inferred.heightMm}mm`;
	if (style.background_color || inferred.backgroundColor) {
		css['background-color'] = style.background_color || inferred.backgroundColor;
	}

	return styleAttribute(css);
}

function inferBidFormRenderCellStyle(cell, rowIndex, cellIndex, columnCount) {
	const text = cell.text || '';
	const isFullRow = cell.colspan >= columnCount;
	const isTitle = /입\s*찰\s*서/.test(text) && isFullRow;
	const isSection = isFullRow && /입\s*찰\s*자|대리인\s*입찰시/.test(text);
	const isRecipient = isFullRow && /귀중/.test(text);
	const isFooter = /210\s*㎜|210\s*mm/i.test(text);
	const isInstruction = /구비서류|기재방법/.test(text);
	const isLongBody = text.length > 60 || text.includes('\n');

	return {
		textAlign: cell.align || (isFullRow || isTitle || isSection || isRecipient ? 'center' : 'left'),
		fontSizePt: isTitle ? 16 : isFooter ? 9 : isLongBody ? 10.2 : 11,
		fontWeight: isTitle || isSection || isRecipient || cell.header ? 700 : 400,
		lineHeight: isLongBody ? 1.45 : 1.36,
		heightMm: isTitle ? 17 : isInstruction ? 15 : isLongBody ? 13 : 10.5,
		paddingMm: isTitle
			? { top: 2, right: 1.5, bottom: 2, left: 1.5 }
			: isLongBody
				? { top: 2, right: 2.4, bottom: 2, left: 2.4 }
				: { top: 1.6, right: 2, bottom: 1.6, left: 2 },
		backgroundColor: rowIndex === 0 && !isTitle && cellIndex < Math.max(1, columnCount - 1)
			? '#e9e9e9'
			: ''
	};
}

function styleAttribute(style) {
	return Object.entries(style)
		.filter(([, value]) => value !== undefined && value !== null && value !== '')
		.map(([key, value]) => `${key}:${escapeAttribute(value)}`)
		.join(';');
}

function normalizePaddingMm(style, fallback) {
	const top = roundMm(style.padding_top_mm || fallback.top || 1.6);
	const right = roundMm(style.padding_right_mm || fallback.right || 2);
	const bottom = roundMm(style.padding_bottom_mm || fallback.bottom || 1.6);
	const left = roundMm(style.padding_left_mm || fallback.left || 2);
	return { top, right, bottom, left };
}

function normalizeColumnWidths(widths, columnCount) {
	const cleanWidths = widths
		.map((width) => roundMm(width))
		.filter((width) => width > 0)
		.slice(0, columnCount);
	if (cleanWidths.length === columnCount) return cleanWidths;

	const remaining = Math.max(0, columnCount - cleanWidths.length);
	const fallbackWidth = DEFAULT_BID_FORM_TABLE_WIDTH_MM / Math.max(1, columnCount);
	return [
		...cleanWidths,
		...Array.from({ length: remaining }, () => roundMm(fallbackWidth))
	];
}

function sumNumbers(values) {
	return values.reduce((sum, value) => sum + Number(value || 0), 0);
}

function roundMm(value) {
	const number = Number(value);
	if (!Number.isFinite(number)) return 0;
	return Number(number.toFixed(2));
}

function cleanCssFontFamily(value) {
	const text = String(value || '').trim();
	if (!text || /[;{}<>]/.test(text)) return '';
	return text;
}

function normalizeFontWeight(value) {
	const text = String(value || '').trim().toLowerCase();
	if (text === 'bold') return 700;
	if (text === 'normal') return 400;
	const number = Number(text);
	if (!Number.isFinite(number)) return '';
	return Math.min(900, Math.max(100, Math.round(number / 100) * 100));
}

function normalizeCssColor(value) {
	const text = String(value || '').trim();
	if (!text) return '';
	if (/^#[0-9a-f]{3,8}$/i.test(text)) return text;
	if (/^rgba?\([\d\s,.%]+\)$/i.test(text)) return text;
	return '';
}

export function normalizeBidFormExtraction(value) {
	const table = repairBidFormTableLayout(normalizeBidFormTable(value?.table));
	const detected = Boolean(value?.detected) && table.rows.length > 0;
	const sourceLabel = truncateText(cleanCellText(value?.source_label), 200)
		|| inferBidFormSourceLabel(table.rows);
	const fields = mergeBidFormFields(
		inferBidFormFields(table.rows),
		normalizeBidFormFields(value?.fields, table)
	);

	return {
		detected,
		title: truncateText(cleanString(value?.title), 100) || '입찰서',
		source_label: sourceLabel,
		table,
		fields,
		notes: normalizeStringArray(value?.notes),
		confidence: clampNumber(value?.confidence, 0, 1)
	};
}

function normalizeBidFormTable(table) {
	const rawRows = Array.isArray(table?.rows) ? table.rows : [];
	const rows = rawRows
		.map((row) => ({
			cells: normalizeBidFormCells(row?.cells),
			style: normalizeBidFormRowStyle(row?.style)
		}))
		.filter((row) => row.cells.length > 0)
		.slice(0, 80);
	const inferredColumnCount = rows.reduce((max, row) => {
		const count = row.cells.reduce((sum, cell) => sum + cell.colspan, 0);
		return Math.max(max, count);
	}, 0);
	const columnCount = Math.max(
		1,
		Math.min(20, Math.round(clampNumber(table?.column_count || inferredColumnCount, 1, 20)))
	);

	return {
		column_count: columnCount,
		layout: normalizeBidFormLayout(table?.layout, columnCount),
		rows
	};
}

function normalizeBidFormCells(cells) {
	if (!Array.isArray(cells)) return [];

	return cells
		.map((cell) => ({
			text: truncateText(cleanCellText(cell?.text), 1000),
			colspan: Math.max(1, Math.round(clampNumber(cell?.colspan, 1, 20))),
			rowspan: Math.max(1, Math.round(clampNumber(cell?.rowspan, 1, 20))),
			header: Boolean(cell?.header),
			align: ['left', 'center', 'right'].includes(cell?.align) ? cell.align : 'left',
			style: normalizeBidFormCellStyle(cell?.style)
		}))
		.slice(0, 20);
}

function normalizeBidFormLayout(layout, columnCount) {
	const normalized = {
		table_width_mm: roundMm(layout?.table_width_mm),
		column_widths_mm: Array.isArray(layout?.column_widths_mm) && layout.column_widths_mm.length > 0
			? normalizeColumnWidths(layout.column_widths_mm, columnCount)
			: [],
		page_width_mm: roundMm(layout?.page_width_mm),
		page_min_height_mm: roundMm(layout?.page_min_height_mm),
		page_padding_top_mm: roundMm(layout?.page_padding_top_mm),
		page_padding_right_mm: roundMm(layout?.page_padding_right_mm),
		page_padding_bottom_mm: roundMm(layout?.page_padding_bottom_mm),
		page_padding_left_mm: roundMm(layout?.page_padding_left_mm),
		font_family: cleanCssFontFamily(layout?.font_family),
		font_size_pt: roundMm(layout?.font_size_pt),
		line_height: clampNumber(layout?.line_height, 0, 2)
	};

	Object.keys(normalized).forEach((key) => {
		const value = normalized[key];
		if (value === '' || value === 0 || (Array.isArray(value) && value.length === 0)) {
			delete normalized[key];
		}
	});

	return normalized;
}

function normalizeBidFormRowStyle(style) {
	const heightMm = roundMm(style?.height_mm);
	return heightMm > 0 ? { height_mm: heightMm } : {};
}

function normalizeBidFormCellStyle(style) {
	const normalized = {
		width_mm: roundMm(style?.width_mm),
		height_mm: roundMm(style?.height_mm),
		padding_top_mm: roundMm(style?.padding_top_mm),
		padding_right_mm: roundMm(style?.padding_right_mm),
		padding_bottom_mm: roundMm(style?.padding_bottom_mm),
		padding_left_mm: roundMm(style?.padding_left_mm),
		font_size_pt: roundMm(style?.font_size_pt),
		font_weight: normalizeFontWeight(style?.font_weight),
		line_height: clampNumber(style?.line_height, 0, 3),
		text_align: ['left', 'center', 'right'].includes(style?.text_align) ? style.text_align : '',
		vertical_align: ['top', 'middle', 'bottom'].includes(style?.vertical_align) ? style.vertical_align : '',
		background_color: normalizeCssColor(style?.background_color),
		border_width_px: roundMm(style?.border_width_px)
	};

	Object.keys(normalized).forEach((key) => {
		const value = normalized[key];
		if (value === '' || value === 0) delete normalized[key];
	});

	return normalized;
}

function repairBidFormTableLayout(table) {
	if (!shouldRepairBidFormTable(table)) return table;

	let proxySectionSeen = false;
	const rows = table.rows
		.map((row) => {
			const texts = row.cells.map((cell) => cleanCellText(cell.text)).filter(Boolean);
			const joined = texts.join('\n').trim();
			const compact = cleanComparableText(joined);

			if (!compact) return makeBidFormRow([makeBidFormCell('', 6)]);
			if (/별지|서식/.test(compact)) {
				return makeBidFormRow([makeBidFormCell(joined, 6, { header: true, align: 'left', fontSizePt: 10 })]);
			}
			if (/^입\s*찰\s*서$/.test(compact)) {
				return makeBidFormRow([makeBidFormCell('입    찰    서', 6, { header: true, align: 'center', fontSizePt: 16, fontWeight: 700, heightMm: 17 })]);
			}
			if (/참\s*가\s*번\s*호|입찰\s*명칭/.test(compact)) {
				const title = texts.find((text) => !/참\s*가\s*번\s*호|입찰\s*명칭/.test(text) && text.length > 4) || '';
				return makeBidFormRow([
					makeBidFormCell('*참 가 번 호', 2, { header: true, align: 'center', backgroundColor: '#e9e9e9' }),
					makeBidFormCell('', 2, { align: 'center', backgroundColor: '#e9e9e9' }),
					makeBidFormCell('입찰명칭', 1, { header: true, align: 'center' }),
					makeBidFormCell(title, 1, { header: true, align: 'left', fontWeight: 700 })
				]);
			}
			if (/입\s*찰\s*가\s*액/.test(compact)) {
				return makeAmountBidFormRow('입 찰 가 액', joined, '금                      원정 (￦                  )');
			}
			if (/입찰\s*보증금/.test(compact)) {
				return makeAmountBidFormRow('입찰보증금', joined, '금                      원정 (￦                  )');
			}
			if (/위와\s*같이|입찰보증금.*첨부|입찰합니다/.test(compact)) {
				const statement = /년\s*월\s*일/.test(joined)
					? joined
					: `${joined.replace(/\s*년\s*월\s*일\s*$/, '')}\n년        월        일`;
				return makeBidFormRow([makeBidFormCell(statement, 6, { align: 'center', heightMm: 18 })]);
			}
			if (/^\(?대리인\s*입찰시\)?$/.test(compact) || /대리인\s*입찰시/.test(compact)) {
				proxySectionSeen = true;
				return makeBidFormRow([makeBidFormCell('(대리인 입찰시)', 6, { header: true, align: 'center', fontWeight: 700, heightMm: 10 })]);
			}
			if (/^입\s*찰\s*자$/.test(compact)) {
				return makeBidFormRow([makeBidFormCell('입 찰 자', 6, { header: true, align: 'center', fontWeight: 700, heightMm: 10 })]);
			}
			if (/상호\s*\(?성명\)?/.test(compact)) {
				return makeLabelValueBidFormRow('상호(성명)', stripBidFormLabels(joined, [/상호\s*\(?성명\)?/]));
			}
			if (/대표자/.test(compact)) {
				return makeLabelValueBidFormRow('* 대표자', stripBidFormLabels(joined, [/\*\s*대표자/, /대표자/]) || '성명                         (인)', {
					valueAlign: 'center'
				});
			}
			if (/법인등록번호|개인은\s*주민등록번호/.test(compact)) {
				return makeLabelValueBidFormRow('법인등록번호\n(개인은 주민등록번호)', stripBidFormLabels(joined, [/법인등록번호/, /\(?개인은\s*주민등록번호\)?/]));
			}
			if (/사업자등록번호/.test(compact)) {
				return makeLabelValueBidFormRow('사업자등록번호', stripBidFormLabels(joined, [/사업자등록번호/]));
			}
			if (/주민등록번호/.test(compact)) {
				return makeLabelValueBidFormRow('주민등록번호', stripBidFormLabels(joined, [/주민등록번호/]));
			}
			if (/주소\s*\(?전화번호\)?/.test(compact)) {
				return makeLabelValueBidFormRow('주소(전화번호)', stripBidFormLabels(joined, [/주소\s*\(?전화번호\)?/]));
			}
			if (/^대리인/.test(compact) && proxySectionSeen) {
				return makeLabelValueBidFormRow('대리인', stripBidFormLabels(joined, [/대리인/]) || '성명                         (인)', {
					valueAlign: 'center'
				});
			}
			if (/귀중/.test(compact)) {
				return makeBidFormRow([makeBidFormCell(cleanComparableText(joined), 6, { header: true, align: 'center', fontWeight: 700, fontSizePt: 13, heightMm: 13 })]);
			}
			if (/구비서류/.test(compact)) {
				return makeWideTextBidFormRow('구비서류', stripBidFormLabels(joined, [/구비서류/]));
			}
			if (/기재방법/.test(compact)) {
				return makeWideTextBidFormRow('기재방법', stripBidFormLabels(joined, [/기재방법/]));
			}
			if (/210\s*㎜|210\s*mm/i.test(compact)) {
				return makeBidFormRow([makeBidFormCell(cleanComparableText(joined), 6, { align: 'right', fontSizePt: 9, fontWeight: 700, heightMm: 7 })]);
			}

			if (row.cells.some((cell) => cell.colspan > 1)) return row;
			return makeBidFormRow([makeBidFormCell(joined, 6, { align: 'left' })]);
		})
		.filter((row) => row.cells.length > 0);

	return {
		...table,
		column_count: 6,
		layout: {
			...table.layout,
			table_width_mm: table.layout?.table_width_mm || DEFAULT_BID_FORM_TABLE_WIDTH_MM,
			column_widths_mm: table.layout?.column_widths_mm?.length === 6
				? table.layout.column_widths_mm
				: DEFAULT_BID_FORM_COLUMN_WIDTHS_MM
		},
		rows
	};
}

function shouldRepairBidFormTable(table) {
	const allText = table.rows
		.flatMap((row) => row.cells.map((cell) => cell.text))
		.join('\n');
	const hasBidFormKeywords = /입\s*찰\s*서/.test(allText)
		&& /입\s*찰\s*가\s*액|입찰\s*보증금|참\s*가\s*번\s*호/.test(allText);
	const hasFlatRows = table.rows.some((row) => row.cells.length >= 4 && row.cells.every((cell) => cell.colspan === 1));

	return hasBidFormKeywords && hasFlatRows;
}

function makeBidFormRow(cells) {
	return { cells };
}

function makeBidFormCell(text, colspan = 1, options = {}) {
	return {
		text: cleanCellText(text),
		colspan,
		rowspan: options.rowspan || 1,
		header: Boolean(options.header),
		align: options.align || 'left',
		style: normalizeBidFormCellStyle({
			font_size_pt: options.fontSizePt,
			font_weight: options.fontWeight,
			height_mm: options.heightMm,
			text_align: options.align,
			background_color: options.backgroundColor
		})
	};
}

function makeAmountBidFormRow(label, rowText, fallbackValue) {
	const value = stripBidFormLabels(rowText, [
		new RegExp(label.replace(/\s+/g, '\\s*')),
		/입\s*찰\s*가\s*액/,
		/입찰\s*보증금/
	]) || fallbackValue;

	return makeBidFormRow([
		makeBidFormCell(label, 2, { header: true, align: 'center' }),
		makeBidFormCell(value, 4, { align: 'center' })
	]);
}

function makeLabelValueBidFormRow(label, value, { valueAlign = 'left' } = {}) {
	return makeBidFormRow([
		makeBidFormCell(label, 3, { header: true, align: 'center' }),
		makeBidFormCell(value, 3, { align: valueAlign })
	]);
}

function makeWideTextBidFormRow(label, value) {
	return makeBidFormRow([
		makeBidFormCell(label, 1, { header: true, align: 'center' }),
		makeBidFormCell(normalizeBidFormBulletText(value), 5, { align: 'left', fontSizePt: 10.3, heightMm: 20 })
	]);
}

function stripBidFormLabels(value, patterns) {
	let text = cleanCellText(value);
	patterns.forEach((pattern) => {
		text = text.replace(pattern, '');
	});
	return cleanCellText(text.replace(/^\s*[:：|-]+\s*/, ''));
}

function normalizeBidFormBulletText(value) {
	const text = cleanCellText(value);
	if (!text) return '';
	return text
		.replace(/\s+-\s+/g, '\n- ')
		.replace(/^\s*-\s*/, '- ')
		.trim();
}

function normalizeBidFormFields(fields, table) {
	if (!Array.isArray(fields)) return [];

	return fields
		.map((field) => ({
			key: normalizeFieldKey(field?.key),
			label: truncateText(cleanString(field?.label), 100),
			kind: normalizeFieldKind(field?.kind),
			row_index: Math.max(0, Math.round(clampNumber(field?.row_index, 0, table.rows.length - 1))),
			cell_index: Math.max(0, Math.round(clampNumber(field?.cell_index, 0, table.column_count - 1))),
			source_text: truncateText(cleanCellText(field?.source_text), 200)
		}))
		.filter((field) => field.key && field.label)
		.slice(0, 40);
}

function mergeBidFormFields(primaryFields, fallbackFields) {
	const fields = [];
	[...primaryFields, ...fallbackFields].forEach((field) => {
		if (!field?.key || fields.some((item) => item.key === field.key)) return;
		fields.push(field);
	});
	return fields.slice(0, 40);
}

function normalizeFieldKey(value) {
	return cleanString(value)
		.toLowerCase()
		.replace(/[^a-z0-9_]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.slice(0, 80);
}

function normalizeFieldKind(value) {
	const kind = cleanString(value);
	const allowed = new Set([
		'text',
		'date',
		'currency',
		'number',
		'business_number',
		'corporate_number',
		'phone',
		'address',
		'signature',
		'unknown'
	]);
	return allowed.has(kind) ? kind : 'unknown';
}

function findBidFormMarkdownTable(text) {
	const lines = String(text || '').split(/\r?\n/);
	const blocks = [];
	let current = [];

	for (const line of lines) {
		if (/^\s*\|.*\|\s*$/.test(line)) {
			current.push(line);
		} else if (current.length > 0) {
			blocks.push(current);
			current = [];
		}
	}
	if (current.length > 0) blocks.push(current);

	return blocks
		.filter((block) => block.join('\n').match(/입\s*찰\s*서/))
		.at(-1) || [];
}

function isMarkdownSeparatorRow(line) {
	return /^\s*\|[\s:|-]+\|\s*$/.test(line);
}

function parseMarkdownTableRow(line) {
	const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
	return trimmed.split('|').map((cell) => cell.trim());
}

function inferBidFormTitle(rows) {
	const titleCell = rows
		.flatMap((row) => row.cells)
		.find((cell) => /입\s*찰\s*서/.test(cell.text));
	return titleCell ? cleanString(titleCell.text) : '입찰서';
}

function inferBidFormSourceLabel(rows) {
	const firstCellText = rows[0]?.cells?.[0]?.text || '';
	return /별지|서식/.test(firstCellText) ? firstCellText : '';
}

function inferBidFormFields(rows) {
	const definitions = [
		{ key: 'participant_number', label: '참가번호', pattern: /참\s*가\s*번\s*호/, kind: 'text' },
		{ key: 'bid_title', label: '입찰명칭', pattern: /입찰\s*명칭/, kind: 'text' },
		{ key: 'bid_amount', label: '입찰가액', pattern: /입\s*찰\s*가\s*액/, kind: 'currency' },
		{ key: 'bid_deposit', label: '입찰보증금', pattern: /입찰\s*보증금/, kind: 'currency' },
		{ key: 'company_name', label: '상호(성명)', pattern: /상호\s*\(?성명\)?/, kind: 'text' },
		{ key: 'representative_name', label: '대표자', pattern: /대표자/, kind: 'text' },
		{ key: 'corporate_registration_number', label: '법인등록번호', pattern: /법인등록번호|생년월일/, kind: 'corporate_number' },
		{ key: 'business_registration_number', label: '사업자등록번호', pattern: /사업자등록번호/, kind: 'business_number' },
		{ key: 'address_phone', label: '주소(전화번호)', pattern: /주소\s*\(?전화번호\)?/, kind: 'address' },
		{ key: 'recipient', label: '귀중', pattern: /귀중/, kind: 'text' }
	];
	const fields = [];

	rows.forEach((row, rowIndex) => {
		row.cells.forEach((cell, cellIndex) => {
			const definition = definitions.find((item) => item.pattern.test(cell.text));
			if (!definition || fields.some((field) => field.key === definition.key)) return;

			fields.push({
				...definition,
				row_index: rowIndex,
				cell_index: Math.min(row.cells.length - 1, cellIndex + 1),
				source_text: cell.text
			});
		});
	});

	return fields;
}

async function extractBidFormFromHwpFile(file) {
	const { toJson } = await import('@ohah/hwpjs');
	const buffer = Buffer.from(await file.arrayBuffer());
	const parsed = JSON.parse(toJson(new Uint8Array(buffer)));
	const tables = collectHwpTables(parsed)
		.map((table) => convertHwpTableToBidForm(table, parsed?.doc_info))
		.filter((bidForm) => bidForm.detected);

	return tables.at(-1) || emptyBidForm();
}

function collectHwpTables(value, tables = []) {
	if (!value || typeof value !== 'object') return tables;
	if (Array.isArray(value)) {
		value.forEach((item) => collectHwpTables(item, tables));
		return tables;
	}

	if (value.attributes && Array.isArray(value.cells)) {
		tables.push(value);
	}

	Object.values(value).forEach((item) => collectHwpTables(item, tables));
	return tables;
}

function convertHwpTableToBidForm(table, docInfo = {}) {
	const attributes = table?.attributes || {};
	const columnCount = Math.max(1, Math.round(clampNumber(attributes.col_count, 1, 20)));
	const rowCount = Math.max(1, Math.round(clampNumber(attributes.row_count, 1, 80)));
	const rows = Array.from({ length: rowCount }, () => ({ cells: [] }));
	const columnWidths = inferHwpColumnWidths(table.cells || [], columnCount);

	(table.cells || []).forEach((cell) => {
		const cellAttributes = cell.cell_attributes || {};
		const rowIndex = Math.round(clampNumber(cellAttributes.row_address, 0, rowCount - 1));
		const columnIndex = Math.round(clampNumber(cellAttributes.col_address, 0, columnCount - 1));
		const text = extractHwpCellText(cell);
		const colspan = Math.max(1, Math.round(clampNumber(cellAttributes.col_span, 1, columnCount)));
		const rowspan = Math.max(1, Math.round(clampNumber(cellAttributes.row_span, 1, rowCount)));
		const align = inferHwpCellAlign(cell, docInfo)
			|| inferBidFormCellAlign(text, rowIndex, colspan, columnCount);

		rows[rowIndex].cells.push({
			text,
			colspan,
			rowspan,
			header: isBidFormHeaderCell(text, rowIndex, columnIndex, colspan, columnCount),
			align,
			style: buildHwpCellStyle(cell, text, rowIndex, colspan, columnCount, align),
			_columnIndex: columnIndex
		});
	});

	let normalizedRows = rows
		.map((row) => ({
			cells: row.cells
				.sort((a, b) => a._columnIndex - b._columnIndex)
				.map(({ _columnIndex, ...cell }) => cell)
		}))
		.filter((row) => row.cells.length > 0);

	if (!normalizedRows.some((row) => row.cells.some((cell) => /입\s*찰\s*서/.test(cell.text)))) {
		return emptyBidForm();
	}

	const sourceLabel = inferBidFormSourceLabel(normalizedRows);
	if (sourceLabel && normalizedRows[0]?.cells?.length === 1) {
		normalizedRows = normalizedRows.slice(1);
	}

	return normalizeBidFormExtraction({
		detected: true,
		title: inferBidFormTitle(normalizedRows),
		source_label: sourceLabel,
		table: {
			column_count: columnCount,
			layout: {
				table_width_mm: roundMm(hwpUnitToMm(sumNumbers(columnWidths))),
				column_widths_mm: columnWidths.map((width) => roundMm(hwpUnitToMm(width))),
				page_width_mm: DEFAULT_BID_FORM_PAGE_STYLE.widthMm,
				page_min_height_mm: DEFAULT_BID_FORM_PAGE_STYLE.minHeightMm,
				page_padding_top_mm: DEFAULT_BID_FORM_PAGE_STYLE.paddingTopMm,
				page_padding_right_mm: DEFAULT_BID_FORM_PAGE_STYLE.paddingRightMm,
				page_padding_bottom_mm: DEFAULT_BID_FORM_PAGE_STYLE.paddingBottomMm,
				page_padding_left_mm: DEFAULT_BID_FORM_PAGE_STYLE.paddingLeftMm,
				font_family: DEFAULT_BID_FORM_PAGE_STYLE.fontFamily,
				font_size_pt: DEFAULT_BID_FORM_PAGE_STYLE.fontSizePt,
				line_height: DEFAULT_BID_FORM_PAGE_STYLE.lineHeight
			},
			rows: normalizedRows
		},
		fields: inferBidFormFields(normalizedRows),
		notes: [],
		confidence: 0.94
	});
}

function inferHwpColumnWidths(cells, columnCount) {
	const widths = Array.from({ length: columnCount }, () => 0);
	const weights = Array.from({ length: columnCount }, () => 0);

	cells.forEach((cell) => {
		const attributes = cell?.cell_attributes || {};
		const col = Math.round(clampNumber(attributes.col_address, 0, columnCount - 1));
		const span = Math.max(1, Math.round(clampNumber(attributes.col_span, 1, columnCount)));
		const width = Number(attributes.width);
		if (!Number.isFinite(width) || width <= 0) return;

		const widthPerColumn = width / span;
		for (let index = col; index < Math.min(columnCount, col + span); index += 1) {
			widths[index] += widthPerColumn;
			weights[index] += 1;
		}
	});

	return widths.map((width, index) => {
		if (weights[index] > 0) return width / weights[index];
		return DEFAULT_BID_FORM_COLUMN_WIDTHS_MM[index]
			? DEFAULT_BID_FORM_COLUMN_WIDTHS_MM[index] * HWP_UNITS_PER_MM
			: (DEFAULT_BID_FORM_TABLE_WIDTH_MM / columnCount) * HWP_UNITS_PER_MM;
	});
}

function inferHwpCellAlign(cell, docInfo = {}) {
	const paragraph = cell?.paragraphs?.[0];
	const shapeId = paragraph?.shape_id;
	const align = docInfo?.para_shapes?.[shapeId]?.attributes1?.align;
	if (align === 'center') return 'center';
	if (align === 'right') return 'right';
	if (align === 'left') return 'left';
	return '';
}

function buildHwpCellStyle(cell, text, rowIndex, colspan, columnCount, align) {
	const attributes = cell?.cell_attributes || {};
	const widthMm = hwpUnitToMm(attributes.width);
	const heightMm = hwpUnitToMm(attributes.height);
	const margins = attributes.margin || {};
	const inferred = inferBidFormRenderCellStyle(
		{ text, colspan, align },
		rowIndex,
		attributes.col_address || 0,
		columnCount
	);

	return normalizeBidFormCellStyle({
		width_mm: widthMm,
		height_mm: heightMm,
		padding_top_mm: hwpUnitToMm(margins.top) || inferred.paddingMm.top,
		padding_right_mm: hwpUnitToMm(margins.right) || inferred.paddingMm.right,
		padding_bottom_mm: hwpUnitToMm(margins.bottom) || inferred.paddingMm.bottom,
		padding_left_mm: hwpUnitToMm(margins.left) || inferred.paddingMm.left,
		font_size_pt: inferred.fontSizePt,
		font_weight: inferred.fontWeight,
		line_height: inferred.lineHeight,
		text_align: align || inferred.textAlign,
		border_width_px: 1
	});
}

function hwpUnitToMm(value) {
	const number = Number(value);
	if (!Number.isFinite(number) || number <= 0) return 0;
	return roundMm(number / HWP_UNITS_PER_MM);
}

function extractHwpCellText(cell) {
	return (cell?.paragraphs || [])
		.map((paragraph) => (paragraph.records || [])
			.filter((record) => record.type === 'para_text' && typeof record.text === 'string')
			.map((record) => record.text.replace(/\u0000/g, ''))
			.join(''))
		.map((line) => line.trim())
		.filter(Boolean)
		.join('\n')
		.trim();
}

function isBidFormHeaderCell(text, rowIndex, columnIndex, colspan, columnCount) {
	return rowIndex <= 1
		|| colspan >= columnCount
		|| columnIndex === 0
		|| /입\s*찰\s*자|기재방법|대표자|입찰명칭/.test(text);
}

function inferBidFormCellAlign(text, rowIndex, colspan, columnCount) {
	if (rowIndex <= 1 || colspan >= columnCount || /입\s*찰\s*서|귀중|입\s*찰\s*자|기재방법/.test(text)) {
		return 'center';
	}
	return 'left';
}

function bidFormTableContainsText(bidForm, text) {
	const needle = cleanComparableText(text);
	if (!needle) return false;

	return bidForm.table.rows.some((row) => row.cells.some((cell) => cleanComparableText(cell.text) === needle));
}

function cleanComparableText(value) {
	return String(value || '').replace(/\s+/g, ' ').trim();
}

function emptyBidForm() {
	return {
		detected: false,
		title: '',
		source_label: '',
		table: {
			column_count: 0,
			rows: []
		},
		fields: [],
		notes: [],
		confidence: 0
	};
}

function normalizeItemsInfo(items) {
	if (!Array.isArray(items)) return [];

	return items
		.map((item) => ({
			weight_type: item?.weight_type === 'kg' ? 'kg' : 'passenger',
			weight_value: clampNumber(item?.weight_value, 0, 1000000),
			floors: Math.max(0, Math.round(clampNumber(item?.floors, 0, 200))),
			quantity: Math.max(1, Math.round(clampNumber(item?.quantity, 1, 10000))),
			evidence: cleanString(item?.evidence)
		}))
		.filter((item) => item.quantity > 0 && (item.weight_value > 0 || item.floors > 0));
}

function normalizeImportantDates(items) {
	if (!Array.isArray(items)) return [];

	return items
		.map((item) => ({
			label: cleanString(item?.label),
			date: normalizeDate(item?.date),
			raw: cleanString(item?.raw)
		}))
		.filter((item) => item.label || item.date || item.raw)
		.slice(0, 12);
}

function normalizeSections(sections) {
	if (!Array.isArray(sections)) return [];

	return sections
		.map((section) => ({
			title: cleanString(section?.title),
			items: normalizeStringArray(section?.items).slice(0, 12)
		}))
		.filter((section) => section.title && section.items.length > 0)
		.slice(0, 8);
}

function normalizeStringArray(value) {
	if (!Array.isArray(value)) return [];
	return value.map(cleanString).filter(Boolean).slice(0, 20);
}

function cleanString(value) {
	return String(value || '')
		.replace(/\s+/g, ' ')
		.trim();
}

function cleanCellText(value) {
	return String(value || '')
		.replace(/\r/g, '')
		.split('\n')
		.map((line) => line.trim())
		.join('\n')
		.trim();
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

function escapeHtml(value) {
	return String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function escapeAttribute(value) {
	return escapeHtml(value).replace(/`/g, '&#96;');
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
	return code === 'model_not_found'
		|| /does not exist|do not have access|model.*not.*found/i.test(message);
}
