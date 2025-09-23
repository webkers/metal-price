import { chromium } from 'playwright';

(async () => {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  try {
    console.log('🚀 상품 등록 페이지 테스트 시작...');
    await page.goto('http://localhost:5173/admin/items/new');
    await page.waitForTimeout(3000);

    // 페이지 로딩 확인
    const title = await page.textContent('h1');
    console.log('📄 페이지 제목:', title);

    // 금속 구성 섹션까지 스크롤
    await page.locator('h2:has-text("금속 구성")').scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);

    // 계산기 버튼 확인
    const buttons = await page.$$('button[aria-label="비율 계산기 열기"]');
    console.log('🧮 계산기 버튼 개수:', buttons.length);

    if (buttons.length > 0) {
      console.log('✨ 첫 번째 계산기 버튼 클릭...');
      await buttons[0].click();
      await page.waitForTimeout(2000);

      // 모달 확인 - 다양한 선택자로 시도
      const modal = await page.$('[role="dialog"]');
      const ratioCalculator = await page.$('.RatioCalculator');
      const backdrop = await page.$('.fixed.inset-0.bg-black.bg-opacity-50');

      console.log('📋 다이얼로그 모달 찾음:', !!modal);
      console.log('🧮 RatioCalculator 클래스 찾음:', !!ratioCalculator);
      console.log('🌫️ 백드롭 찾음:', !!backdrop);

      if (modal || ratioCalculator || backdrop) {
        console.log('🎉 계산기 모달이 정상적으로 열렸습니다!');

        // 계산기 기능 테스트
        const totalInput = await page.$('input[placeholder="1000"]');
        const metalInput = await page.$('input[placeholder="700"]');

        if (totalInput && metalInput) {
          console.log('📝 계산 값 입력 테스트...');
          await totalInput.fill('1000');
          await metalInput.fill('700');
          await page.waitForTimeout(1000);

          // 계산 결과 확인
          const result = await page.textContent('.text-2xl.font-bold.text-green-600');
          console.log('🔢 계산 결과:', result);

          // 적용 버튼 클릭
          const applyButton = await page.$('button:has-text("적용")');
          if (applyButton) {
            await applyButton.click();
            console.log('✅ 적용 버튼 클릭 완료');
            await page.waitForTimeout(1000);

            // 모달이 닫혔는지 확인
            const modalClosed = !(await page.$('[role="dialog"]'));
            console.log('🚪 모달 닫힘:', modalClosed);
          }
        }

        await page.screenshot({ path: 'calculator_success.png' });
      } else {
        console.log('❌ 계산기 모달이 열리지 않았습니다');
        await page.screenshot({ path: 'calculator_failed.png' });
      }
    } else {
      console.log('❌ 계산기 버튼을 찾을 수 없습니다');
    }

  } catch (error) {
    console.error('❌ 테스트 오류:', error);
  } finally {
    console.log('🏁 테스트 완료');
    await browser.close();
  }
})();