import { chromium } from 'playwright';

(async () => {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();

  try {
    console.log('🚀 세션 만료 테스트 시작...');

    // 1. 관리자 로그인 페이지로 이동
    await page.goto('http://localhost:5173/admin/login');
    await page.waitForTimeout(2000);

    console.log('📋 로그인 페이지 로딩 완료');

    // 2. 로그인 수행 (실제 계정 정보 필요)
    // 이 부분은 실제 테스트 계정으로 수동 로그인 필요

    // 3. 로그인 후 상품 등록 페이지로 이동
    await page.goto('http://localhost:5173/admin/items/new');
    await page.waitForTimeout(3000);

    console.log('📝 상품 등록 페이지 로딩 완료');

    // 4. 브라우저 개발자 도구에서 세션 수동 만료 시뮬레이션
    console.log('🔍 세션 만료 시뮬레이션 시작...');

    // localStorage에서 Supabase 세션 정보 조작
    await page.evaluate(() => {
      // Supabase 세션 정보 찾기
      const keys = Object.keys(localStorage);
      const supabaseKey = keys.find(key => key.includes('supabase.auth.token'));

      if (supabaseKey) {
        const authData = JSON.parse(localStorage.getItem(supabaseKey));
        console.log('🔓 현재 세션:', authData);

        // 토큰 만료 시간을 과거로 설정
        if (authData && authData.expires_at) {
          authData.expires_at = Date.now() / 1000 - 3600; // 1시간 전으로 설정
          localStorage.setItem(supabaseKey, JSON.stringify(authData));
          console.log('⏰ 세션 만료 시간 조작 완료');
        }
      }
    });

    // 5. 상품 등록 폼 작성
    console.log('📝 상품 등록 폼 작성...');

    await page.fill('input[id="itemName"]', '세션 만료 테스트 상품');
    await page.fill('textarea[id="description"]', '세션 만료 상황에서의 상품 등록 테스트');
    await page.fill('input[id="marginRate"]', '10');

    // 금속 구성 추가
    const metalSelect = await page.$('select');
    if (metalSelect) {
      await metalSelect.selectOption({ index: 1 }); // 첫 번째 금속 선택
    }

    const ratioInput = await page.$('input[placeholder="0.700"]');
    if (ratioInput) {
      await ratioInput.fill('0.8');
    }

    // 6. 폼 제출 및 세션 만료 처리 확인
    console.log('🎯 상품 등록 시도 (세션 만료 상태)...');

    // 콘솔 로그 모니터링
    page.on('console', msg => {
      if (msg.type() === 'log' || msg.type() === 'warn' || msg.type() === 'error') {
        console.log(`🌐 Browser: ${msg.text()}`);
      }
    });

    // 제출 버튼 클릭
    const submitButton = await page.$('button[type="submit"]');
    if (submitButton) {
      await submitButton.click();
      console.log('📤 제출 버튼 클릭 완료');

      // 결과 대기 및 확인
      await page.waitForTimeout(5000);

      // 에러 메시지 확인
      const errorMessage = await page.$('.text-red-600');
      if (errorMessage) {
        const errorText = await errorMessage.textContent();
        console.log('⚠️ 에러 메시지:', errorText);

        if (errorText.includes('세션') || errorText.includes('로그인')) {
          console.log('✅ 세션 만료 처리가 정상적으로 작동했습니다!');
        }
      }

      // 리다이렉트 확인
      const currentUrl = page.url();
      console.log('🔗 현재 URL:', currentUrl);

      if (currentUrl.includes('/login')) {
        console.log('✅ 세션 만료 시 로그인 페이지로 리다이렉트 성공!');
      }

      await page.screenshot({ path: 'session_expiry_test.png' });
    }

  } catch (error) {
    console.error('❌ 테스트 오류:', error);
  } finally {
    console.log('🏁 세션 만료 테스트 완료');
    setTimeout(() => browser.close(), 5000); // 5초 후 브라우저 닫기
  }
})();