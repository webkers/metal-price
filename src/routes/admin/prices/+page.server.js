import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';

// 입력 검증 스키마
const PriceSchema = z.object({
	metal_name: z.string()
		.min(1, '금속명을 입력해주세요')
		.max(50, '금속명은 50자 이하여야 합니다')
		.regex(/^[가-힣a-zA-Z0-9\s\(\)\-\.\,\:\[\]\_]+$/, '금속명에 사용할 수 없는 문자가 포함되어 있습니다'),
	price_per_kg: z.number()
		.positive('가격은 0보다 커야 합니다')
		.max(1000000, '가격이 너무 높습니다')
});

const UpdatePriceSchema = PriceSchema.extend({
	id: z.string().uuid('올바른 ID 형식이 아닙니다')
});

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	try {
		// 금속 가격 데이터 로드 (prices 테이블 사용)
		const { data: prices, error: pricesError } = await supabase
			.from('prices')
			.select(`
				id,
				metal_name,
				price_per_kg,
				previous_price,
				change_percentage,
				updated_at,
				created_at
			`)
			.eq('is_active', true)
			.order('updated_at', { ascending: false });

		if (pricesError) {
			console.error('Prices load error:', pricesError);
			throw error(500, '가격 데이터를 불러오는데 실패했습니다');
		}

		// 가격 히스토리 데이터 (최근 30일)
		const { data: history, error: historyError } = await supabase
			.from('price_history')
			.select(`
				id,
				metal_name,
				price_per_kg,
				previous_price,
				change_percentage,
				recorded_at
			`)
			.gte('recorded_at', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
			.order('recorded_at', { ascending: false })
			.limit(100);

		if (historyError) {
			console.error('History load error:', historyError);
			// 히스토리 로드 실패는 치명적이지 않음
		}

		// 통계 계산
		const stats = {
			total_metals: prices?.length || 0,
			avg_price: prices?.length > 0
				? Math.round(prices.reduce((sum, p) => sum + Number(p.price_per_kg), 0) / prices.length)
				: 0,
			highest_price: prices?.length > 0
				? Math.max(...prices.map(p => Number(p.price_per_kg)))
				: 0,
			total_changes_24h: 0 // 단순화: 나중에 별도 히스토리 테이블에서 계산
		};

		return {
			prices: prices || [],
			history: history || [],
			stats,
			meta: {
				title: '금속 단가 관리 - Metal Price Admin',
				description: '금속별 kg당 단가를 관리하고 가격 변동을 추적합니다.'
			}
		};
	} catch (err) {
		console.error('Page load error:', err);
		throw error(500, '페이지를 불러오는데 실패했습니다');
	}
}

