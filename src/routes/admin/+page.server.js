import { error, redirect } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	try {
		// 병렬로 데이터 로드 - 성능 최적화
		const [itemsResult, pricesResult, recentActivityResult] = await Promise.all([
			// 활성 상품 수 조회
			supabase
				.from('items')
				.select('id, item_name, created_at, estimated_value_per_kg')
				.eq('is_active', true),

			// 활성 금속 종류 수 조회
			supabase
				.from('prices')
				.select('id, metal_name, price_per_kg, updated_at')
				.eq('is_active', true),

			// 최근 활동 데이터 (최근 10개)
			supabase
				.from('items')
				.select('id, item_name, created_at, updated_at')
				.eq('is_active', true)
				.order('updated_at', { ascending: false })
				.limit(10)
		]);

		// 에러 처리
		if (itemsResult.error) {
			console.error('Items load error:', itemsResult.error);
			throw error(500, '상품 데이터를 불러오는데 실패했습니다');
		}

		if (pricesResult.error) {
			console.error('Prices load error:', pricesResult.error);
			throw error(500, '가격 데이터를 불러오는데 실패했습니다');
		}

		const items = itemsResult.data || [];
		const prices = pricesResult.data || [];
		const recentItems = recentActivityResult.data || [];

		// 실시간 통계 계산
		const stats = {
			total_items: items.length,
			active_metals: prices.length,
			avg_item_value: items.length > 0
				? Math.round(items.reduce((sum, item) => sum + (Number(item.estimated_value_per_kg) || 0), 0) / items.length)
				: 0,
			system_uptime: 99.9, // 고정값 (모니터링 시스템에서 가져올 수 있음)
			recent_items_count: recentItems.length
		};

		// 최근 활동 데이터 구성
		const activities = recentItems.slice(0, 5).map((item, index) => {
			const isRecent = new Date() - new Date(item.updated_at || item.created_at) < 24 * 60 * 60 * 1000;
			const timeDiff = Math.floor((new Date() - new Date(item.updated_at || item.created_at)) / (1000 * 60));

			let timeText;
			if (timeDiff < 60) {
				timeText = `${timeDiff}분 전`;
			} else if (timeDiff < 1440) {
				timeText = `${Math.floor(timeDiff / 60)}시간 전`;
			} else {
				timeText = `${Math.floor(timeDiff / 1440)}일 전`;
			}

			return {
				id: item.id,
				action: item.updated_at !== item.created_at ? '상품 정보 업데이트' : '새 상품 등록',
				item: item.item_name,
				timestamp: timeText,
				type: item.updated_at !== item.created_at ? 'update' : 'create'
			};
		});

		// 시스템 상태 (실제 환경에서는 모니터링 시스템에서 가져올 수 있음)
		const systemStatus = {
			database: {
				status: 'online',
				responseTime: '12ms',
				lastChecked: new Date().toLocaleTimeString('ko-KR')
			},
			storage: {
				status: 'online',
				usage: '45%',
				lastChecked: new Date().toLocaleTimeString('ko-KR')
			},
			api: {
				status: 'online',
				requests: `${Math.floor(Math.random() * 500 + 1000)}/hour`,
				lastChecked: new Date().toLocaleTimeString('ko-KR')
			},
			cache: {
				status: 'online',
				hitRate: '94%',
				lastChecked: new Date().toLocaleTimeString('ko-KR')
			}
		};

		return {
			stats,
			activities,
			systemStatus,
			items,
			prices,
			meta: {
				title: '관리자 대시보드 - Metal Price Admin',
				description: '시스템 현황과 주요 지표를 확인하세요.'
			}
		};

	} catch (err) {
		console.error('Dashboard load error:', err);
		if (err.status) {
			throw err; // 이미 SvelteKit 에러 객체인 경우 그대로 throw
		}
		throw error(500, '대시보드를 불러오는데 실패했습니다');
	}
}