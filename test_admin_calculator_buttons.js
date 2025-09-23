import { chromium } from 'playwright';

async function testAdminCalculatorButtons() {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  try {
    console.log('📌 관리자 상품 페이지로 이동 중...');
    await page.goto('http://localhost:5173/admin/items');

    // 페이지 로딩 대기
    await page.waitForLoadState('networkidle');

    console.log('📸 현재 페이지 캡처 중...');
    await page.screenshot({
      path: '/Users/moakim/project/metal-price/admin-items-with-calculator-buttons.png',
      fullPage: true
    });

    // 상품 카드들 확인
    const itemCards = await page.locator('.notion-card').filter({ has: page.locator('h3') });
    const cardCount = await itemCards.count();
    console.log(`📦 발견된 상품 카드 수: ${cardCount}`);

    if (cardCount > 0) {
      // 첫 번째 카드의 버튼들 확인
      const firstCard = itemCards.first();
      const actionButtons = firstCard.locator('button');
      const buttonCount = await actionButtons.count();
      console.log(`🔘 첫 번째 카드의 버튼 수: ${buttonCount}`);

      // 각 버튼의 텍스트 확인
      for (let i = 0; i < buttonCount; i++) {
        const buttonText = await actionButtons.nth(i).textContent();
        console.log(`  버튼 ${i + 1}: "${buttonText}"`);
      }

      // 계산 버튼 찾기
      const calculatorButton = firstCard.locator('button:has-text("계산")');
      const hasCalculatorButton = await calculatorButton.count() > 0;
      console.log(`🧮 계산 버튼 존재: ${hasCalculatorButton}`);

      if (hasCalculatorButton) {
        console.log('✅ 계산 버튼 클릭 테스트 중...');
        await calculatorButton.click();

        // 모달이 열렸는지 확인
        await page.waitForSelector('.fixed.inset-0', { timeout: 5000 });
        const modalTitle = await page.locator('h2').textContent();
        console.log(`📋 모달 제목: "${modalTitle}"`);

        console.log('📸 모달 캡처 중...');
        await page.screenshot({
          path: '/Users/moakim/project/metal-price/admin-calculator-modal.png',
          fullPage: true
        });

        // 모달 닫기
        await page.locator('button[aria-label*="닫기"]').click();
        await page.waitForTimeout(1000);
      }

      // 다른 상품 카드들도 확인
      if (cardCount > 1) {
        console.log('🔄 두 번째 상품으로 계산기 테스트 중...');
        const secondCard = itemCards.nth(1);
        const secondCalculatorButton = secondCard.locator('button:has-text("계산")');

        if (await secondCalculatorButton.count() > 0) {
          await secondCalculatorButton.click();
          await page.waitForSelector('.fixed.inset-0', { timeout: 5000 });

          const secondModalTitle = await page.locator('h2').textContent();
          console.log(`📋 두 번째 상품 모달 제목: "${secondModalTitle}"`);

          // 모달 닫기
          await page.locator('button[aria-label*="닫기"]').click();
          await page.waitForTimeout(1000);
        }
      }
    }

    console.log('✅ 테스트 완료!');

  } catch (error) {
    console.error('❌ 테스트 중 오류 발생:', error);
  } finally {
    await browser.close();
  }
}

testAdminCalculatorButtons();