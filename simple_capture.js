import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage();

try {
  console.log('페이지로 이동 중...');
  await page.goto('http://localhost:5173/admin/items', {
    waitUntil: 'networkidle',
    timeout: 30000
  });

  console.log('페이지 로딩 대기 중...');
  await page.waitForTimeout(2000);

  console.log('현재 상태 캡처 중...');
  await page.screenshot({
    path: 'current_admin_items.png',
    fullPage: true
  });

  console.log('캡처 완료: current_admin_items.png');

} catch (error) {
  console.error('캡처 실패:', error.message);

  // 페이지 내용을 텍스트로 확인
  try {
    const content = await page.content();
    console.log('페이지 내용 일부:', content.substring(0, 500));
  } catch (e) {
    console.log('페이지 내용 확인 실패');
  }
} finally {
  await browser.close();
}