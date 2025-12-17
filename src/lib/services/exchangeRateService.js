/**
 * USD → KRW 환율 변환 서비스
 * API: ExchangeRate-API (무료, API 키 불필요)
 *
 * @see https://open.er-api.com/v6/latest/USD
 */

// 메모리 캐시 (24시간 유효)
let cachedRate = null;
let cacheTimestamp = null;
const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24시간

// 폴백 환율 (API 실패 시)
const FALLBACK_RATE = 1400;

/**
 * USD → KRW 환율 조회
 * @returns {Promise<{rate: number, source: string, timestamp?: number}>}
 */
export async function getUsdToKrwRate() {
	// 캐시 확인
	if (cachedRate && cacheTimestamp && (Date.now() - cacheTimestamp < CACHE_DURATION)) {
		console.log('[ExchangeRate] 캐시된 환율 반환:', cachedRate);
		return { rate: cachedRate, source: 'cache', timestamp: cacheTimestamp };
	}

	try {
		console.log('[ExchangeRate] API 호출 중...');

		const response = await fetch('https://open.er-api.com/v6/latest/USD', {
			signal: AbortSignal.timeout(10000) // 10초 타임아웃
		});

		if (!response.ok) {
			throw new Error(`HTTP ${response.status}`);
		}

		const data = await response.json();

		if (data.result !== 'success') {
			throw new Error('API 응답 오류');
		}

		const rate = data.rates?.KRW;
		if (!rate || typeof rate !== 'number') {
			throw new Error('KRW 환율 데이터 없음');
		}

		// 캐시 저장
		cachedRate = rate;
		cacheTimestamp = Date.now();

		console.log('[ExchangeRate] API 환율 조회 성공:', rate);
		return { rate: cachedRate, source: 'api', timestamp: cacheTimestamp };

	} catch (error) {
		console.error('[ExchangeRate] API 오류:', error.message);
		return { rate: FALLBACK_RATE, source: 'fallback', error: error.message };
	}
}

/**
 * USD 금액을 KRW로 변환
 * @param {number} usdAmount - USD 금액
 * @param {number} rate - 환율
 * @returns {number} KRW 금액 (반올림)
 */
export function convertUsdToKrw(usdAmount, rate) {
	return Math.round(usdAmount * rate);
}

/**
 * 환율 캐시 초기화 (테스트용)
 */
export function clearExchangeRateCache() {
	cachedRate = null;
	cacheTimestamp = null;
}
