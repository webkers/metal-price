import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';

// 입력 검증 스키마
const TransactionUpdateSchema = z.object({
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
export async function load({ locals, params }) {
	const { supabase, user, profile } = locals;
	const { id } = params;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	// UUID 형식 검증
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
		throw error(400, '올바른 ID 형식이 아닙니다');
	}

	try {
		// 특정 거래 데이터 로드
		const { data: transaction, error: txError } = await supabase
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
			.eq('id', id)
			.single();

		if (txError || !transaction) {
			console.error('Transaction load error:', txError);
			throw error(404, '거래 기록을 찾을 수 없습니다');
		}

		// 카테고리 목록
		const categories = await getDistinctCategories(supabase);

		return {
			transaction,
			categories,
			meta: {
				title: `거래 수정 - Metal Price Admin`,
				description: `거래 기록을 수정합니다.`
			}
		};
	} catch (err) {
		console.error('Page load error:', err);
		if (err.status) throw err;
		throw error(500, '페이지를 불러오는데 실패했습니다');
	}
}

/** @type {import('./$types').Actions} */
export const actions = {
	// 거래 정보 수정
	update: async ({ locals, params, request }) => {
		const { supabase } = locals;
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}
		const profile = locals.profile;
		const { id } = params;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		// UUID 형식 검증
		if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
			return fail(400, { error: '올바른 ID 형식이 아닙니다' });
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
				return fail(400, { error: '필수 항목을 입력해주세요' });
			}

			if (isNaN(amount) || amount <= 0) {
				return fail(400, { error: '금액을 올바르게 입력해주세요' });
			}

			// 스키마 검증
			const validation = TransactionUpdateSchema.safeParse({
				transaction_date: transactionDate,
				amount: amount,
				type: type,
				method: method,
				category: category,
				notes: notes
			});

			if (!validation.success) {
				const errors = validation.error.errors || [];
				return fail(400, {
					error: errors[0]?.message || '입력 데이터가 유효하지 않습니다'
				});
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

			// 데이터 업데이트
			const { error: updateError } = await supabase
				.from('transactions')
				.update({
					transaction_date: transactionDate,
					amount: amount,
					type: type,
					method: method,
					category: category || null,
					notes: notes || null
				})
				.eq('id', id);

			if (updateError) {
				console.error('Update error:', updateError);
				return fail(500, { error: '거래 기록을 수정하는데 실패했습니다' });
			}

			// 수정 완료 후 목록 페이지로 리디렉션
			throw redirect(303, '/admin/cashbook');

		} catch (err) {
			console.error('Update action error:', err);
			if (err.status) throw err;
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 거래 기록 삭제
	delete: async ({ locals, params }) => {
		const { supabase } = locals;
		const { session, user } = await locals.safeGetSession();

		console.log('[DELETE] 삭제 요청 시작:', { id: params.id, hasSession: !!session, hasUser: !!user });

		if (!session || !user) {
			console.log('[DELETE] 세션 없음');
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}
		const profile = locals.profile;
		const { id } = params;

		// 권한 확인
		if (!user || profile?.role !== 'admin') {
			console.log('[DELETE] 권한 없음:', { role: profile?.role });
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		// UUID 형식 검증
		if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
			console.log('[DELETE] 잘못된 UUID 형식:', id);
			return fail(400, { error: '올바른 ID 형식이 아닙니다' });
		}

		try {
			// 존재 여부 확인
			const { data: existing, error: selectError } = await supabase
				.from('transactions')
				.select('id')
				.eq('id', id)
				.single();

			if (selectError) {
				console.error('[DELETE] 조회 에러:', selectError);
			}

			if (!existing) {
				console.log('[DELETE] 거래 기록 없음:', id);
				return fail(404, { error: '존재하지 않는 거래 기록입니다' });
			}

			console.log('[DELETE] 거래 기록 발견, 삭제 시도:', id);

			// 하드 삭제
			const { error: deleteError } = await supabase
				.from('transactions')
				.delete()
				.eq('id', id);

			if (deleteError) {
				console.error('[DELETE] 삭제 에러:', deleteError);
				return fail(500, { error: deleteError.message || '거래 기록을 삭제하는데 실패했습니다' });
			}

			console.log('[DELETE] 삭제 성공, 리디렉션');
			// 삭제 완료 후 목록 페이지로 리디렉션
			throw redirect(303, '/admin/cashbook');

		} catch (err) {
			// redirect exception은 다시 throw
			if (err.status === 303) {
				throw err;
			}
			console.error('[DELETE] 예외 발생:', err);
			const errorMessage = err?.message || '서버 오류가 발생했습니다';
			return fail(500, { error: typeof errorMessage === 'string' ? errorMessage : '서버 오류가 발생했습니다' });
		}
	}
};
