import { error, redirect, fail } from '@sveltejs/kit';
import { z } from 'zod';

// 입력 검증 스키마
const TransactionSchema = z.object({
	transaction_date: z.string()
		.min(1, '거래일을 선택해주세요')
		.regex(/^\d{4}-\d{2}-\d{2}$/, '올바른 날짜 형식이 아닙니다'),
	amount: z.number()
		.positive('금액은 0보다 커야 합니다')
		.max(999999999999, '금액은 1조 미만이어야 합니다'),
	type: z.enum(['income', 'expense'], {
		required_error: '입금/출금을 선택해주세요',
		invalid_type_error: '올바른 거래 유형을 선택해주세요'
	}),
	method: z.enum(['safe', 'transfer', 'other'], {
		required_error: '거래 종류를 선택해주세요',
		invalid_type_error: '올바른 거래 종류를 선택해주세요'
	}),
	category: z.string().max(100, '카테고리는 100자 이하여야 합니다').optional(),
	notes: z.string().max(500, '비고는 500자 이하여야 합니다').optional()
});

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
export async function load({ locals, url }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	// 카테고리 목록 가져오기
	const categories = await getDistinctCategories(supabase);

	// URL 파라미터에서 초기값 추출 (입/출고 연동용)
	const prefill = {
		type: url.searchParams.get('type') || '',
		category: url.searchParams.get('category') || '',
		amount: url.searchParams.get('amount') || '',
		notes: url.searchParams.get('notes') || '',
		from_incoming: url.searchParams.get('from_incoming') || ''
	};

	return {
		meta: {
			title: '신규 거래 등록 - Metal Price Admin',
			description: '새로운 입출금 거래를 등록합니다.'
		},
		categories,
		prefill
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	create: async ({ request, locals }) => {
		console.log('[CREATE TRANSACTION] 시작');
		const { supabase } = locals;

		// 세션 재확인
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			console.log('[CREATE TRANSACTION] 세션 없음');
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}
		const profile = locals.profile;

		// 관리자 권한 확인
		if (!user || profile?.role !== 'admin') {
			console.log('[CREATE TRANSACTION] 권한 없음');
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();

			const transactionDate = formData.get('transaction_date')?.toString().trim();
			const amountStr = formData.get('amount')?.toString();
			const type = formData.get('type')?.toString();
			const method = formData.get('method')?.toString() || 'safe';
			const categoryRaw = formData.get('category')?.toString().trim();
			const category = categoryRaw && categoryRaw.length > 0 ? categoryRaw : undefined;
			const notesRaw = formData.get('notes')?.toString().trim();
			const notes = notesRaw && notesRaw.length > 0 ? notesRaw : undefined;

			// 숫자 변환
			const amount = parseFloat(amountStr || '0');

			// 기본 검증
			if (!transactionDate || !type) {
				return fail(400, { error: '필수 항목을 입력해주세요.' });
			}

			if (isNaN(amount) || amount <= 0) {
				return fail(400, { error: '금액을 올바르게 입력해주세요.' });
			}

			// Zod 스키마 검증
			const validation = TransactionSchema.safeParse({
				transaction_date: transactionDate,
				amount: amount,
				type: type,
				method: method,
				category: category,
				notes: notes
			});

			if (!validation.success) {
				const errors = validation.error.errors || [];
				console.error('[CREATE TRANSACTION] Zod 검증 실패:', errors);
				return fail(400, {
					error: errors[0]?.message || '입력 데이터가 유효하지 않습니다',
					fieldErrors: errors.reduce((acc, err) => {
						const field = err.path[0];
						if (field) acc[field] = err.message;
						return acc;
					}, {})
				});
			}

			// 거래 기록 생성
			const { data: newTransaction, error: insertError } = await supabase
				.from('transactions')
				.insert({
					transaction_date: transactionDate,
					amount: amount,
					type: type,
					method: method,
					category: category || null,
					notes: notes || null
				})
				.select()
				.single();

			if (insertError) {
				console.error('[CREATE TRANSACTION] INSERT 실패:', insertError);
				return fail(400, { error: insertError.message || '거래 등록에 실패했습니다.' });
			}

			console.log('[CREATE TRANSACTION] INSERT 성공:', newTransaction?.id);
			return { success: true, id: newTransaction.id };

		} catch (err) {
			if (err.status === 303) {
				throw err;
			}
			console.error('[CREATE TRANSACTION] 오류:', err);
			return fail(500, { error: '서버 오류가 발생했습니다.' });
		}
	}
};
