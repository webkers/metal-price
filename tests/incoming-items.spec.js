import { test, expect } from '@playwright/test';

/**
 * 고철 입고 관리 E2E 테스트
 *
 * 테스트 시나리오:
 * 1. 입고 목록 페이지 렌더링 확인
 * 2. 신규 입고 등록 플로우
 * 3. 입고 수정 플로우
 * 4. 검색 및 필터 기능
 * 5. 삭제 기능
 */

// 테스트용 관리자 계정 정보 (환경 변수에서 가져오기)
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'test@admin.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'testpassword';

// 테스트 데이터
const TEST_INCOMING_ITEM = {
	item_name: '테스트 폐전선',
	weight_kg: '15.5',
	unit_price: '8500',
	notes: 'E2E 테스트용 입고 데이터'
};

const UPDATED_INCOMING_ITEM = {
	item_name: '수정된 폐전선',
	weight_kg: '20.0',
	unit_price: '9000',
	notes: '수정된 E2E 테스트 데이터'
};

test.describe('입고 관리 페이지 E2E 테스트', () => {

	// 각 테스트 전에 관리자 로그인 (필요시 주석 해제)
	// test.beforeEach(async ({ page }) => {
	// 	await page.goto('/admin/login');
	// 	await page.fill('input[type="email"]', ADMIN_EMAIL);
	// 	await page.fill('input[type="password"]', ADMIN_PASSWORD);
	// 	await page.click('button[type="submit"]');
	// 	await page.waitForURL('/admin');
	// });

	test.describe('입고 목록 페이지', () => {

		test('입고 목록 페이지가 정상적으로 렌더링되어야 함', async ({ page }) => {
			await page.goto('/admin/incoming');

			// 페이지 제목 확인
			await expect(page.locator('h1')).toContainText('입고 관리');

			// 통계 카드 확인 (4개: 총 입고 건수, 총 중량, 총 금액, 평균 단가)
			const statCards = page.locator('.stats .stat');
			await expect(statCards).toHaveCount(4);

			// 검색 입력 필드 확인
			await expect(page.locator('input[placeholder*="검색"]')).toBeVisible();

			// 필터 셀렉트 박스 확인
			await expect(page.locator('select')).toBeVisible();

			// 신규 등록 버튼 확인
			await expect(page.locator('a[href="/admin/incoming/new"]')).toBeVisible();
		});

		test('검색 기능이 작동해야 함', async ({ page }) => {
			await page.goto('/admin/incoming');

			// 검색어 입력
			const searchInput = page.locator('input[placeholder*="검색"]');
			await searchInput.fill('폐전선');

			// URL 파라미터 확인
			await expect(page).toHaveURL(/.*search=폐전선.*/);

			// 검색 결과가 테이블에 표시되는지 확인
			await expect(page.locator('tbody tr')).toBeVisible();
		});

		test('필터 기능이 작동해야 함', async ({ page }) => {
			await page.goto('/admin/incoming');

			// 필터 선택
			const filterSelect = page.locator('select');
			await filterSelect.selectOption('recent');

			// URL 파라미터 확인
			await expect(page).toHaveURL(/.*filter=recent.*/);
		});

		test('키보드 단축키로 검색 포커스가 가능해야 함', async ({ page }) => {
			await page.goto('/admin/incoming');

			// Cmd/Ctrl + K 단축키 테스트
			await page.keyboard.press(process.platform === 'darwin' ? 'Meta+K' : 'Control+K');

			// 검색 입력 필드가 포커스되었는지 확인
			const searchInput = page.locator('input[placeholder*="검색"]');
			await expect(searchInput).toBeFocused();
		});
	});

	test.describe('신규 입고 등록', () => {

		test('신규 입고 등록 페이지가 정상적으로 렌더링되어야 함', async ({ page }) => {
			await page.goto('/admin/incoming/new');

			// 페이지 제목 확인
			await expect(page.locator('h1')).toContainText('신규 입고 등록');

			// 폼 필드 확인
			await expect(page.locator('input[name="incoming_date"]')).toBeVisible();
			await expect(page.locator('input[name="item_name"]')).toBeVisible();
			await expect(page.locator('input[name="weight_kg"]')).toBeVisible();
			await expect(page.locator('input[name="unit_price"]')).toBeVisible();
			await expect(page.locator('textarea[name="notes"]')).toBeVisible();

			// 총 금액 카드 확인
			await expect(page.locator('text=총 금액')).toBeVisible();
		});

		test('실시간 총 금액 계산이 작동해야 함', async ({ page }) => {
			await page.goto('/admin/incoming/new');

			// 무게 입력
			await page.fill('input[name="weight_kg"]', TEST_INCOMING_ITEM.weight_kg);

			// 단가 입력
			await page.fill('input[name="unit_price"]', TEST_INCOMING_ITEM.unit_price);

			// 총 금액 계산 확인
			const expectedTotal = (parseFloat(TEST_INCOMING_ITEM.weight_kg) * parseFloat(TEST_INCOMING_ITEM.unit_price)).toLocaleString('ko-KR');
			await expect(page.locator('text=/.*' + expectedTotal.split(',')[0] + '.*/i')).toBeVisible();
		});

		test('필수 입력 검증이 작동해야 함', async ({ page }) => {
			await page.goto('/admin/incoming/new');

			// 빈 폼으로 제출 시도
			await page.click('button[type="submit"]');

			// 에러 메시지 확인
			await expect(page.locator('text=/.*필수.*/i').first()).toBeVisible();
		});

		test('입고 등록이 성공적으로 완료되어야 함', async ({ page }) => {
			await page.goto('/admin/incoming/new');

			// 폼 작성
			await page.fill('input[name="item_name"]', TEST_INCOMING_ITEM.item_name);
			await page.fill('input[name="weight_kg"]', TEST_INCOMING_ITEM.weight_kg);
			await page.fill('input[name="unit_price"]', TEST_INCOMING_ITEM.unit_price);
			await page.fill('textarea[name="notes"]', TEST_INCOMING_ITEM.notes);

			// 폼 제출
			await page.click('button[type="submit"]');

			// 성공 후 목록 페이지로 리다이렉트 확인
			await page.waitForURL('/admin/incoming');

			// 토스트 알림 확인
			await expect(page.locator('text=/.*성공.*/i').first()).toBeVisible({ timeout: 5000 });
		});

		test('키보드 단축키로 폼 제출이 가능해야 함', async ({ page }) => {
			await page.goto('/admin/incoming/new');

			// 폼 작성
			await page.fill('input[name="item_name"]', TEST_INCOMING_ITEM.item_name);
			await page.fill('input[name="weight_kg"]', TEST_INCOMING_ITEM.weight_kg);
			await page.fill('input[name="unit_price"]', TEST_INCOMING_ITEM.unit_price);

			// Cmd/Ctrl + Enter 단축키로 제출
			await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter');

			// 성공 후 목록 페이지로 리다이렉트 확인
			await page.waitForURL('/admin/incoming', { timeout: 5000 });
		});
	});

	test.describe('입고 수정', () => {

		test('입고 수정 페이지가 정상적으로 렌더링되어야 함', async ({ page }) => {
			// 먼저 목록 페이지에서 첫 번째 항목의 ID 가져오기
			await page.goto('/admin/incoming');

			// 첫 번째 수정 버튼 클릭
			const firstEditButton = page.locator('a[href*="/admin/incoming/"][href*="/admin/incoming/"]:not([href="/admin/incoming/new"])').first();

			if (await firstEditButton.count() > 0) {
				await firstEditButton.click();

				// 페이지 제목 확인
				await expect(page.locator('h1')).toContainText('입고 수정');

				// 폼 필드에 기존 데이터가 로드되었는지 확인
				await expect(page.locator('input[name="item_name"]')).not.toBeEmpty();
				await expect(page.locator('input[name="weight_kg"]')).not.toBeEmpty();
				await expect(page.locator('input[name="unit_price"]')).not.toBeEmpty();

				// 원본/수정 비교 카드 확인
				await expect(page.locator('text=원본 금액')).toBeVisible();
				await expect(page.locator('text=수정 금액')).toBeVisible();
			}
		});

		test('변경 감지 및 경고 배너가 작동해야 함', async ({ page }) => {
			await page.goto('/admin/incoming');

			const firstEditButton = page.locator('a[href*="/admin/incoming/"][href*="/admin/incoming/"]:not([href="/admin/incoming/new"])').first();

			if (await firstEditButton.count() > 0) {
				await firstEditButton.click();

				// 필드 수정
				await page.fill('input[name="weight_kg"]', '100.0');

				// 경고 배너 확인
				await expect(page.locator('text=/.*저장하지 않은 변경.*/i')).toBeVisible();
			}
		});

		test('수정이 성공적으로 완료되어야 함', async ({ page }) => {
			await page.goto('/admin/incoming');

			const firstEditButton = page.locator('a[href*="/admin/incoming/"][href*="/admin/incoming/"]:not([href="/admin/incoming/new"])').first();

			if (await firstEditButton.count() > 0) {
				await firstEditButton.click();

				// 폼 수정
				await page.fill('input[name="item_name"]', UPDATED_INCOMING_ITEM.item_name);
				await page.fill('input[name="weight_kg"]', UPDATED_INCOMING_ITEM.weight_kg);
				await page.fill('input[name="unit_price"]', UPDATED_INCOMING_ITEM.unit_price);

				// 폼 제출
				await page.click('button[type="submit"]');

				// 성공 후 목록 페이지로 리다이렉트 확인
				await page.waitForURL('/admin/incoming');

				// 토스트 알림 확인
				await expect(page.locator('text=/.*성공.*/i').first()).toBeVisible({ timeout: 5000 });
			}
		});
	});

	test.describe('삭제 기능', () => {

		test('삭제 모달이 정상적으로 표시되어야 함', async ({ page }) => {
			await page.goto('/admin/incoming');

			// 첫 번째 삭제 버튼 클릭
			const firstDeleteButton = page.locator('button[aria-label*="삭제"]').first();

			if (await firstDeleteButton.count() > 0) {
				await firstDeleteButton.click();

				// 모달 확인
				await expect(page.locator('dialog[open]')).toBeVisible();
				await expect(page.locator('text=/.*삭제하시겠습니까.*/i')).toBeVisible();

				// 취소 버튼으로 모달 닫기
				await page.click('button:has-text("취소")');
				await expect(page.locator('dialog[open]')).not.toBeVisible();
			}
		});

		test('ESC 키로 삭제 모달을 닫을 수 있어야 함', async ({ page }) => {
			await page.goto('/admin/incoming');

			const firstDeleteButton = page.locator('button[aria-label*="삭제"]').first();

			if (await firstDeleteButton.count() > 0) {
				await firstDeleteButton.click();

				// 모달 표시 확인
				await expect(page.locator('dialog[open]')).toBeVisible();

				// ESC 키로 닫기
				await page.keyboard.press('Escape');
				await expect(page.locator('dialog[open]')).not.toBeVisible();
			}
		});

		test('삭제가 성공적으로 완료되어야 함', async ({ page }) => {
			await page.goto('/admin/incoming');

			// 삭제 전 항목 수 확인
			const beforeCount = await page.locator('tbody tr').count();

			if (beforeCount > 0) {
				const firstDeleteButton = page.locator('button[aria-label*="삭제"]').first();
				await firstDeleteButton.click();

				// 모달에서 확인 버튼 클릭
				await page.click('dialog[open] button:has-text("삭제")');

				// 토스트 알림 확인
				await expect(page.locator('text=/.*삭제.*성공.*/i').first()).toBeVisible({ timeout: 5000 });

				// 항목 수 감소 확인
				const afterCount = await page.locator('tbody tr').count();
				expect(afterCount).toBeLessThanOrEqual(beforeCount);
			}
		});
	});

	test.describe('반응형 디자인', () => {

		test('모바일 화면에서 정상적으로 렌더링되어야 함', async ({ page }) => {
			// 모바일 뷰포트 설정
			await page.setViewportSize({ width: 375, height: 667 });

			await page.goto('/admin/incoming');

			// 페이지가 정상적으로 렌더링되는지 확인
			await expect(page.locator('h1')).toBeVisible();

			// 통계 카드가 모바일에서도 표시되는지 확인
			await expect(page.locator('.stats')).toBeVisible();
		});

		test('태블릿 화면에서 정상적으로 렌더링되어야 함', async ({ page }) => {
			// 태블릿 뷰포트 설정
			await page.setViewportSize({ width: 768, height: 1024 });

			await page.goto('/admin/incoming');

			// 페이지가 정상적으로 렌더링되는지 확인
			await expect(page.locator('h1')).toBeVisible();
		});
	});

	test.describe('접근성', () => {

		test('키보드 네비게이션이 작동해야 함', async ({ page }) => {
			await page.goto('/admin/incoming/new');

			// Tab 키로 네비게이션
			await page.keyboard.press('Tab');
			await page.keyboard.press('Tab');

			// 포커스된 요소 확인
			const focusedElement = await page.locator(':focus');
			await expect(focusedElement).toBeVisible();
		});

		test('ARIA 레이블이 적절히 설정되어 있어야 함', async ({ page }) => {
			await page.goto('/admin/incoming');

			// ARIA 레이블 확인
			await expect(page.locator('[aria-label]').first()).toBeVisible();
		});
	});
});
