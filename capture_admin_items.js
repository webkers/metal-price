const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();

  try {
    console.log('페이지로 이동 중...');
    await page.goto('http://localhost:5173/admin/items', { waitUntil: 'networkidle' });

    console.log('페이지 로딩 대기 중...');
    await page.waitForTimeout(3000);

    console.log('현재 상태 캡처 중...');
    await page.screenshot({
      path: '/Users/moakim/project/metal-price/current_admin_items.png',
      fullPage: true
    });

    console.log('캡처 완료: current_admin_items.png');

  } catch (error) {
    console.error('캡처 실패:', error.message);
  } finally {
    await browser.close();
  }
})();