/**
 * 국제 금속 가격 서비스
 *
 * 전략:
 * 1. 구리/알루미늄: Yahoo Finance API (무료, API 키 불필요)
 * 2. 철/고철: Supabase prices 테이블 (국내 시세)
 * 3. 폴백: 모든 금속 → Supabase
 *
 * Yahoo Finance 심볼:
 * - HG=F: 구리 선물 (USD/lb)
 * - ALI=F: 알루미늄 선물 (USD/MT)
 */

import { getUsdToKrwRate, convertUsdToKrw } from './exchangeRateService.js';

// 메모리 캐시 (5분 유효 - 분석 세션 내 중복 호출 방지)
let priceCache = null;
let priceCacheTimestamp = null;
const PRICE_CACHE_DURATION = 5 * 60 * 1000; // 5분

// Yahoo Finance 금속 심볼 매핑
const METAL_SYMBOLS = {
	copper: {
		symbol: 'HG=F',
		nameKo: '구리',
		unit: 'lb',  // USD per pound
		toKgMultiplier: 2.20462  // 1 kg = 2.20462 lb
	},
	aluminum: {
		symbol: 'ALI=F',
		nameKo: '알루미늄',
		unit: 'MT',  // USD per metric ton
		toKgDivisor: 1000  // 1 MT = 1000 kg
	}
};

/**
 * Yahoo Finance에서 국제 금속 가격 조회
 * @returns {Promise<{success: boolean, data?: Array, error?: string}>}
 */
async function fetchInternationalPrices() {
	try {
		console.log('[MetalPrice] Yahoo Finance API 호출 중...');

		const results = [];

		for (const [metalCode, config] of Object.entries(METAL_SYMBOLS)) {
			try {
				const url = `https://query1.finance.yahoo.com/v8/finance/chart/${config.symbol}?interval=1d&range=1d`;
				const response = await fetch(url, {
					headers: {
						'Accept': 'application/json',
						'User-Agent': 'Mozilla/5.0'
					},
					signal: AbortSignal.timeout(10000)
				});

				if (!response.ok) {
					console.warn(`[MetalPrice] ${metalCode} 조회 실패: HTTP ${response.status}`);
					continue;
				}

				const data = await response.json();
				const meta = data.chart?.result?.[0]?.meta;

				if (meta?.regularMarketPrice) {
					let pricePerKgUsd;

					if (config.unit === 'lb') {
						// USD/lb → USD/kg
						pricePerKgUsd = meta.regularMarketPrice * config.toKgMultiplier;
					} else if (config.unit === 'MT') {
						// USD/MT → USD/kg
						pricePerKgUsd = meta.regularMarketPrice / config.toKgDivisor;
					}

					results.push({
						metal: metalCode,
						nameKo: config.nameKo,
						priceUsdPerKg: pricePerKgUsd,
						originalPrice: meta.regularMarketPrice,
						originalUnit: config.unit,
						symbol: config.symbol,
						shortName: meta.shortName
					});

					console.log(`[MetalPrice] ${config.nameKo}: $${meta.regularMarketPrice}/${config.unit} → $${pricePerKgUsd.toFixed(2)}/kg`);
				}
			} catch (err) {
				console.warn(`[MetalPrice] ${metalCode} 조회 오류:`, err.message);
			}
		}

		if (results.length > 0) {
			return { success: true, data: results };
		}

		return { success: false, error: '금속 가격 데이터 없음' };
	} catch (error) {
		console.error('[MetalPrice] 국제 시세 API 오류:', error.message);
		return { success: false, error: error.message };
	}
}

/**
 * 통합 금속 가격 조회
 * @param {object} supabase - Supabase 클라이언트
 * @returns {Promise<object>} 금속별 가격 정보
 */
export async function getMetalPrices(supabase) {
	// 캐시 확인
	if (priceCache && priceCacheTimestamp &&
		(Date.now() - priceCacheTimestamp < PRICE_CACHE_DURATION)) {
		console.log('[MetalPrice] 캐시된 시세 반환');
		return priceCache;
	}

	const result = {
		international: [],  // 국제 시세 (구리, 알루미늄)
		local: [],         // 국내 시세 (철, 고철 등)
		exchangeRate: null,
		fetchedAt: new Date().toISOString(),
		sources: []
	};

	// 1. 환율 조회
	const exchangeResult = await getUsdToKrwRate();
	result.exchangeRate = {
		rate: exchangeResult.rate,
		source: exchangeResult.source
	};

	// 2. 국제 금속 가격 조회 시도 (Yahoo Finance)
	const internationalResult = await fetchInternationalPrices();

	if (internationalResult.success && internationalResult.data) {
		result.sources.push('yahoo_finance');

		// 구리, 알루미늄 가격 변환 (USD/kg → KRW/kg)
		for (const metalData of internationalResult.data) {
			const priceKrwPerKg = convertUsdToKrw(metalData.priceUsdPerKg, exchangeResult.rate);

			result.international.push({
				metal_name: metalData.nameKo,
				metal_code: metalData.metal,
				price_per_kg: priceKrwPerKg,
				price_usd_per_kg: metalData.priceUsdPerKg,
				original_price: metalData.originalPrice,
				original_unit: metalData.originalUnit,
				symbol: metalData.symbol,
				source: 'yahoo_finance',
				description: metalData.shortName,
				timestamp: new Date().toISOString()
			});

			console.log(`[MetalPrice] ${metalData.nameKo}: $${metalData.priceUsdPerKg.toFixed(2)}/kg → ${priceKrwPerKg.toLocaleString()}원/kg`);
		}
	}

	// 3. Supabase에서 국내 금속 시세 조회 (항상 실행)
	try {
		const { data: localPrices, error } = await supabase
			.from('prices')
			.select('metal_name, price_per_kg, previous_price, change_percentage, is_active, updated_at')
			.eq('is_active', true)
			.order('metal_name');

		if (!error && localPrices) {
			result.sources.push('supabase');
			result.local = localPrices.map(p => ({
				...p,
				source: 'local'
			}));
			console.log(`[MetalPrice] Supabase 국내 시세 ${localPrices.length}건 조회`);
		} else if (error) {
			console.error('[MetalPrice] Supabase 조회 오류:', error.message);
		}
	} catch (error) {
		console.error('[MetalPrice] Supabase 조회 예외:', error.message);
	}

	// 4. 폴백: 국제 시세 실패 시 Supabase에서 구리/알루미늄 시세 사용
	if (result.international.length === 0 && result.local.length > 0) {
		console.log('[MetalPrice] 국제 시세 폴백 → Supabase');

		const copperLocal = result.local.find(p =>
			p.metal_name.includes('구리') || p.metal_name.toLowerCase().includes('copper')
		);
		const aluminumLocal = result.local.find(p =>
			p.metal_name.includes('알루미늄') || p.metal_name.toLowerCase().includes('aluminum')
		);

		if (copperLocal) {
			result.international.push({
				...copperLocal,
				metal_code: 'copper',
				source: 'local_fallback'
			});
		}
		if (aluminumLocal) {
			result.international.push({
				...aluminumLocal,
				metal_code: 'aluminum',
				source: 'local_fallback'
			});
		}
	}

	// 캐시 저장
	priceCache = result;
	priceCacheTimestamp = Date.now();

	console.log('[MetalPrice] 최종 결과 - 국제:', result.international.length, '건, 국내:', result.local.length, '건');

	return result;
}

/**
 * 금속 가격 캐시 초기화 (테스트용)
 */
export function clearMetalPriceCache() {
	priceCache = null;
	priceCacheTimestamp = null;
}
