/**
 * 문서 파싱 유틸리티
 * PDF, DOCX, HWP 파일에서 텍스트 추출
 */

// pdf-parse는 Vercel 서버리스 환경에서 정적 import 시 실패하므로 동적 import 사용

/** @type {string[]} */
export const SUPPORTED_EXTENSIONS = ['pdf', 'doc', 'docx', 'hwp'];

/** @type {number} */
export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

/**
 * 파일 확장자 추출
 * @param {string} filename
 * @returns {string}
 */
function getExtension(filename) {
	return filename.split('.').pop()?.toLowerCase() || '';
}

/**
 * 추출된 텍스트 정리 (불필요한 공백/탭 제거)
 * @param {string} text
 * @returns {string}
 */
function cleanExtractedText(text) {
	return text
		// 탭을 공백으로 변환
		.replace(/\t/g, ' ')
		// 연속된 공백을 하나로
		.replace(/ {2,}/g, ' ')
		// 각 줄의 앞뒤 공백 제거
		.split('\n')
		.map(line => line.trim())
		.join('\n')
		// 3개 이상 연속된 빈 줄을 2개로
		.replace(/\n{3,}/g, '\n\n');
}

/**
 * PDF 텍스트 추출 (pdf-parse v2.x API)
 * @param {Buffer} buffer
 * @returns {Promise<string>}
 */
async function extractPdf(buffer) {
	// 동적 import로 Vercel 서버리스 환경 호환성 확보
	const pdfParseModule = await import('pdf-parse');
	const PDFParse = pdfParseModule.PDFParse || pdfParseModule.default?.PDFParse || pdfParseModule.default;

	const parser = new PDFParse({ data: buffer });
	const textResult = await parser.getText({
		cellSeparator: ' ',  // 탭 대신 공백 사용
		pageJoiner: '\n\n--- 페이지 page_number / total_number ---\n\n'
	});
	await parser.destroy();
	return cleanExtractedText(textResult.text);
}

/**
 * DOCX 텍스트 추출
 * @param {Buffer} buffer
 * @returns {Promise<string>}
 */
async function extractDocx(buffer) {
	// mammoth는 CommonJS 모듈이므로 dynamic import 사용
	const mammoth = await import('mammoth');
	const result = await mammoth.default.extractRawText({ buffer });
	return result.value;
}

/**
 * HWP 텍스트 추출 (@ohah/hwpjs 사용)
 * @param {Buffer} buffer
 * @returns {Promise<string>}
 */
async function extractHwp(buffer) {
	try {
		const { toMarkdown } = await import('@ohah/hwpjs');
		const uint8Array = new Uint8Array(buffer);
		const { markdown } = toMarkdown(uint8Array);
		return cleanExtractedText(markdown);
	} catch (error) {
		throw new Error(`HWP 파일 파싱 실패: ${error.message}`);
	}
}

/**
 * 파일에서 텍스트 추출
 * @param {File} file - 업로드된 파일
 * @returns {Promise<{success: boolean, content?: string, error?: string}>}
 */
export async function extractTextFromFile(file) {
	try {
		// 파일 크기 검증
		if (file.size > MAX_FILE_SIZE) {
			return {
				success: false,
				error: `파일 크기가 ${MAX_FILE_SIZE / 1024 / 1024}MB를 초과합니다.`
			};
		}

		const extension = getExtension(file.name);

		// 확장자 검증
		if (!SUPPORTED_EXTENSIONS.includes(extension)) {
			return {
				success: false,
				error: `지원하지 않는 파일 형식입니다. 지원 형식: ${SUPPORTED_EXTENSIONS.join(', ')}`
			};
		}

		// DOC 파일 안내
		if (extension === 'doc') {
			return {
				success: false,
				error: 'DOC 형식은 지원하지 않습니다. DOCX로 변환 후 업로드해주세요.'
			};
		}

		const arrayBuffer = await file.arrayBuffer();
		const buffer = Buffer.from(arrayBuffer);

		let content = '';

		switch (extension) {
			case 'pdf':
				content = await extractPdf(buffer);
				break;
			case 'docx':
				content = await extractDocx(buffer);
				break;
			case 'hwp':
				content = await extractHwp(buffer);
				break;
			default:
				return {
					success: false,
					error: `지원하지 않는 파일 형식: ${extension}`
				};
		}

		// 빈 내용 체크
		if (!content || content.trim().length === 0) {
			return {
				success: false,
				error: '파일에서 텍스트를 추출할 수 없습니다. 파일 내용을 확인해주세요.'
			};
		}

		return {
			success: true,
			content: content.trim()
		};
	} catch (error) {
		console.error('문서 파싱 에러:', error);
		return {
			success: false,
			error: `파일 처리 중 오류가 발생했습니다: ${error.message}`
		};
	}
}
