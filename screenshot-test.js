import { chromium } from 'playwright';

async function takeScreenshots() {
	const browser = await chromium.launch({ headless: false, slowMo: 500 });
	const page = await browser.newPage();

	try {
		console.log('페이지 접속 중...');
		// 실제 존재하는 항목 ID로 접근
		await page.goto('http://localhost:5173/admin/items');
		await page.waitForLoadState('networkidle');

		console.log('아이템 목록 페이지 캡처...');
		await page.screenshot({ path: 'items-list.png', fullPage: true });

		// 첫 번째 항목의 "수정" 버튼 클릭
		const editButton = page.locator('a[href*="/admin/items/"]:has-text("수정")').first();
		if (await editButton.count() > 0) {
			await editButton.click();
			await page.waitForLoadState('networkidle');

			console.log('상품 수정 페이지 캡처...');
			await page.screenshot({ path: 'edit-page.png', fullPage: true });

			// 계산기 버튼 찾기
			const calculatorButtons = page.locator('button[aria-label="비율 계산기 열기"]');
			const buttonCount = await calculatorButtons.count();

			console.log(`발견된 계산기 버튼: ${buttonCount}개`);

			if (buttonCount > 0) {
				console.log('첫 번째 계산기 버튼 클릭...');
				await calculatorButtons.first().click();
				await page.waitForTimeout(1000);

				console.log('계산기 다이얼로그 캡처...');
				await page.screenshot({ path: 'calculator-dialog.png', fullPage: true });

				// 값 입력
				console.log('계산기에 값 입력...');
				await page.fill('#total-weight', '1000');
				await page.fill('#metal-weight', '700');
				await page.waitForTimeout(1000);

				console.log('입력 완료 후 캡처...');
				await page.screenshot({ path: 'calculator-with-values.png', fullPage: true });

				// 적용 버튼 클릭
				const applyButton = page.locator('button:has-text("적용")');
				if (await applyButton.isEnabled()) {
					console.log('적용 버튼 클릭...');
					await applyButton.click();
					await page.waitForTimeout(1000);

					console.log('적용 후 페이지 캡처...');
					await page.screenshot({ path: 'after-apply.png', fullPage: true });
				}
			}
		} else {
			console.log('수정 버튼을 찾을 수 없습니다.');
		}

	} catch (error) {
		console.error('스크린샷 테스트 오류:', error);
		await page.screenshot({ path: 'error.png', fullPage: true });
	} finally {
		await browser.close();
	}
}

takeScreenshots();