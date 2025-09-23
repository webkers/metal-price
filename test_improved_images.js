import { chromium } from 'playwright';

const browser = await chromium.launch();
const page = await browser.newPage();

try {
  console.log('개선된 페이지로 이동 중...');
  await page.goto('http://localhost:5173/admin/items', {
    waitUntil: 'networkidle',
    timeout: 30000
  });

  console.log('페이지 로딩 완료 후 대기...');
  await page.waitForTimeout(2000);

  // 이미지 스타일 검증
  const imageStyles = await page.evaluate(() => {
    const images = Array.from(document.querySelectorAll('img[alt]'));
    return images.map(img => {
      const computedStyle = window.getComputedStyle(img);
      return {
        objectFit: computedStyle.objectFit,
        maxWidth: computedStyle.maxWidth,
        maxHeight: computedStyle.maxHeight,
        alt: img.alt
      };
    });
  });

  console.log('이미지 스타일 검증:', imageStyles);

  console.log('개선된 결과 캡처 중...');
  await page.screenshot({
    path: 'improved_admin_items.png',
    fullPage: true
  });

  console.log('캡처 완료: improved_admin_items.png');

} catch (error) {
  console.error('테스트 실패:', error.message);
} finally {
  await browser.close();
}