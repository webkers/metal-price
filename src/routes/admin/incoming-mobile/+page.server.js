import { error, fail, redirect } from '@sveltejs/kit';
import {
	IncomingItemInputSchema,
	assertActiveItem,
	linkAiAnalysisToIncomingItem,
	normalizeIncomingPayload,
	parseIncomingFormData,
	recordIncomingPriceFeedback,
	validateIncomingInput
} from '$lib/server/incomingItems.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function load({ locals, url }) {
	const { supabase, user, profile } = locals;

	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	const today = new Date();
	const endQ = url.searchParams.get('end');
	const startQ = url.searchParams.get('start');
	const typeFilter = url.searchParams.get('type') || 'all';
	const end = DATE_RE.test(endQ || '') ? endQ : formatDate(today);
	const start = DATE_RE.test(startQ || '') ? startQ : formatDate(addDays(today, -45));
	const [from, to] = start > end ? [end, start] : [start, end];

	try {
		let recordsQuery = supabase
			.from('incoming_items')
			.select(`
				id,
				incoming_date,
				item_name,
				item_id,
				vendor_name,
				vehicle_number,
				weight_kg,
				deduction_kg,
				unit_price,
				total_price,
				notes,
				transaction_type,
				status,
				vehicle_weight_in,
				vehicle_weight_out,
				created_at,
				updated_at
			`)
			.gte('incoming_date', from)
			.lte('incoming_date', to);

		if (typeFilter === 'incoming' || typeFilter === 'outgoing') {
			recordsQuery = recordsQuery.eq('transaction_type', typeFilter);
		}

		const [recordsResult, itemsResult, pricesResult, vendorResult] = await Promise.all([
			recordsQuery
				.order('incoming_date', { ascending: false })
				.order('created_at', { ascending: false })
				.limit(120),
			supabase
				.from('items')
				.select('id, item_name, description, composition, estimated_value_per_kg, is_active')
				.eq('is_active', true)
				.order('item_name', { ascending: true }),
			supabase
				.from('prices')
				.select('metal_name, price_per_kg, previous_price, change_percentage')
				.eq('is_active', true)
				.order('metal_name', { ascending: true }),
			supabase
				.from('incoming_items')
				.select('vendor_name')
				.not('vendor_name', 'is', null)
				.neq('vendor_name', '')
				.order('vendor_name', { ascending: true })
				.limit(100)
		]);

		if (recordsResult.error) {
			console.error('Mobile incoming records load error:', recordsResult.error);
			throw error(500, '입출고 데이터를 불러오는데 실패했습니다.');
		}

		const records = recordsResult.data || [];
		const stats = calculateStats(records);
		const vendorNames = (vendorResult.data || [])
			.map((row) => row.vendor_name)
			.filter((name, index, array) => !!name && array.indexOf(name) === index);

		return {
			records,
			items: itemsResult.data || [],
			prices: pricesResult.data || [],
			vendorNames,
			stats,
			typeFilter,
			range: { start: from, end: to },
			meta: {
				title: '모바일 입출고 관리 - Metal Price Admin',
				description: '현장 모바일 입출고 등록 및 사진 AI 분석'
			}
		};
	} catch (err) {
		if (err.status) throw err;
		console.error('Mobile incoming load error:', err);
		throw error(500, '페이지를 불러오는데 실패했습니다.');
	}
}

