/**
 * 서버 API를 통한 DOCX 다운로드 유틸리티
 */

/**
 * 서버 API로 마크다운을 DOCX로 변환하여 다운로드
 * @param {string} markdown - 마크다운 텍스트
 * @param {string} filename - 다운로드 파일명
 */
export async function downloadContractAsDocx(markdown, filename) {
	const response = await fetch("/api/contracts/docx", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ markdown, filename }),
	});

	if (!response.ok) {
		const err = await response.json();
		throw new Error(err.error || "DOCX 생성 실패");
	}

	const blob = await response.blob();
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	URL.revokeObjectURL(url);
}
