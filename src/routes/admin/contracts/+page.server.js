import { error, fail, redirect } from '@sveltejs/kit';

const ESTIMATE_STORAGE_BUCKET = 'estimate-statements';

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
		const tab = url.searchParams.get('tab') === 'estimates' ? 'estimates' : 'contracts';

		// 계약서 + 산출 내역서 병렬 조회
		let contractsQuery = supabase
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

		let estimatesQuery = supabase
			.from('estimate_statements')
			.select(`
				id,
				title,
				company_name,
				document_date,
				source_file_name,
				source_file_type,
				source_file_size,
				analysis_model,
				status,
				notes,
				created_at,
				updated_at
			`)
			.eq('is_active', true)
			.order('created_at', { ascending: false });

		if (status !== 'all') {
			contractsQuery = contractsQuery.eq('status', status);
			estimatesQuery = estimatesQuery.eq('status', status);
		}

		if (search) {
			contractsQuery = contractsQuery.or(`title.ilike.%${search}%,company_name.ilike.%${search}%,extracted_text.ilike.%${search}%`);
			estimatesQuery = estimatesQuery.or(`title.ilike.%${search}%,company_name.ilike.%${search}%`);
		}

		const [contractsRes, estimatesRes] = await Promise.all([
			contractsQuery,
			estimatesQuery
		]);

		if (contractsRes.error) {
			console.error('Contracts load error:', contractsRes.error);
			throw error(500, '계약서 목록을 불러오는데 실패했습니다');
		}

		// 산출 내역서 테이블이 아직 없을 수도 있으니 부드럽게 처리
		const estimates = estimatesRes.error ? [] : (estimatesRes.data || []);
		if (estimatesRes.error) {
			console.warn('Estimate statements load warning:', estimatesRes.error?.message);
		}

		const contracts = contractsRes.data || [];

		const stats = {
			total: contracts.length,
			active: contracts.filter(c => c.status === 'active').length,
			archived: contracts.filter(c => c.status === 'archived').length,
			pdf: contracts.filter(c => c.source_file_type === 'pdf').length,
			hwp: contracts.filter(c => c.source_file_type === 'hwp').length,
			withText: contracts.filter(c => c.extracted_text && c.extracted_text.length > 100).length
		};

		const estimateStats = {
			total: estimates.length,
			active: estimates.filter(e => e.status === 'active').length,
			archived: estimates.filter(e => e.status === 'archived').length,
			pdf: estimates.filter(e => e.source_file_type === 'pdf').length,
			excel: estimates.filter(e => e.source_file_type === 'xlsx' || e.source_file_type === 'xls').length
		};

		return {
			contracts,
			estimates,
			stats,
			estimateStats,
			filters: { search, status, tab },
			meta: {
				title: '계약서 관리 - Metal Price Admin',
				description: '계약서 및 산출 내역서를 관리합니다.'
			}
		};
	} catch (err) {
		if (err?.status) throw err;
		console.error('Page load error:', err);
		throw error(500, '페이지를 불러오는데 실패했습니다');
	}
}

/** @type {import('./$types').Actions} */
export const actions = {
	// 계약서 삭제 (소프트 삭제)
	delete: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const id = formData.get('id')?.toString();

			if (!id) {
				return fail(400, { error: 'ID가 필요합니다' });
			}

			if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
				return fail(400, { error: '올바른 ID 형식이 아닙니다' });
			}

			const { data: existing, error: selectError } = await supabase
				.from('contracts')
				.select('title')
				.eq('id', id)
				.single();

			if (selectError || !existing) {
				return fail(404, { error: '존재하지 않는 계약서입니다' });
			}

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
	},

	// 산출 내역서 삭제 (소프트 삭제 + Storage 정리)
	deleteEstimate: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const id = formData.get('id')?.toString();

			if (!id) return fail(400, { error: 'ID가 필요합니다' });
			if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
				return fail(400, { error: '올바른 ID 형식이 아닙니다' });
			}

			const { data: existing, error: selectError } = await supabase
				.from('estimate_statements')
				.select('title, source_file_path')
				.eq('id', id)
				.single();

			if (selectError || !existing) {
				return fail(404, { error: '존재하지 않는 산출 내역서입니다' });
			}

			const { error: deleteError } = await supabase
				.from('estimate_statements')
				.update({
					is_active: false,
					updated_at: new Date().toISOString(),
					updated_by: user.id
				})
				.eq('id', id);

			if (deleteError) {
				console.error('Estimate delete error:', deleteError);
				return fail(500, { error: '산출 내역서를 삭제하는데 실패했습니다' });
			}

			// Storage 정리 (실패해도 진행)
			if (existing.source_file_path) {
				await supabase.storage.from(ESTIMATE_STORAGE_BUCKET).remove([existing.source_file_path]);
			}

			return {
				success: true,
				message: `"${existing.title}" 산출 내역서가 삭제되었습니다`
			};

		} catch (err) {
			console.error('Estimate delete action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
