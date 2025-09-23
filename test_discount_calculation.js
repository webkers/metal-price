import { chromium } from 'playwright';

(async () => {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  try {
    console.log('🚀 할인율 계산 테스트 시작...');

    // 일반 페이지 테스트
    console.log('\n📋 일반 페이지 (/items) 테스트...');
    await page.goto('http://localhost:5173/items');
    await page.waitForTimeout(3000);

    // 첫 번째 상품 클릭
    const firstItemButton = await page.$('button:has-text("견적 계산")');
    if (firstItemButton) {
      await firstItemButton.click();
      await page.waitForTimeout(2000);

      // 계산기에서 할인율 정보 확인
      const discountRatePublic = await page.textContent('.text-green-800:has-text("할인율") + span');
      const discountAmountPublic = await page.textContent('.text-green-800:has-text("할인 금액") + span');

      console.log('📊 일반 페이지 할인율:', discountRatePublic);
      console.log('📊 일반 페이지 할인 금액:', discountAmountPublic);

      // 모달 닫기
      const closeButton = await page.$('button[aria-label="견적 계산기 닫기"]');
      if (closeButton) {
        await closeButton.click();
        await page.waitForTimeout(1000);
      }
    }

    // 관리자 페이지 테스트
    console.log('\n📋 관리자 페이지 (/admin/items) 테스트...');
    await page.goto('http://localhost:5173/admin/items');
    await page.waitForTimeout(3000);

    // 모든 버튼을 찾아서 계산 버튼 찾기
    let adminCalculatorButton = null;
    const allButtons = await page.$$('button');
    console.log('🔍 관리자 페이지 버튼 개수:', allButtons.length);

    for (const btn of allButtons) {
      const text = await btn.textContent();
      console.log('버튼 텍스트:', text);
      if (text && text.includes('계산')) {
        adminCalculatorButton = btn;
        console.log('✅ 계산 버튼 찾음:', text);
        break;
      }
    }

    console.log('🔍 관리자 페이지 계산기 버튼 찾음:', !!adminCalculatorButton);

    if (adminCalculatorButton) {
      await adminCalculatorButton.click();
      await page.waitForTimeout(2000);

      // 계산기에서 할인율 정보 확인
      const discountRateAdmin = await page.textContent('.text-green-800:has-text("할인율") + span');
      const discountAmountAdmin = await page.textContent('.text-green-800:has-text("할인 금액") + span');

      console.log('📊 관리자 페이지 할인율:', discountRateAdmin);
      console.log('📊 관리자 페이지 할인 금액:', discountAmountAdmin);

      // 비교 결과
      console.log('\n🔍 비교 결과:');
      if (discountRatePublic === discountRateAdmin) {
        console.log('✅ 할인율이 일치합니다:', discountRatePublic);
      } else {
        console.log('❌ 할인율이 다릅니다:');
        console.log('   일반 페이지:', discountRatePublic);
        console.log('   관리자 페이지:', discountRateAdmin);
      }

      if (discountAmountPublic === discountAmountAdmin) {
        console.log('✅ 할인 금액이 일치합니다:', discountAmountPublic);
      } else {
        console.log('❌ 할인 금액이 다릅니다:');
        console.log('   일반 페이지:', discountAmountPublic);
        console.log('   관리자 페이지:', discountAmountAdmin);
      }

      await page.screenshot({ path: 'discount_test_result.png' });
    } else {
      console.log('❌ 관리자 페이지에서 계산기 버튼을 찾을 수 없습니다');
    }

    // 콘솔 로그 확인
    page.on('console', msg => {
      if (msg.type() === 'log' && msg.text().includes('margin_rate')) {
        console.log('🌐 Browser Log:', msg.text());
      }
    });

  } catch (error) {
    console.error('❌ 테스트 오류:', error);
  } finally {
    console.log('\n🏁 할인율 계산 테스트 완료');
    await browser.close();
  }
})();