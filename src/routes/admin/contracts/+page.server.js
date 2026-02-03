import { error, fail, redirect } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	try {
		// 검색 및 필터 파라미터
		const search = url.searchParams.get('search') || '';
		const status = url.searchParams.get('status') || 'all';

		// 계약서 목록 조회
		let query = supabase
			.from('contracts')
			.select(`
				id,
				title,
				company_name,
				business_number,
				source_file_name,
				source_file_type,
				extracted_text,
				status,
				notes,
				created_at,
				updated_at
			`)
			.eq('is_active', true)
			.order('created_at', { ascending: false });

		// 상태 필터
		if (status !== 'all') {
			query = query.eq('status', status);
		}

		// 검색 필터
		if (search) {
			query = query.or(`title.ilike.%${search}%,company_name.ilike.%${search}%,extracted_text.ilike.%${search}%`);
		}

		const { data: contracts, error: contractsError } = await query;

		if (contractsError) {
			console.error('Contracts load error:', contractsError);
			throw error(500, '계약서 목록을 불러오는데 실패했습니다');
		}

		// 통계 계산
		const allContracts = contracts || [];
		const stats = {
			total: allContracts.length,
			active: allContracts.filter(c => c.status === 'active').length,
			archived: allContracts.filter(c => c.status === 'archived').length,
			pdf: allContracts.filter(c => c.source_file_type === 'pdf').length,
			hwp: allContracts.filter(c => c.source_file_type === 'hwp').length,
			withText: allContracts.filter(c => c.extracted_text && c.extracted_text.length > 100).length
		};

		return {
			contracts: allContracts,
			stats,
			filters: { search, status },
			meta: {
				title: '계약서 관리 - Metal Price Admin',
				description: '계약서 샘플을 관리합니다.'
			}
		};
	} catch (err) {
		console.error('Page load error:', err);
		throw error(500, '페이지를 불러오는데 실패했습니다');
	}
}

/** @type {import('./$types').Actions} */
export const actions = {
	// 계약서 삭제 (소프트 삭제)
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
			const { data: existing, error: selectError } = await supabase
				.from('contracts')
				.select('title')
				.eq('id', id)
				.single();

			if (selectError || !existing) {
				return fail(404, { error: '존재하지 않는 계약서입니다' });
			}

			// 소프트 삭제 (is_active = false)
			const { error: deleteError } = await supabase
				.from('contracts')
				.update({
					is_active: false,
					updated_at: new Date().toISOString(),
					updated_by: user.id
				})
				.eq('id', id);

			if (deleteError) {
				console.error('Delete error:', deleteError);
				return fail(500, { error: '계약서를 삭제하는데 실패했습니다' });
			}

			return {
				success: true,
				message: `"${existing.title}" 계약서가 삭제되었습니다`
			};

		} catch (err) {
			console.error('Delete action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
