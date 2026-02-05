/**
 * 마크다운을 DOCX 문서로 변환하는 유틸리티
 */

import {
	Document,
	Packer,
	Paragraph,
	TextRun,
	HeadingLevel,
	Table,
	TableRow,
	TableCell,
	WidthType,
	AlignmentType,
	BorderStyle,
	convertInchesToTwip,
} from "docx";

/**
 * 마크다운 텍스트를 TextRun 배열로 파싱 (볼드, 이탤릭 지원)
 * @param {string} text
 * @returns {TextRun[]}
 */
function parseInlineFormatting(text) {
	const runs = [];
	// 간단한 정규식으로 **bold**, *italic* 처리
	const regex = /(\*\*(.+?)\*\*|\*(.+?)\*|([^*]+))/g;
	let match;

	while ((match = regex.exec(text)) !== null) {
		if (match[2]) {
			// **bold**
			runs.push(new TextRun({ text: match[2], bold: true }));
		} else if (match[3]) {
			// *italic*
			runs.push(new TextRun({ text: match[3], italics: true }));
		} else if (match[4]) {
			// 일반 텍스트
			runs.push(new TextRun({ text: match[4] }));
		}
	}

	if (runs.length === 0) {
		runs.push(new TextRun({ text }));
	}

	return runs;
}

/**
 * 마크다운 테이블을 docx Table로 변환
 * @param {string[]} lines - 테이블 라인 배열
 * @returns {{ table: Table, endIndex: number }}
 */
function parseTable(lines) {
	const tableRows = [];
	let endIndex = 0;

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i].trim();

		// 테이블 구분선(---)은 건너뛰기
		if (line.match(/^\|[-:\s|]+\|$/)) {
			endIndex = i;
			continue;
		}

		// 테이블 행 파싱
		if (line.startsWith("|") && line.endsWith("|")) {
			const cells = line
				.slice(1, -1)
				.split("|")
				.map((cell) => cell.trim());

			const isHeader = i === 0;

			tableRows.push(
				new TableRow({
					children: cells.map(
						(cellText) =>
							new TableCell({
								children: [
									new Paragraph({
										children: parseInlineFormatting(cellText),
										alignment: AlignmentType.LEFT,
									}),
								],
								shading: isHeader
									? { fill: "F5F5F5" }
									: undefined,
							}),
					),
				}),
			);
			endIndex = i;
		} else {
			// 테이블 끝
			break;
		}
	}

	const table = new Table({
		rows: tableRows,
		width: {
			size: 100,
			type: WidthType.PERCENTAGE,
		},
	});

	return { table, endIndex };
}

/**
 * 마크다운 문자열을 docx Document 객체로 변환
 * @param {string} markdown - 마크다운 텍스트
 * @param {Object} options - 옵션
 * @param {string} [options.title] - 문서 제목
 * @returns {Document}
 */
export function markdownToDocx(markdown, options = {}) {
	const lines = markdown.split("\n");
	const children = [];

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const trimmedLine = line.trim();

		// 빈 줄
		if (!trimmedLine) {
			continue;
		}

		// H1 - H6
		const headingMatch = trimmedLine.match(/^(#{1,6})\s+(.+)$/);
		if (headingMatch) {
			const level = headingMatch[1].length;
			const text = headingMatch[2];

			const headingLevels = {
				1: HeadingLevel.HEADING_1,
				2: HeadingLevel.HEADING_2,
				3: HeadingLevel.HEADING_3,
				4: HeadingLevel.HEADING_4,
				5: HeadingLevel.HEADING_5,
				6: HeadingLevel.HEADING_6,
			};

			children.push(
				new Paragraph({
					text: text,
					heading: headingLevels[level],
					alignment:
						level === 1 ? AlignmentType.CENTER : AlignmentType.LEFT,
					spacing: {
						before: level === 1 ? 400 : 240,
						after: level === 1 ? 200 : 120,
					},
				}),
			);
			continue;
		}

		// 수평선
		if (trimmedLine.match(/^[-*_]{3,}$/)) {
			children.push(
				new Paragraph({
					border: {
						bottom: {
							color: "CCCCCC",
							space: 1,
							style: BorderStyle.SINGLE,
							size: 6,
						},
					},
					spacing: { before: 200, after: 200 },
				}),
			);
			continue;
		}

		// 테이블 시작 감지
		if (trimmedLine.startsWith("|") && trimmedLine.endsWith("|")) {
			const tableLines = [];
			let j = i;
			while (j < lines.length) {
				const tLine = lines[j].trim();
				if (tLine.startsWith("|") && tLine.endsWith("|")) {
					tableLines.push(tLine);
					j++;
				} else if (tLine.match(/^\|[-:\s|]+\|$/)) {
					tableLines.push(tLine);
					j++;
				} else {
					break;
				}
			}

			if (tableLines.length > 0) {
				const { table } = parseTable(tableLines);
				children.push(table);
				i = i + tableLines.length - 1;
				continue;
			}
		}

		// 순서 없는 목록
		const ulMatch = trimmedLine.match(/^[-*+]\s+(.+)$/);
		if (ulMatch) {
			children.push(
				new Paragraph({
					children: parseInlineFormatting(ulMatch[1]),
					bullet: {
						level: 0,
					},
					spacing: { before: 60, after: 60 },
				}),
			);
			continue;
		}

		// 순서 있는 목록
		const olMatch = trimmedLine.match(/^\d+\.\s+(.+)$/);
		if (olMatch) {
			children.push(
				new Paragraph({
					children: parseInlineFormatting(olMatch[1]),
					numbering: {
						reference: "default-numbering",
						level: 0,
					},
					spacing: { before: 60, after: 60 },
				}),
			);
			continue;
		}

		// 일반 단락
		children.push(
			new Paragraph({
				children: parseInlineFormatting(trimmedLine),
				alignment: AlignmentType.JUSTIFIED,
				spacing: { before: 100, after: 100, line: 360 },
			}),
		);
	}

	const doc = new Document({
		styles: {
			default: {
				document: {
					run: {
						font: "맑은 고딕",
						size: 24, // 12pt = 24 half-points
					},
				},
				heading1: {
					run: {
						font: "맑은 고딕",
						size: 36, // 18pt
						bold: true,
					},
				},
				heading2: {
					run: {
						font: "맑은 고딕",
						size: 28, // 14pt
						bold: true,
					},
				},
				heading3: {
					run: {
						font: "맑은 고딕",
						size: 24, // 12pt
						bold: true,
					},
				},
			},
		},
		numbering: {
			config: [
				{
					reference: "default-numbering",
					levels: [
						{
							level: 0,
							format: "decimal",
							text: "%1.",
							alignment: AlignmentType.LEFT,
							style: {
								paragraph: {
									indent: {
										left: convertInchesToTwip(0.5),
										hanging: convertInchesToTwip(0.25),
									},
								},
							},
						},
					],
				},
			],
		},
		sections: [
			{
				properties: {
					page: {
						margin: {
							top: convertInchesToTwip(1),
							right: convertInchesToTwip(1),
							bottom: convertInchesToTwip(1),
							left: convertInchesToTwip(1),
						},
					},
				},
				children: children,
			},
		],
	});

	return doc;
}

/**
 * docx Document를 파일로 다운로드
 * @param {Document} doc - docx Document 객체
 * @param {string} filename - 파일명 (확장자 포함)
 */
export async function downloadDocxFile(doc, filename) {
	// 브라우저 환경에서는 toBlob() 사용 (toBuffer()는 Node.js 전용)
	const blob = await Packer.toBlob(doc);

	// 다운로드 트리거
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	URL.revokeObjectURL(url);
}
