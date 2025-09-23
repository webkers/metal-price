import { chromium } from 'playwright';

async function testRatioCalculator() {
	const browser = await chromium.launch({ headless: false });
	const page = await browser.newPage();

	try {
		console.log('개발 서버 연결 중...');
		await page.goto('http://localhost:5173/admin/items/e53c17fd-8568-430b-9d37-f5e5e92349b1');

		// 페이지 로딩 대기
		await page.waitForLoadState('networkidle');

		console.log('페이지 캡처 중...');
		await page.screenshot({ path: 'before-calculator.png', fullPage: true });

		// 첫 번째 비율 계산기 버튼 찾기
		const calculatorButton = page.locator('button[aria-label="비율 계산기 열기"]').first();

		if (await calculatorButton.count() > 0) {
			console.log('비율 계산기 버튼 클릭...');
			await calculatorButton.click();

			// 다이얼로그 열림 대기
			await page.waitForSelector('[role="dialog"]');

			console.log('계산기 다이얼로그 캡처...');
			await page.screenshot({ path: 'calculator-dialog.png', fullPage: true });

			// 값 입력 테스트
			console.log('값 입력 중...');
			await page.fill('#total-weight', '1000');
			await page.fill('#metal-weight', '700');

			// 계산 결과 확인
			await page.waitForTimeout(1000); // 계산 결과 업데이트 대기

			const calculatedRatio = await page.textContent('.text-lg.font-bold.text-blue-900');
			console.log('계산된 비율:', calculatedRatio);

			console.log('계산 결과 캡처...');
			await page.screenshot({ path: 'calculator-result.png', fullPage: true });

			// 적용 버튼 클릭
			console.log('적용 버튼 클릭...');
			await page.click('button:has-text("적용")');

			// 다이얼로그 닫힘 대기
			await page.waitForSelector('[role="dialog"]', { state: 'detached' });

			console.log('적용 후 페이지 캡처...');
			await page.screenshot({ path: 'after-calculator.png', fullPage: true });

			console.log('테스트 완료!');
		} else {
			console.log('비율 계산기 버튼을 찾을 수 없습니다.');
		}

	} catch (error) {
		console.error('테스트 중 오류 발생:', error);
		await page.screenshot({ path: 'error-screenshot.png', fullPage: true });
	} finally {
		await browser.close();
	}
}

testRatioCalculator();