/** @type {import('./$types').Actions} */
export const actions = {
	// 새 금속 가격 추가
	create: async ({ locals, request }) => {
		const { supabase } = locals;

		// 세션 재확인 및 관리자 권한 확인
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요' });
		}
		const profile = locals.profile;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const metalName = formData.get('metal_name')?.toString().trim();
			const priceStr = formData.get('price_per_kg')?.toString();

			// 기본 입력값 검증
			if (!metalName || !priceStr) {
				return fail(400, {
					error: '모든 필수 항목을 입력해주세요',
					metal_name: metalName,
					price_per_kg: priceStr
				});
			}

			const pricePerKg = parseFloat(priceStr);

			// 스키마 검증
			const validation = PriceSchema.safeParse({
				metal_name: metalName,
				price_per_kg: pricePerKg
			});

			if (!validation.success) {
				const errors = validation.error.errors;
				return fail(400, {
					error: errors[0]?.message || '입력 데이터가 유효하지 않습니다',
					metal_name: metalName,
					price_per_kg: priceStr,
					fieldErrors: Object.fromEntries(
						errors.map(err => [
							err.path && err.path.length > 0 ? err.path[0] : 'general',
							err.message
						])
					)
				});
			}

			// 중복 검사(활성/비활성 무관)
			const { data: existingAny } = await supabase
				.from('prices')
				.select('id, is_active')
				.eq('metal_name', metalName)
				.maybeSingle();

			if (existingAny && existingAny.is_active === true) {
				return fail(400, {
					error: '이미 존재하는 금속명입니다',
					metal_name: metalName,
					price_per_kg: priceStr
				});
			}

			// 비활성 중복이 있으면 재활성화 + 가격 갱신
			if (existingAny && existingAny.is_active === false) {
				const { data, error: reactivateError } = await supabase
					.from('prices')
					.update({ is_active: true, price_per_kg: pricePerKg, updated_by: user.id })
					.eq('id', existingAny.id)
					.select()
					.single();

				if (reactivateError) {
					console.error('Reactivate error:', reactivateError);
					// UNIQUE 등 특정 에러 매핑
					if (reactivateError.code === '23505') {
						return fail(400, { error: '이미 존재하는 금속명입니다', metal_name: metalName, price_per_kg: priceStr });
					}
					return fail(500, { error: '금속 가격을 추가하는데 실패했습니다', metal_name: metalName, price_per_kg: priceStr });
				}

				return {
					success: true,
					message: `${metalName} 가격이 성공적으로 추가되었습니다`,
					data
				};
			}

			// 신규 삽입(중복 없음)
			const { data, error: insertError } = await supabase
				.from('prices')
				.insert({
					metal_name: metalName,
					price_per_kg: pricePerKg,
					created_by: user.id,
					updated_by: user.id
				})
				.select()
				.single();

			if (insertError) {
				console.error('Insert error:', insertError);
				if (insertError.code === '23505') {
					return fail(400, { error: '이미 존재하는 금속명입니다', metal_name: metalName, price_per_kg: priceStr });
				}
				return fail(500, { error: '금속 가격을 추가하는데 실패했습니다', metal_name: metalName, price_per_kg: priceStr });
			}

			return {
				success: true,
				message: `${metalName} 가격이 성공적으로 추가되었습니다`,
				data
			};

		} catch (err) {
			console.error('Create action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 금속 가격 수정
	update: async ({ locals, request }) => {
		const { supabase } = locals;

		// 세션 재확인
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요' });
		}
		const profile = locals.profile;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const id = formData.get('id')?.toString();
			const metalName = formData.get('metal_name')?.toString().trim();
			const priceStr = formData.get('price_per_kg')?.toString();

			if (!id || !metalName || !priceStr) {
				return fail(400, { error: '모든 필수 항목을 입력해주세요' });
			}

			const pricePerKg = parseFloat(priceStr);

			// 스키마 검증
			const validation = UpdatePriceSchema.safeParse({
				id,
				metal_name: metalName,
				price_per_kg: pricePerKg
			});

			if (!validation.success) {
				const errors = validation.error.errors;
				return fail(400, {
					error: errors[0]?.message || '입력 데이터가 유효하지 않습니다',
					fieldErrors: Object.fromEntries(
						errors.map(err => [
							err.path && err.path.length > 0 ? err.path[0] : 'general',
							err.message
						])
					)
				});
			}

			// 존재 여부 확인(활성 조건 유지)
			const { data: existing } = await supabase
				.from('prices')
				.select('metal_name, price_per_kg')
				.eq('id', id)
				.eq('is_active', true)
				.single();

			if (!existing) {
				return fail(404, { error: '존재하지 않는 금속 가격입니다' });
			}

			// 다른 금속과 이름 중복 확인 (자기 자신 제외)
			const { data: duplicate } = await supabase
				.from('prices')
				.select('id')
				.eq('metal_name', metalName)
				.neq('id', id)
				.eq('is_active', true)
				.single();

			if (duplicate) {
				return fail(400, { error: '이미 존재하는 금속명입니다' });
			}

			// previous/change 계산 (금속명 변경 없음 가정)
			const prev = Number(existing.price_per_kg) || 0;
			const next = pricePerKg;
			let change_percentage = prev > 0 ? ((next - prev) / prev) * 100 : 0;
			// DB 제약: -100 <= change_percentage <= 100
			if (change_percentage > 100) change_percentage = 100;
			if (change_percentage < -100) change_percentage = -100;

			// 데이터 업데이트
			const { data, error: updateError } = await supabase
				.from('prices')
				.update({
					metal_name: metalName,
					price_per_kg: next,
					previous_price: prev,
					change_percentage,
					updated_by: user.id
				})
				.eq('id', id)
				.select()
				.single();

			if (updateError) {
				console.error('Update error:', updateError);
				if (updateError.code === '23505') {
					return fail(400, { error: '이미 존재하는 금속명입니다' });
				}
				return fail(500, { error: '가격을 수정하는데 실패했습니다' });
			}

			return {
				success: true,
				message: `${metalName} 가격이 성공적으로 수정되었습니다`,
				data
			};

		} catch (err) {
			console.error('Update action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 금속 가격 삭제 (소프트 삭제)
	delete: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const id = formData.get('id')?.toString();

			if (!id) {
				return fail(400, { error: 'ID가 필요합니다' });
			}

			// UUID 형식 검증
			if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
				return fail(400, { error: '올바른 ID 형식이 아닙니다' });
			}

			// 존재 여부 확인
			const { data: existing } = await supabase
				.from('prices')
				.select('metal_name, is_active')
				.eq('id', id)
				.single();

			if (!existing) {
				return fail(404, { error: '존재하지 않는 금속 가격입니다' });
			}

			if (!existing.is_active) {
				return fail(400, { error: '이미 삭제된 금속 가격입니다' });
			}

			// 소프트 삭제 (is_active = false)
			const { error: deleteError } = await supabase
				.from('prices')
				.update({ is_active: false })
				.eq('id', id);

			if (deleteError) {
				console.error('Delete error:', deleteError);
				return fail(500, { error: '가격을 삭제하는데 실패했습니다' });
			}

			return {
				success: true,
				message: `${existing.metal_name} 가격이 성공적으로 삭제되었습니다`
			};

		} catch (err) {
			console.error('Delete action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 대량 가격 업데이트 (CSV 가져오기 등)
	bulk_update: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const updatesStr = formData.get('updates')?.toString();

			if (!updatesStr) {
				return fail(400, { error: '업데이트 데이터가 필요합니다' });
			}

			let updates;
			try {
				updates = JSON.parse(updatesStr);
			} catch {
				return fail(400, { error: '잘못된 데이터 형식입니다' });
			}

			if (!Array.isArray(updates) || updates.length === 0) {
				return fail(400, { error: '업데이트할 데이터가 없습니다' });
			}

			if (updates.length > 50) {
				return fail(400, { error: '한 번에 최대 50개까지만 업데이트할 수 있습니다' });
			}

			const results = [];
			const errors = [];

			// 순차적으로 처리 (트랜잭션 대안)
			for (const update of updates) {
				try {
					const validation = UpdatePriceSchema.safeParse(update);
					if (!validation.success) {
						errors.push({
							metal_name: update.metal_name,
							error: validation.error.errors[0].message
						});
						continue;
					}

					const { data, error: updateError } = await supabase
						.from('prices')
						.update({
							price_per_kg: update.price_per_kg
						})
						.eq('id', update.id)
						.eq('is_active', true)
						.select()
						.single();

					if (updateError) {
						errors.push({
							metal_name: update.metal_name,
							error: '업데이트 실패'
						});
					} else {
						results.push(data);
					}
				} catch {
					errors.push({
						metal_name: update.metal_name,
						error: '처리 중 오류 발생'
					});
				}
			}

			return {
				success: true,
				message: `${results.length}개 항목이 업데이트되었습니다`,
				results,
				errors: errors.length > 0 ? errors : undefined
			};

		} catch (err) {
			console.error('Bulk update error:', err);
			return fail(500, { error: '대량 업데이트 중 오류가 발생했습니다' });
		}
	}
};