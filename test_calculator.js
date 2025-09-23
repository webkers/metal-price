import { chromium } from 'playwright';

(async () => {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  try {
    console.log('상품 등록 페이지로 이동...');
    await page.goto('http://localhost:5174/admin/items/new');
    await page.waitForTimeout(5000);

    // 페이지 로딩 확인
    const title = await page.textContent('h1');
    console.log('페이지 제목:', title);

    // 모든 버튼 텍스트 확인
    const buttonTexts = await page.$$eval('button', buttons =>
      buttons.map(btn => btn.textContent.trim()).filter(text => text)
    );
    console.log('페이지의 모든 버튼:', buttonTexts);

    // 금속 추가 버튼 찾기
    const addButton = await page.$('button:has-text("금속 추가")');
    if (addButton) {
      console.log('금속 추가 버튼 클릭...');
      await addButton.click();
      await page.waitForTimeout(1000);
    } else {
      console.log('금속 추가 버튼을 찾을 수 없음');
    }

    // 콘솔 에러 리스너 추가
    page.on('console', msg => {
      if (msg.type() === 'error') {
        console.log('❌ Browser error:', msg.text());
      }
    });

    page.on('pageerror', error => {
      console.error('❌ Page error:', error.message);
    });

    // 계산기 버튼 확인
    const buttons = await page.$$('button[aria-label="비율 계산기 열기"]');
    console.log('계산기 버튼 개수:', buttons.length);

    if (buttons.length > 0) {
      console.log('첫 번째 계산기 버튼 클릭...');
      await buttons[0].click();
      await page.waitForTimeout(2000);

      // 모달 확인
      const modal = await page.$('[role="dialog"]');
      const overlay = await page.$('.fixed.inset-0');

      console.log('모달 찾음:', !!modal);
      console.log('오버레이 찾음:', !!overlay);

      if (!modal && !overlay) {
        console.log('❌ 모달이 열리지 않음. 스크립트 오류 확인');

        // 상태 변수 확인
        const state = await page.evaluate(() => {
          return {
            isCalculatorOpen: window.isCalculatorOpen,
            currentCalculatorIndex: window.currentCalculatorIndex
          };
        });
        console.log('상태:', state);
      } else {
        console.log('✅ 모달이 정상적으로 열림');
        await page.screenshot({ path: 'calculator_working.png' });
      }
    } else {
      console.log('❌ 계산기 버튼을 찾을 수 없음');
    }

  } catch (error) {
    console.error('테스트 오류:', error);
  } finally {
    await browser.close();
  }
})();