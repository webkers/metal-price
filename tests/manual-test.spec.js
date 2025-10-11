import { test, expect } from '@playwright/test';

/**
 * 수동 테스트 스크립트
 *
 * 관리자 계정으로 로그인하여 실제 페이지들을 테스트합니다.
 */

const ADMIN_EMAIL = 'nalriblus@naver.com';
const ADMIN_PASSWORD = 'bootskim2025!';

test.describe('입고 관리 수동 테스트', () => {

	test('관리자 로그인 및 입고 관리 페이지 접근', async ({ page }) => {
		// 관리자 로그인 페이지로 이동
		await page.goto('/admin/login');

		console.log('로그인 페이지 로드됨');

		// 로그인 폼 찾기
		const emailInput = page.locator('input[type="email"]');
		const passwordInput = page.locator('input[type="password"]');
		const submitButton = page.locator('button[type="submit"]');

		// 로그인 정보 입력
		await emailInput.fill(ADMIN_EMAIL);
		await passwordInput.fill(ADMIN_PASSWORD);

		console.log('로그인 정보 입력 완료');

		// 로그인 제출
		await submitButton.click();

		// 로그인 후 리다이렉트 대기
		await page.waitForURL('/admin', { timeout: 10000 });

		console.log('로그인 성공 - 관리자 대시보드');

		// 입고 관리 링크 찾기 및 클릭
		await page.click('text=입고');

		// 입고 관리 페이지 로드 대기
		await page.waitForURL('/admin/incoming', { timeout: 5000 });

		console.log('입고 관리 페이지 접근 성공');

		// 페이지 스크린샷 저장
		await page.screenshot({ path: 'test-results/incoming-list.png', fullPage: true });

		// 페이지 제목 확인
		await expect(page.locator('h1')).toContainText('입고 관리');
	});

	test('신규 입고 등록 페이지 테스트', async ({ page }) => {
		// 관리자 로그인
		await page.goto('/admin/login');
		await page.fill('input[type="email"]', ADMIN_EMAIL);
		await page.fill('input[type="password"]', ADMIN_PASSWORD);
		await page.click('button[type="submit"]');
		await page.waitForURL('/admin', { timeout: 10000 });

		// 입고 관리 페이지로 이동
		await page.goto('/admin/incoming');
		await page.waitForLoadState('networkidle');

		console.log('입고 관리 페이지 로드 완료');

		// 신규 등록 버튼 클릭
		await page.click('text=새 입고 등록');
		await page.waitForURL('/admin/incoming/new', { timeout: 5000 });

		console.log('신규 입고 등록 페이지 접근 성공');

		// 페이지 스크린샷
		await page.screenshot({ path: 'test-results/incoming-new.png', fullPage: true });

		// 페이지 제목 확인
		await expect(page.locator('h1')).toContainText('신규 입고 등록');

		// 폼 필드 확인
		await expect(page.locator('input[name="incoming_date"]')).toBeVisible();
		await expect(page.locator('input[name="item_name"]')).toBeVisible();
		await expect(page.locator('input[name="weight_kg"]')).toBeVisible();
		await expect(page.locator('input[name="unit_price"]')).toBeVisible();
		await expect(page.locator('textarea[name="notes"]')).toBeVisible();

		console.log('모든 폼 필드 확인 완료');
	});

	test('입고 등록 실제 시도', async ({ page }) => {
		// 관리자 로그인
		await page.goto('/admin/login');
		await page.fill('input[type="email"]', ADMIN_EMAIL);
		await page.fill('input[type="password"]', ADMIN_PASSWORD);
		await page.click('button[type="submit"]');
		await page.waitForURL('/admin', { timeout: 10000 });

		// 신규 등록 페이지로 직접 이동
		await page.goto('/admin/incoming/new');
		await page.waitForLoadState('networkidle');

		console.log('신규 입고 등록 페이지 로드');

		// 테스트 데이터 입력
		const testData = {
			item_name: 'Playwright 테스트 고철',
			weight_kg: '25.5',
			unit_price: '8500',
			notes: 'Playwright 자동화 테스트로 등록된 데이터입니다.'
		};

		await page.fill('input[name="item_name"]', testData.item_name);
		await page.fill('input[name="weight_kg"]', testData.weight_kg);
		await page.fill('input[name="unit_price"]', testData.unit_price);
		await page.fill('textarea[name="notes"]', testData.notes);

		console.log('폼 데이터 입력 완료');

		// 총 금액 계산 확인
		const expectedTotal = (parseFloat(testData.weight_kg) * parseFloat(testData.unit_price)).toLocaleString('ko-KR');
		await expect(page.locator('text=/.*' + expectedTotal.split(',')[0] + '.*/i')).toBeVisible();

		console.log('총 금액 계산 확인 완료');

		// 스크린샷 (제출 전)
		await page.screenshot({ path: 'test-results/incoming-form-filled.png', fullPage: true });

		// 폼 제출
		await page.click('button[type="submit"]');

		// 제출 후 리다이렉트 대기
		await page.waitForURL('/admin/incoming', { timeout: 10000 });

		console.log('입고 등록 완료 - 목록으로 리다이렉트됨');

		// 등록된 항목이 목록에 있는지 확인
		await expect(page.locator(`text=${testData.item_name}`)).toBeVisible({ timeout: 5000 });

		console.log('등록된 항목 확인 완료');

		// 최종 스크린샷
		await page.screenshot({ path: 'test-results/incoming-list-with-new-item.png', fullPage: true });
	});

	test('입고 수정 페이지 테스트', async ({ page }) => {
		// 관리자 로그인
		await page.goto('/admin/login');
		await page.fill('input[type="email"]', ADMIN_EMAIL);
		await page.fill('input[type="password"]', ADMIN_PASSWORD);
		await page.click('button[type="submit"]');
		await page.waitForURL('/admin', { timeout: 10000 });

		// 입고 관리 페이지로 이동
		await page.goto('/admin/incoming');
		await page.waitForLoadState('networkidle');

		console.log('입고 관리 페이지 로드');

		// 첫 번째 수정 버튼 찾기
		const editButtons = page.locator('button[aria-label="수정"], a:has(button[aria-label="수정"])');
		const editButtonCount = await editButtons.count();

		if (editButtonCount > 0) {
			// 첫 번째 수정 버튼 클릭
			await editButtons.first().click();

			// 수정 페이지 로드 대기
			await page.waitForURL(/\/admin\/incoming\/[a-f0-9-]+/, { timeout: 5000 });

			console.log('수정 페이지 로드 완료');

			// 스크린샷
			await page.screenshot({ path: 'test-results/incoming-edit.png', fullPage: true });

			// 페이지 제목 확인
			await expect(page.locator('h1')).toContainText('입고 기록 수정');

			// 폼 필드에 데이터가 로드되어 있는지 확인
			const itemName = await page.locator('input[name="item_name"]').inputValue();
			expect(itemName).toBeTruthy();

			console.log(`수정 페이지 데이터 확인: ${itemName}`);

		} else {
			console.log('수정할 항목이 없습니다.');
		}
	});

	test('페이지 오류 확인', async ({ page }) => {
		// 콘솔 오류 수집
		const consoleErrors = [];
		page.on('console', msg => {
			if (msg.type() === 'error') {
				consoleErrors.push(msg.text());
			}
		});

		// 네트워크 오류 수집
		const networkErrors = [];
		page.on('response', response => {
			if (!response.ok() && response.url().includes('admin/incoming')) {
				networkErrors.push(`${response.status()} ${response.url()}`);
			}
		});

		// 관리자 로그인
		await page.goto('/admin/login');
		await page.fill('input[type="email"]', ADMIN_EMAIL);
		await page.fill('input[type="password"]', ADMIN_PASSWORD);
		await page.click('button[type="submit"]');
		await page.waitForURL('/admin', { timeout: 10000 });

		// 입고 관리 페이지 접근
		await page.goto('/admin/incoming');
		await page.waitForLoadState('networkidle');

		// 신규 등록 페이지 접근
		await page.goto('/admin/incoming/new');
		await page.waitForLoadState('networkidle');

		// 오류 리포트
		console.log('\n=== 오류 리포트 ===');
		console.log(`콘솔 오류 개수: ${consoleErrors.length}`);
		if (consoleErrors.length > 0) {
			console.log('콘솔 오류 목록:');
			consoleErrors.forEach((error, i) => console.log(`  ${i + 1}. ${error}`));
		}

		console.log(`네트워크 오류 개수: ${networkErrors.length}`);
		if (networkErrors.length > 0) {
			console.log('네트워크 오류 목록:');
			networkErrors.forEach((error, i) => console.log(`  ${i + 1}. ${error}`));
		}

		if (consoleErrors.length === 0 && networkErrors.length === 0) {
			console.log('✅ 오류 없음');
		}
	});
});
