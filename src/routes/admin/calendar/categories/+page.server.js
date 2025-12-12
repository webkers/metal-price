import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';

// 카테고리 스키마
const CategorySchema = z.object({
	name: z.string().min(1, '카테고리명을 입력해주세요').max(50, '카테고리명은 50자 이내로 입력해주세요'),
	color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, '올바른 색상 형식이 아닙니다'),
	description: z.string().max(200).optional(),
	sort_order: z.number().int().min(0).default(0),
	is_active: z.boolean().default(true)
});

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	try {
		// 카테고리 목록 조회
		const { data: categories, error: categoriesError } = await supabase
			.from('event_categories')
			.select('*')
			.order('sort_order', { ascending: true });

		if (categoriesError) {
			console.error('Categories load error:', categoriesError);
			throw error(500, '카테고리를 불러오는데 실패했습니다');
		}

		return {
			categories: categories || [],
			meta: {
				title: '일정 카테고리 관리 - Metal Price Admin',
				description: '일정 카테고리를 관리합니다.'
			}
		};
	} catch (err) {
		console.error('Page load error:', err);
		if (err?.status) throw err;
		throw error(500, '페이지를 불러오는데 실패했습니다');
	}
}

/** @type {import('./$types').Actions} */
export const actions = {
	// 카테고리 생성
	create: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const categoryData = {
				name: formData.get('name')?.toString() || '',
				color: formData.get('color')?.toString() || '#3B82F6',
				description: formData.get('description')?.toString() || null,
				sort_order: parseInt(formData.get('sort_order')?.toString() || '0'),
				is_active: formData.get('is_active') !== 'false'
			};

			// Zod 검증
			const validation = CategorySchema.safeParse(categoryData);
			if (!validation.success) {
				const errors = validation.error.errors || [];
				return fail(400, { error: errors[0]?.message || '입력 데이터가 유효하지 않습니다' });
			}

			// 중복 이름 확인
			const { data: existing } = await supabase
				.from('event_categories')
				.select('id')
				.eq('name', categoryData.name)
				.maybeSingle();

			if (existing) {
				return fail(400, { error: '이미 존재하는 카테고리명입니다' });
			}

			// 카테고리 삽입
			const { error: insertError } = await supabase
				.from('event_categories')
				.insert(validation.data);

			if (insertError) {
				console.error('Category insert error:', insertError);
				return fail(500, { error: '카테고리 생성에 실패했습니다' });
			}

			return { success: true, message: '카테고리가 생성되었습니다' };
		} catch (err) {
			console.error('Create category error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 카테고리 수정
	update: async ({ locals, request }) => {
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

			const categoryData = {
				name: formData.get('name')?.toString() || '',
				color: formData.get('color')?.toString() || '#3B82F6',
				description: formData.get('description')?.toString() || null,
				sort_order: parseInt(formData.get('sort_order')?.toString() || '0'),
				is_active: formData.get('is_active') !== 'false'
			};

			// Zod 검증
			const validation = CategorySchema.safeParse(categoryData);
			if (!validation.success) {
				const errors = validation.error.errors || [];
				return fail(400, { error: errors[0]?.message || '입력 데이터가 유효하지 않습니다' });
			}

			// 중복 이름 확인 (자기 자신 제외)
			const { data: existing } = await supabase
				.from('event_categories')
				.select('id')
				.eq('name', categoryData.name)
				.neq('id', id)
				.maybeSingle();

			if (existing) {
				return fail(400, { error: '이미 존재하는 카테고리명입니다' });
			}

			// 카테고리 업데이트
			const { error: updateError } = await supabase
				.from('event_categories')
				.update(validation.data)
				.eq('id', id);

			if (updateError) {
				console.error('Category update error:', updateError);
				return fail(500, { error: '카테고리 수정에 실패했습니다' });
			}

			return { success: true, message: '카테고리가 수정되었습니다' };
		} catch (err) {
			console.error('Update category error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 카테고리 삭제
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

			// 해당 카테고리를 사용하는 이벤트 확인
			const { data: eventsUsingCategory } = await supabase
				.from('events')
				.select('id')
				.eq('category_id', id)
				.limit(1);

			const { data: recurringUsingCategory } = await supabase
				.from('recurring_events')
				.select('id')
				.eq('category_id', id)
				.limit(1);

			if (eventsUsingCategory?.length || recurringUsingCategory?.length) {
				return fail(400, { error: '이 카테고리를 사용하는 이벤트가 있어 삭제할 수 없습니다. 먼저 해당 이벤트를 삭제하거나 다른 카테고리로 변경해주세요.' });
			}

			const { error: deleteError } = await supabase
				.from('event_categories')
				.delete()
				.eq('id', id);

			if (deleteError) {
				console.error('Category delete error:', deleteError);
				return fail(500, { error: '카테고리 삭제에 실패했습니다' });
			}

			return { success: true, message: '카테고리가 삭제되었습니다' };
		} catch (err) {
			console.error('Delete category error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
