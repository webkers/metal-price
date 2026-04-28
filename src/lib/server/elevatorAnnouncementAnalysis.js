import { env } from '$env/dynamic/private';
import { extractTextFromFile } from '$lib/server/documentParser.js';

export const ANNOUNCEMENT_ANALYSIS_SCHEMA_VERSION = 2;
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

const ANNOUNCEMENT_EXTRACTION_SCHEMA = {
	type: 'object',
	additionalProperties: false,
	required: ['extracted_fields', 'document', 'warnings', 'confidence'],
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

	const extraction = normalizeAnnouncementExtraction(parsed);
	const content = extractedText.trim() || formatPlainTextFromExtraction(extraction);

	return {
		announcement_content: content,
		announcement_content_html: renderAnnouncementHtmlFromExtraction(extraction),
		announcement_extract_json: {
			...extraction,
			meta: {
				schema_version: ANNOUNCEMENT_ANALYSIS_SCHEMA_VERSION,
				source_file_name: file.name,
				source_file_type: extension,
				model_used: model,
				local_text_extracted: Boolean(extractedText.trim())
			}
		},
		source_file_name: file.name,
		source_file_type: extension,
		model_used: model,
		warnings: [...warnings, ...extraction.warnings].filter(Boolean)
	};
}

async function createOpenAIAnnouncementResponse({ model, file, extension, extractedText }) {
	const content = [
		{
			type: 'input_text',
			text: buildExtractionPrompt({ extension, extractedText })
		}
	];

	if (DIRECT_FILE_EXTENSIONS.has(extension)) {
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
