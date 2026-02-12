import { error, redirect, fail } from '@sveltejs/kit';
import { z } from 'zod';

const WinningBidSchema = z.object({
	announcement_title: z.string().min(1, '공고명을 입력해주세요').max(500, '공고명은 500자 이하여야 합니다'),
	region_sido: z.string().min(1, '시도를 선택해주세요'),
	region_sigungu: z.string().optional().default(''),
	winning_amount: z.number().nonnegative('낙찰금액은 0 이상이어야 합니다'),
	memo: z.string().optional().default('')
});

const ItemSchema = z.object({
	item_name: z.string().min(1, '품목명을 입력해주세요').max(200),
	quantity: z.number().int().positive('수량은 1 이상이어야 합니다')
});

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
	const { user, profile } = locals;
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	let elevatorBidItemsInfo = null;
	const elevatorBidId = url.searchParams.get('elevator_bid_id');

	if (elevatorBidId) {
		const { data } = await locals.supabase
			.from('elevator_bids')
			.select('items_info')
			.eq('id', elevatorBidId)
			.single();

		if (data?.items_info) {
			elevatorBidItemsInfo = data.items_info;
		}
	}

	return {
		elevatorBidItemsInfo,
		meta: {
			title: '낙찰 등록 - Metal Price Admin',
			description: '새로운 낙찰 정보를 등록합니다.'
		}
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	create: async ({ request, locals }) => {
		const { supabase } = locals;
		const { session, user } = await locals.safeGetSession();
		if (!session || !user) {
			return fail(401, { error: '세션이 만료되었습니다. 다시 로그인해주세요.' });
		}
		if (locals.profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();

			// 기본 정보 파싱
			const announcement_title = formData.get('announcement_title')?.toString().trim() || '';
			const region_sido = formData.get('region_sido')?.toString().trim() || '';
			const region_sigungu = formData.get('region_sigungu')?.toString().trim() || '';
			const winning_amount = parseFloat(formData.get('winning_amount')?.toString() || '0');
			const memo = formData.get('memo')?.toString().trim() || '';
			const elevator_bid_id = formData.get('elevator_bid_id')?.toString().trim() || null;

			// 기본 정보 검증
			const bidValidation = WinningBidSchema.safeParse({
				announcement_title,
				region_sido,
				region_sigungu,
				winning_amount: isNaN(winning_amount) ? -1 : winning_amount,
				memo
			});

			if (!bidValidation.success) {
				const msg = bidValidation.error.issues[0]?.message || '입력 데이터가 유효하지 않습니다';
				return fail(400, { error: msg });
			}

			// 물건 항목 파싱
			const itemNames = formData.getAll('item_name[]');
			const itemQuantities = formData.getAll('item_quantity[]');

			if (itemNames.length === 0) {
				return fail(400, { error: '최소 1개의 물건 항목을 추가해주세요' });
			}

			const items = [];
			for (let i = 0; i < itemNames.length; i++) {
				const name = itemNames[i]?.toString().trim() || '';
				const qty = parseInt(itemQuantities[i]?.toString() || '0');

				const itemValidation = ItemSchema.safeParse({ item_name: name, quantity: isNaN(qty) ? 0 : qty });
				if (!itemValidation.success) {
					const msg = itemValidation.error.issues[0]?.message || `항목 ${i + 1}의 데이터가 유효하지 않습니다`;
					return fail(400, { error: `항목 ${i + 1}: ${msg}` });
				}
				items.push({ item_name: name, quantity: qty });
			}

			// winning_bids INSERT
			const { data: newBid, error: bidError } = await supabase
				.from('winning_bids')
				.insert({
					announcement_title,
					region_sido,
					region_sigungu: region_sigungu || null,
					winning_amount,
					memo: memo || null,
					elevator_bid_id: elevator_bid_id || null,
					created_by: user.id
				})
				.select('id')
				.single();

			if (bidError) {
				console.error('Winning bid insert error:', bidError);
				return fail(500, { error: '낙찰 등록에 실패했습니다' });
			}

			// winning_bid_items INSERT
			const itemsToInsert = items.map(item => ({
				winning_bid_id: newBid.id,
				item_name: item.item_name,
				quantity: item.quantity
			}));

			const { error: itemsError } = await supabase
				.from('winning_bid_items')
				.insert(itemsToInsert);

			if (itemsError) {
				console.error('Winning bid items insert error:', itemsError);
				// 낙찰 정보도 롤백 (수동)
				await supabase.from('winning_bids').delete().eq('id', newBid.id);
				return fail(500, { error: '물건 항목 등록에 실패했습니다' });
			}

			throw redirect(303, `/admin/winning-bids/${newBid.id}`);

		} catch (err) {
			if (err?.status === 303) throw err;
			console.error('Create action error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
