/**
 * 산출 내역서를 새 창에서 인쇄(또는 PDF로 저장).
 *
 * 모달 내부에서 window.print() 직접 호출 시 발생하는 문제 회피:
 * - 모달의 position:fixed/flex 컨테이너로 인한 print-target 위치 어긋남
 * - visibility:hidden 토글이 일부 브라우저에서 빈 페이지로 출력되는 현상
 * - .a4-preview의 overflow:hidden + min-height에 의한 컨텐츠 클리핑
 *
 * 새 창은 산출 내역서 본문 + 오버레이 이미지만 담은 깔끔한 단일 페이지로 구성.
 */
export function printEstimateInNewWindow({ html, overlayImages = [], title = '산출내역서' }) {
	if (typeof window === 'undefined' || !html) return;

	const overlayHtml = (Array.isArray(overlayImages) ? overlayImages : [])
		.filter((o) => o?.url)
		.map(
			(o) =>
				`<img src="${escapeAttr(o.url)}" alt="" style="position:absolute;left:${num(o.x)}px;top:${num(o.y)}px;width:${num(o.width)}px;height:${num(o.height)}px;z-index:${num(o.z, 10)};object-fit:contain;" />`
		)
		.join('');

	const printWin = window.open('', '_blank', 'width=900,height=1100');
	if (!printWin) {
		alert('팝업이 차단되었습니다. 브라우저 팝업 차단을 해제하고 다시 시도해주세요.');
		return;
	}

	const docHtml = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
/* @page 마진을 0으로 두고, .estimate-doc의 padding으로 여백 처리.
 * → 모달 미리보기(.a4-preview)의 좌표계와 정확히 일치 (오버레이 도장 위치 동일) */
@page { size: A4 portrait; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
body {
	font-family: 'Pretendard', 'Noto Sans KR', 'Malgun Gothic', -apple-system, BlinkMacSystemFont, sans-serif;
	font-size: 11pt;
	line-height: 1.45;
	color: #1f2937;
	-webkit-font-smoothing: antialiased;
}
/* 모달 미리보기 .a4-preview와 동일한 구조 — 오버레이 좌표 호환성 보장 */
.estimate-doc {
	position: relative;
	width: 210mm;
	min-height: 297mm;
	padding: 15mm;
	margin: 0;
	box-sizing: border-box;
	background: #fff;
}
/* 외부 wrapper(max-w-* 등) 무력화 — 페이지가 너비를 책임짐 */
.estimate-doc > div,
.estimate-doc [class*="max-w-"] {
	max-width: none !important;
	width: 100% !important;
	margin-left: 0 !important;
	margin-right: 0 !important;
	padding-left: 0 !important;
	padding-right: 0 !important;
}
.estimate-doc .text-xs,
.estimate-doc .text-sm,
.estimate-doc .text-base { font-size: inherit !important; }

.estimate-doc h1 { font-size: 18pt; font-weight: 700; text-align: center; margin: 0 0 10pt; }
.estimate-doc h2 { font-size: 14pt; font-weight: 700; text-align: center; margin: 4pt 0 8pt; }
.estimate-doc h3 { font-size: 12pt; font-weight: 700; margin: 4pt 0 6pt; }
.estimate-doc p { margin: 4pt 0; }

.estimate-doc table {
	border-collapse: collapse;
	width: 100%;
	table-layout: fixed;
	font-size: 10pt;
	background: #fff;
	margin: 6pt 0;
}
.estimate-doc td,
.estimate-doc th {
	border: 0.5pt solid #94a3b8;
	padding: 4pt 6pt;
	vertical-align: middle;
	line-height: 1.4;
	word-break: keep-all;
	overflow-wrap: break-word;
}
.estimate-doc th {
	background: #f1f5f9;
	font-weight: 600;
	color: #334155;
	text-align: center;
}
.estimate-doc td[data-t='n'] {
	text-align: right;
	font-variant-numeric: tabular-nums;
}
.estimate-doc td[data-t='d'] { text-align: center; }

/* 표 페이지 나눔 친화적 처리 */
.estimate-doc table { page-break-inside: auto; }
.estimate-doc tr { page-break-inside: avoid; page-break-after: auto; }
.estimate-doc thead { display: table-header-group; }

/* 템플릿 토큰 — 인쇄 시 dashed 보더/배경 제거하여 깔끔하게 */
.estimate-doc .template-token {
	display: inline;
	padding: 0;
	background: transparent;
	color: inherit;
	border: 0;
	font-family: inherit;
	font-size: inherit;
}

/* 색상/배경 보존 (합계행 강조 등) */
* {
	-webkit-print-color-adjust: exact !important;
	print-color-adjust: exact !important;
	color-adjust: exact !important;
}
</style>
</head>
<body>
<div class="estimate-doc">
${html}
${overlayHtml}
</div>
</body>
</html>`;

	try {
		printWin.document.open();
		printWin.document.write(docHtml);
		printWin.document.close();
	} catch (err) {
		console.error('[printEstimate] document write failed:', err);
		printWin.close();
		return;
	}

	// 이미지 로딩 완료 후 인쇄 트리거
	const triggerPrint = () => {
		try {
			printWin.focus();
			printWin.print();
		} catch (err) {
			console.error('[printEstimate] print failed:', err);
		}
		// 인쇄 다이얼로그가 닫힌 후 창 자동 닫기 (브라우저 지원 시)
		const closeWin = () => {
			try { printWin.close(); } catch (_) {}
		};
		try { printWin.addEventListener('afterprint', closeWin); } catch (_) {}
		// fallback: 30초 뒤 강제 닫기 (사용자가 인쇄 다이얼로그 미완료 시)
		setTimeout(closeWin, 30000);
	};

	const images = printWin.document.images;
	if (!images || images.length === 0) {
		setTimeout(triggerPrint, 200);
		return;
	}

	let pending = images.length;
	const handle = () => {
		pending--;
		if (pending <= 0) setTimeout(triggerPrint, 150);
	};

	Array.from(images).forEach((img) => {
		if (img.complete && img.naturalWidth > 0) {
			handle();
		} else {
			img.addEventListener('load', handle, { once: true });
			img.addEventListener('error', handle, { once: true });
		}
	});

	// 안전장치: 5초 안에 모든 이미지 로드 못 해도 강제 인쇄
	setTimeout(() => {
		if (pending > 0) {
			pending = 0;
			triggerPrint();
		}
	}, 5000);
}

/**
 * 입찰서 양식 HTML을 새 창에서 인쇄한다.
 * bid_form renderer가 이미 A4 크기/여백/표 스타일을 inline style로 갖고 있으므로
 * 추가 wrapper padding을 넣지 않고 그대로 출력한다.
 */
export function printBidFormInNewWindow({ html, title = '입찰서' }) {
	if (typeof window === 'undefined' || !html) return;

	const printWin = window.open('', '_blank', 'width=900,height=1100');
	if (!printWin) {
		alert('팝업이 차단되었습니다. 브라우저 팝업 차단을 해제하고 다시 시도해주세요.');
		return;
	}

	const docHtml = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
@page { size: A4 portrait; margin: 0; }
html, body { margin: 0; padding: 0; background: #fff; }
body {
	font-family: 'Batang', 'BatangChe', 'Noto Serif KR', 'Malgun Gothic', serif;
	color: #111;
	-webkit-font-smoothing: antialiased;
}
.bid-form-print-root {
	width: 210mm;
	min-height: 297mm;
	margin: 0 auto;
	background: #fff;
}
.bid-form-print-root .bid-form-faithful {
	margin: 0 auto !important;
	box-shadow: none !important;
}
* {
	-webkit-print-color-adjust: exact !important;
	print-color-adjust: exact !important;
	color-adjust: exact !important;
}
</style>
</head>
<body>
<div class="bid-form-print-root">
${html}
</div>
</body>
</html>`;

	try {
		printWin.document.open();
		printWin.document.write(docHtml);
		printWin.document.close();
	} catch (err) {
		console.error('[printBidForm] document write failed:', err);
		printWin.close();
		return;
	}

	setTimeout(() => {
		try {
			printWin.focus();
			printWin.print();
		} catch (err) {
			console.error('[printBidForm] print failed:', err);
		}
		const closeWin = () => {
			try { printWin.close(); } catch (_) {}
		};
		try { printWin.addEventListener('afterprint', closeWin); } catch (_) {}
		setTimeout(closeWin, 30000);
	}, 200);
}

function escapeHtml(v) {
	return String(v ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

function escapeAttr(v) {
	return String(v ?? '')
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;');
}

function num(v, def = 0) {
	const n = Number(v);
	return Number.isFinite(n) ? n : def;
}
