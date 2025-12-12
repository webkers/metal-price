import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';

// 금고 재설정 스키마
const SafeResetSchema = z.object({
	reset_amount: z.number().nonnegative('금액은 0 이상이어야 합니다'),
	notes: z.string().max(500).optional()
});

/**
 * 금고금액 계산 함수
 * 최근 재설정 금액 + (재설정 이후 금고 입금 - 출금)
 */
async function calculateSafeBalance(supabase) {
	// 1. 최근 재설정 조회
	const { data: latestReset } = await supabase
		.from('safe_balance_resets')
		.select('*')
		.order('reset_at', { ascending: false })
		.limit(1)
		.maybeSingle();

	// 2. 재설정 이후 금고(method='safe') 거래만 합산
	let query = supabase
		.from('transactions')
		.select('type, amount')
		.eq('method', 'safe');

	if (latestReset) {
		query = query.gt('created_at', latestReset.reset_at);
	}

	const { data: transactions } = await query;

	// 3. 계산: 재설정금액 + 입금합계 - 출금합계
	let balance = Number(latestReset?.reset_amount) || 0;
	for (const t of transactions || []) {
		balance += t.type === 'income' ? Number(t.amount) : -Number(t.amount);
	}

	return { safeBalance: balance, lastReset: latestReset };
}

/**
 * 카테고리 DISTINCT 조회
 */
async function getDistinctCategories(supabase) {
	const { data } = await supabase
		.from('transactions')
		.select('category')
		.not('category', 'is', null)
		.neq('category', '')
		.order('category', { ascending: true });

	const categories = [...new Set(data?.map(r => r.category).filter(Boolean))];
	return categories;
}

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, request }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	try {
		// 기간 파라미터 파싱 (YYYY-MM-DD)
		const url = new URL(request.url);
		const startQ = url.searchParams.get('start');
		const endQ = url.searchParams.get('end');

		const fmt = (d) => {
			const y = d.getFullYear();
			const m = `${d.getMonth() + 1}`.padStart(2, '0');
			const day = `${d.getDate()}`.padStart(2, '0');
			return `${y}-${m}-${day}`;
		};
		const isValidDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
		const addMonths = (date, months) => {
			const d = new Date(date);
			d.setMonth(d.getMonth() + months);
			return d;
		};

		const today = new Date();
		const end = isValidDate(endQ) ? endQ : fmt(today);
		const start = isValidDate(startQ) ? startQ : fmt(addMonths(today, -1));

		const [from, to] = start > end ? [end, start] : [start, end];

		// 입출금 데이터 로드 (날짜순 최신순)
		const { data: transactions, error: txError } = await supabase
			.from('transactions')
			.select(`
				id,
				transaction_date,
				amount,
				type,
				method,
				category,
				notes,
				created_at,
				updated_at
			`)
			.gte('transaction_date', from)
			.lte('transaction_date', to)
			.order('transaction_date', { ascending: false })
			.order('created_at', { ascending: false });

		if (txError) {
			console.error('Transactions load error:', txError);
			throw error(500, '입출금 데이터를 불러오는데 실패했습니다');
		}

		// 금고금액 계산
		const { safeBalance, lastReset } = await calculateSafeBalance(supabase);

		// 카테고리 목록
		const categories = await getDistinctCategories(supabase);

		// 통계 계산
		const stats = {
			total_count: transactions?.length || 0,
			total_income: transactions?.reduce((sum, t) =>
				t.type === 'income' ? sum + Number(t.amount) : sum, 0) || 0,
			total_expense: transactions?.reduce((sum, t) =>
				t.type === 'expense' ? sum + Number(t.amount) : sum, 0) || 0,
			net_amount: transactions?.reduce((sum, t) =>
				t.type === 'income' ? sum + Number(t.amount) : sum - Number(t.amount), 0) || 0
		};

		return {
			transactions: transactions || [],
			stats,
			safeBalance,
			lastReset,
			categories,
			range: { start: from, end: to },
			meta: {
				title: '입출금 관리 - Metal Price Admin',
				description: '입출금 내역을 관리하고 금고금액을 추적합니다.'
			}
		};
	} catch (err) {
		console.error('Page load error:', err);
		throw error(500, '페이지를 불러오는데 실패했습니다');
	}
}

/** @type {import('./$types').Actions} */
export const actions = {
	// 거래 삭제
	delete: async ({ locals, request }) => {
		const { supabase } = locals;
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}
		const profile = locals.profile;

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
				.from('transactions')
				.select('id')
				.eq('id', id)
				.single();

			if (!existing) {
				return fail(404, { error: '존재하지 않는 거래 기록입니다' });
			}

			// 삭제
			const { error: deleteError } = await supabase
				.from('transactions')
				.delete()
				.eq('id', id);

			if (deleteError) {
				console.error('Delete error:', deleteError);
				return fail(500, { error: '거래 기록을 삭제하는데 실패했습니다' });
			}

			return {
				success: true,
				message: '거래 기록이 성공적으로 삭제되었습니다'
			};

		} catch (err) {
			console.error('Delete action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 금고금액 재설정
	resetSafeBalance: async ({ locals, request }) => {
		const { supabase } = locals;
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}
		const profile = locals.profile;

		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const resetAmountStr = formData.get('reset_amount')?.toString();
			const notes = formData.get('notes')?.toString() || '';

			// 숫자 파싱
			const resetAmount = parseFloat(resetAmountStr || '');
			if (isNaN(resetAmount)) {
				return fail(400, { error: '올바른 금액을 입력해주세요' });
			}

			// Zod 검증
			const validation = SafeResetSchema.safeParse({
				reset_amount: resetAmount,
				notes: notes || undefined
			});

			if (!validation.success) {
				const errors = validation.error.errors || [];
				return fail(400, {
					error: errors[0]?.message || '입력 데이터가 유효하지 않습니다'
				});
			}

			// 재설정 로그 저장
			const { error: insertError } = await supabase
				.from('safe_balance_resets')
				.insert({
					reset_amount: resetAmount,
					notes: notes || null
				});

			if (insertError) {
				console.error('Reset insert error:', insertError);
				return fail(500, { error: '금고금액 재설정에 실패했습니다' });
			}

			return {
				success: true,
				message: `금고금액이 ${resetAmount.toLocaleString()}원으로 재설정되었습니다`
			};

		} catch (err) {
			console.error('Reset action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