export const actions = {
	create: async ({ request, locals }) => {
		const auth = await assertAdminSession(locals);
		if (!auth.ok) return auth.failure;

		const input = parseIncomingFormData(await request.formData());
		const result = await validateAndSave({ supabase: locals.supabase, userId: auth.user.id, input });
		if (!result.ok) return fail(result.status || 400, { error: result.error });

		return {
			success: true,
			record: result.record,
			message: result.record.status === 'completed' ? '완료 상태로 저장했습니다.' : '대기중 상태로 저장했습니다.'
		};
	},

	update: async ({ request, locals }) => {
		const auth = await assertAdminSession(locals);
		if (!auth.ok) return auth.failure;

		const formData = await request.formData();
		const id = formData.get('id')?.toString();
		if (!isUuid(id)) {
			return fail(400, { error: '올바른 ID 형식이 아닙니다.' });
		}

		const input = parseIncomingFormData(formData);
		const result = await validateAndSave({ supabase: locals.supabase, userId: auth.user.id, input, id });
		if (!result.ok) return fail(result.status || 400, { error: result.error });

		return {
			success: true,
			record: result.record,
			message: result.record.status === 'completed' ? '완료 상태로 수정했습니다.' : '대기중 상태로 수정했습니다.'
		};
	},

	delete: async ({ request, locals }) => {
		const auth = await assertAdminSession(locals);
		if (!auth.ok) return auth.failure;

		const formData = await request.formData();
		const id = formData.get('id')?.toString();
		if (!isUuid(id)) {
			return fail(400, { error: '올바른 ID 형식이 아닙니다.' });
		}

		const { error: deleteError } = await locals.supabase
			.from('incoming_items')
			.delete()
			.eq('id', id);

		if (deleteError) {
			console.error('Mobile incoming delete error:', deleteError);
			return fail(500, { error: '거래 기록 삭제에 실패했습니다.' });
		}

		return { success: true, id, message: '거래 기록을 삭제했습니다.' };
	}
};

async function validateAndSave({ supabase, userId, input, id = null }) {
	const basicValidation = validateIncomingInput(input);
	if (!basicValidation.ok) {
		return { ok: false, status: 400, error: basicValidation.error };
	}

	const schemaValidation = IncomingItemInputSchema.safeParse(input);
	if (!schemaValidation.success) {
		return {
			ok: false,
			status: 400,
			error: schemaValidation.error.issues?.[0]?.message || '입력 데이터가 유효하지 않습니다.'
		};
	}

	const itemCheck = await assertActiveItem(supabase, input.item_id);
	if (!itemCheck.ok) {
		return { ok: false, status: 400, error: itemCheck.error };
	}

	const payload = normalizeIncomingPayload(input, userId);
	let query;
	if (id) {
		query = supabase
			.from('incoming_items')
			.update(payload)
			.eq('id', id)
			.select()
			.single();
	} else {
		query = supabase
			.from('incoming_items')
			.insert({ ...payload, created_by: userId })
			.select()
			.single();
	}

	const { data, error: saveError } = await query;
	if (saveError) {
		console.error('Mobile incoming save error:', saveError);
		return { ok: false, status: 500, error: '거래 기록 저장에 실패했습니다.' };
	}

	await linkAiAnalysisToIncomingItem(supabase, input.ai_analysis_id, data.id);
	await recordIncomingPriceFeedback(supabase, input.ai_analysis_id, data, userId);

	return { ok: true, record: data };
}

async function assertAdminSession(locals) {
	const { session, user } = await locals.safeGetSession();
	if (!session || !user) {
		return {
			ok: false,
			failure: fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' })
		};
	}

	if (locals.profile?.role !== 'admin') {
		return {
			ok: false,
			failure: fail(403, { error: '관리자 권한이 필요합니다.' })
		};
	}

	return { ok: true, user };
}

function calculateStats(records) {
	const calc = (items) => {
		const grossWeight = items.reduce((sum, item) => sum + (Number(item.weight_kg) || 0), 0);
		const deduction = items.reduce((sum, item) => sum + (Number(item.deduction_kg) || 0), 0);
		const value = items.reduce((sum, item) => sum + (Number(item.total_price) || 0), 0);
		return {
			count: items.length,
			grossWeight,
			deduction,
			netWeight: grossWeight - deduction,
			value
		};
	};

	const incoming = calc(records.filter((item) => item.transaction_type !== 'outgoing'));
	const outgoing = calc(records.filter((item) => item.transaction_type === 'outgoing'));

	return {
		incoming,
		outgoing,
		total: calc(records),
		net: {
			weight: incoming.netWeight - outgoing.netWeight,
			profit: outgoing.value - incoming.value
		}
	};
}

function formatDate(date) {
	const year = date.getFullYear();
	const month = `${date.getMonth() + 1}`.padStart(2, '0');
	const day = `${date.getDate()}`.padStart(2, '0');
	return `${year}-${month}-${day}`;
}

function addDays(date, days) {
	const result = new Date(date);
	result.setDate(result.getDate() + days);
	return result;
}

function isUuid(value) {
	return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || '');
}
