import { error, redirect, fail } from '@sveltejs/kit';
import { z } from 'zod';

const UpdateBidSchema = z.object({
	announcement_title: z.string().min(1, '공고명을 입력해주세요').max(500),
	region_sido: z.string().min(1, '시도를 선택해주세요'),
	region_sigungu: z.string().optional().default(''),
	winning_amount: z.number().nonnegative('낙찰금액은 0 이상이어야 합니다'),
	status: z.enum(['waiting', 'in_progress', 'completed']),
	memo: z.string().optional().default('')
});

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, params }) {
	const { supabase, user, profile } = locals;

	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	const { id } = params;

	// 낙찰 정보 + 물건 항목 + 수거 기록 조회
	const { data: bid, error: bidError } = await supabase
		.from('winning_bids')
		.select(`
			*,
			winning_bid_items (
				id,
				item_name,
				quantity,
				created_at,
				winning_bid_collections (
					id,
					collected_quantity,
					collection_date,
					memo,
					created_at
				)
			)
		`)
		.eq('id', id)
		.single();

	if (bidError || !bid) {
		throw error(404, '낙찰 정보를 찾을 수 없습니다');
	}

	// 수거 기록을 날짜 내림차순 정렬
	if (bid.winning_bid_items) {
		for (const item of bid.winning_bid_items) {
			if (item.winning_bid_collections) {
				item.winning_bid_collections.sort((a, b) =>
					new Date(b.collection_date) - new Date(a.collection_date)
				);
			}
		}
	}

	return {
		bid,
		meta: {
			title: `${bid.announcement_title} - 낙찰 수거관리`,
			description: '낙찰 정보를 수정하고 수거 기록을 관리합니다.'
		}
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	// 낙찰 정보 수정
	update: async ({ request, locals, params }) => {
		const { supabase } = locals;
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) return fail(401, { error: '세션이 만료되었습니다' });
		if (locals.profile?.role !== 'admin') return fail(403, { error: '관리자 권한이 필요합니다' });

		try {
			const formData = await request.formData();
			const announcement_title = formData.get('announcement_title')?.toString().trim() || '';
			const region_sido = formData.get('region_sido')?.toString().trim() || '';
			const region_sigungu = formData.get('region_sigungu')?.toString().trim() || '';
			const winning_amount = parseFloat(formData.get('winning_amount')?.toString() || '0');
			const status = formData.get('status')?.toString().trim() || 'waiting';
			const memo = formData.get('memo')?.toString().trim() || '';

			const validation = UpdateBidSchema.safeParse({
				announcement_title,
				region_sido,
				region_sigungu,
				winning_amount: isNaN(winning_amount) ? -1 : winning_amount,
				status,
				memo
			});

			if (!validation.success) {
				return fail(400, { error: validation.error.issues[0]?.message || '입력 데이터가 유효하지 않습니다' });
			}

			// 물건 항목 처리
			const itemIds = formData.getAll('item_id[]');
			const itemNames = formData.getAll('item_name[]');
			const itemQuantities = formData.getAll('item_quantity[]');

			if (itemNames.length === 0) {
				return fail(400, { error: '최소 1개의 물건 항목이 필요합니다' });
			}

			// 항목 검증
			for (let i = 0; i < itemNames.length; i++) {
				const name = itemNames[i]?.toString().trim();
				const qty = parseInt(itemQuantities[i]?.toString() || '0');
				if (!name) return fail(400, { error: `항목 ${i + 1}: 품목명을 입력해주세요` });
				if (!qty || qty <= 0) return fail(400, { error: `항목 ${i + 1}: 수량을 1 이상 입력해주세요` });
			}

			// 낙찰 정보 UPDATE
			const { error: updateError } = await supabase
				.from('winning_bids')
				.update({
					announcement_title,
					region_sido,
					region_sigungu: region_sigungu || null,
					winning_amount,
					status,
					memo: memo || null
				})
				.eq('id', params.id);

			if (updateError) {
				console.error('Update error:', updateError);
				return fail(500, { error: '수정에 실패했습니다' });
			}

			// 기존 항목 조회
			const { data: existingItems } = await supabase
				.from('winning_bid_items')
				.select('id')
				.eq('winning_bid_id', params.id);

			const existingIds = new Set((existingItems || []).map(item => item.id));
			const submittedIds = new Set(itemIds.filter(id => id).map(id => id.toString()));

			// 삭제된 항목 처리 (수거 기록이 있는 항목은 CASCADE로 같이 삭제)
			const toDelete = [...existingIds].filter(id => !submittedIds.has(id));
			if (toDelete.length > 0) {
				await supabase.from('winning_bid_items').delete().in('id', toDelete);
			}

			// 항목 업데이트/추가
			for (let i = 0; i < itemNames.length; i++) {
				const itemId = itemIds[i]?.toString().trim();
				const name = itemNames[i]?.toString().trim();
				const qty = parseInt(itemQuantities[i]?.toString() || '0');

				if (itemId && existingIds.has(itemId)) {
					// 기존 항목 업데이트
					await supabase
						.from('winning_bid_items')
						.update({ item_name: name, quantity: qty })
						.eq('id', itemId);
				} else {
					// 새 항목 추가
					await supabase
						.from('winning_bid_items')
						.insert({
							winning_bid_id: params.id,
							item_name: name,
							quantity: qty
						});
				}
			}

			return { success: true, message: '낙찰 정보가 수정되었습니다' };

		} catch (err) {
			console.error('Update action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 수거 기록 일괄 추가
	addCollection: async ({ request, locals, params }) => {
		const { supabase } = locals;
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) return fail(401, { error: '세션이 만료되었습니다' });
		if (locals.profile?.role !== 'admin') return fail(403, { error: '관리자 권한이 필요합니다' });

		try {
			const formData = await request.formData();
			const collection_date = formData.get('collection_date')?.toString().trim();
			const memo = formData.get('collection_memo')?.toString().trim() || null;
			const collectionItemsRaw = formData.get('collection_items')?.toString();

			if (!collection_date) return fail(400, { error: '수거 날짜를 선택해주세요' });
			if (!collectionItemsRaw) return fail(400, { error: '수거 항목 데이터가 없습니다' });

			let collectionItems;
			try {
				collectionItems = JSON.parse(collectionItemsRaw);
			} catch {
				return fail(400, { error: '수거 항목 데이터 형식이 올바르지 않습니다' });
			}

			// 수량 > 0인 항목만 필터
			const itemsToInsert = collectionItems.filter(ci => ci.collected_quantity > 0);
			if (itemsToInsert.length === 0) {
				return fail(400, { error: '수거 수량이 입력된 항목이 없습니다' });
			}

			// 대상 항목들의 잔여수량 한번에 조회
			const itemIds = itemsToInsert.map(ci => ci.winning_bid_item_id);
			const { data: dbItems, error: fetchError } = await supabase
				.from('winning_bid_items')
				.select(`
					id,
					item_name,
					quantity,
					winning_bid_collections (collected_quantity)
				`)
				.in('id', itemIds);

			if (fetchError || !dbItems) {
				return fail(500, { error: '항목 조회에 실패했습니다' });
			}

			// all-or-nothing 잔여수량 검증
			const itemMap = new Map(dbItems.map(i => [i.id, i]));
			for (const ci of itemsToInsert) {
				const dbItem = itemMap.get(ci.winning_bid_item_id);
				if (!dbItem) {
					return fail(404, { error: `항목을 찾을 수 없습니다 (${ci.winning_bid_item_id})` });
				}
				const totalCollected = (dbItem.winning_bid_collections || [])
					.reduce((sum, c) => sum + c.collected_quantity, 0);
				const remaining = dbItem.quantity - totalCollected;
				if (ci.collected_quantity > remaining) {
					return fail(400, { error: `${dbItem.item_name}: 잔여수량(${remaining})을 초과할 수 없습니다` });
				}
			}

			// 배치 삽입
			const inserts = itemsToInsert.map(ci => ({
				winning_bid_item_id: ci.winning_bid_item_id,
				collected_quantity: ci.collected_quantity,
				collection_date,
				memo,
				created_by: user.id
			}));

			const { error: insertError } = await supabase
				.from('winning_bid_collections')
				.insert(inserts);

			if (insertError) {
				console.error('Collection batch insert error:', insertError);
				return fail(500, { error: '수거 기록 등록에 실패했습니다' });
			}

			return { success: true, message: `${inserts.length}건의 수거 기록이 등록되었습니다` };

		} catch (err) {
			console.error('AddCollection error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 수거 기록 삭제
	deleteCollection: async ({ request, locals }) => {
		const { supabase } = locals;
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) return fail(401, { error: '세션이 만료되었습니다' });
		if (locals.profile?.role !== 'admin') return fail(403, { error: '관리자 권한이 필요합니다' });

		try {
			const formData = await request.formData();
			const collectionId = formData.get('collection_id')?.toString().trim();

			if (!collectionId) return fail(400, { error: 'ID가 필요합니다' });

			const { error: deleteError } = await supabase
				.from('winning_bid_collections')
				.delete()
				.eq('id', collectionId);

			if (deleteError) {
				console.error('Collection delete error:', deleteError);
				return fail(500, { error: '수거 기록 삭제에 실패했습니다' });
			}

			return { success: true, message: '수거 기록이 삭제되었습니다' };

		} catch (err) {
			console.error('DeleteCollection error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
