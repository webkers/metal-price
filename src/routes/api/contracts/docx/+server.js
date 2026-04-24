import { json } from "@sveltejs/kit";
import { marked } from "marked";
import HTMLtoDOCX from "html-to-docx";

const CONTRACT_STYLES = `
	* { font-family: 'Malgun Gothic', 'Noto Sans KR', sans-serif; font-size: 12pt; color: #000; }
	h1 { text-align: center; font-size: 24pt; font-weight: bold; margin: 1.5em 0 2em 0; border-bottom: 2px solid #000; padding-bottom: 0.5em; }
	h2 { font-size: 14pt; font-weight: bold; margin: 1.5em 0 0.5em 0; }
	h3 { font-size: 12pt; font-weight: bold; margin: 1em 0 0.5em 0; }
	p { margin: 0.8em 0; line-height: 1.8; text-align: justify; }
	ul, ol { margin: 0.5em 0; padding-left: 2em; }
	li { margin: 0.3em 0; line-height: 1.6; }
	table { width: 100%; border-collapse: collapse; margin: 1em 0; }
	th, td { border: 1px solid #333; padding: 10px; text-align: left; vertical-align: top; }
	th { background-color: #f5f5f5; font-weight: bold; }
	strong { font-weight: bold; }
	hr { margin: 2em 0; border: none; border-top: 1px solid #ccc; }
`;

export async function POST({ request }) {
	try {
		const { markdown, filename } = await request.json();

		if (!markdown) {
			return json({ error: "마크다운 내용이 필요합니다." }, { status: 400 });
		}

		const htmlContent = marked.parse(markdown);
		const fullHtml = `<!DOCTYPE html><html><head><style>${CONTRACT_STYLES}</style></head><body>${htmlContent}</body></html>`;

		const docxBuffer = await HTMLtoDOCX(fullHtml, null, {
			font: "Malgun Gothic",
			fontSize: 24,
			margins: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
		});

		return new Response(docxBuffer, {
			headers: {
				"Content-Type":
					"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
				"Content-Disposition": `attachment; filename="${encodeURIComponent(filename || "contract.docx")}"`,
			},
		});
	} catch (e) {
		console.error("DOCX 생성 오류:", e);
		return json(
			{ error: "DOCX 생성 중 오류가 발생했습니다." },
			{ status: 500 },
		);
	}
}
