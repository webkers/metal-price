import { json } from '@sveltejs/kit';
import { getSidoList, getSigunguList, getEupmyeondongList } from '$lib/data/regions.js';

/**
 * 행정구역 API 엔드포인트
 *
 * GET /api/regions?level=sido
 * GET /api/regions?level=sigungu&sido=서울특별시
 * GET /api/regions?level=eupmyeondong&sido=서울특별시&sigungu=강남구
 */

/** @type {import('./$types').RequestHandler} */
export async function GET({ url }) {
	const level = url.searchParams.get('level');
	const sido = url.searchParams.get('sido');
	const sigungu = url.searchParams.get('sigungu');

	try {
		switch (level) {
			case 'sido':
				return json({
					success: true,
					data: getSidoList()
				});

			case 'sigungu':
				if (!sido) {
					return json({
						success: false,
						error: 'sido 파라미터가 필요합니다'
					}, { status: 400 });
				}
				return json({
					success: true,
					data: getSigunguList(sido)
				});

			case 'eupmyeondong':
				if (!sido || !sigungu) {
					return json({
						success: false,
						error: 'sido, sigungu 파라미터가 필요합니다'
					}, { status: 400 });
				}
				return json({
					success: true,
					data: getEupmyeondongList(sido, sigungu)
				});

			default:
				return json({
					success: false,
					error: 'level 파라미터가 필요합니다 (sido, sigungu, eupmyeondong)'
				}, { status: 400 });
		}
	} catch (error) {
		console.error('지역 API 오류:', error);
		return json({
			success: false,
			error: '서버 오류가 발생했습니다'
		}, { status: 500 });
	}
}
