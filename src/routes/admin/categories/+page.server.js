import { error, fail, redirect } from '@sveltejs/kit';

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals }) {
  const { supabase, user, profile } = locals;

  if (!user || profile?.role !== 'admin') {
    throw redirect(303, '/login?error=unauthorized');
  }

  try {
    const { data: categories, error: catError } = await supabase
      .from('categories')
      .select('id, name, slug, description, is_active, sort_order, created_at, updated_at')
      .order('sort_order', { ascending: true });

    if (catError) {
      console.error('Categories load error:', catError);
      throw error(500, '카테고리 데이터를 불러오는데 실패했습니다');
    }

    return {
      categories: categories || [],
      meta: {
        title: '카테고리 관리 - Metal Price Admin',
        description: '상품 카테고리를 추가/수정/비활성화합니다.'
      }
    };
  } catch (err) {
    console.error('Categories page load error:', err);
    throw error(500, '페이지를 불러오는데 실패했습니다');
  }
}

/** @type {import('./$types').Actions} */
export const actions = {
  create: async ({ locals, request }) => {
    const { supabase, user, profile } = locals;
    if (!user || profile?.role !== 'admin') return fail(403, { error: '관리자 권한이 필요합니다' });

    const formData = await request.formData();
    const name = formData.get('name')?.toString().trim();
    const slug = formData.get('slug')?.toString().trim() || null;
    const description = formData.get('description')?.toString().trim() || null;
    const sortOrder = parseInt(formData.get('sort_order')?.toString() || '0', 10);

    if (!name) return fail(400, { error: '카테고리명을 입력해주세요' });

    const { data, error: insertError } = await supabase
      .from('categories')
      .insert({ name, slug, description, sort_order: isNaN(sortOrder) ? 0 : sortOrder })
      .select()
      .single();

    if (insertError) {
      console.error('Category insert error:', insertError);
      // 고유 제약조건 위반 처리 (중복 이름/슬러그)
      if (insertError.code === '23505') {
        return fail(400, { error: '이미 존재하는 카테고리명 또는 슬러그입니다' });
      }
      // RLS/권한 문제
      if (insertError.code === '42501') {
        return fail(403, { error: '권한이 없습니다. 관리자 권한 및 RLS 정책을 확인하세요.' });
      }
      return fail(500, { error: `카테고리를 추가하는데 실패했습니다 (${insertError.message || '알 수 없는 오류'})` });
    }
    return { success: true, data };
  },

  toggle: async ({ locals, request }) => {
    const { supabase, user, profile } = locals;
    if (!user || profile?.role !== 'admin') return fail(403, { error: '관리자 권한이 필요합니다' });

    const formData = await request.formData();
    const id = formData.get('id')?.toString();
    const next = formData.get('next')?.toString() === 'true';
    if (!id) return fail(400, { error: 'ID가 필요합니다' });

    const { error: updError } = await supabase
      .from('categories')
      .update({ is_active: next })
      .eq('id', id);

    if (updError) {
      console.error('Category toggle error:', updError);
      return fail(500, { error: '상태 변경에 실패했습니다' });
    }
    return { success: true };
  },

  delete: async ({ locals, request }) => {
    const { supabase, user, profile } = locals;
    if (!user || profile?.role !== 'admin') return fail(403, { error: '관리자 권한이 필요합니다' });

    const formData = await request.formData();
    const id = formData.get('id')?.toString();
    if (!id) return fail(400, { error: 'ID가 필요합니다' });

    // 간단한 UUID 형식 검증
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      return fail(400, { error: '올바른 ID 형식이 아닙니다' });
    }

    // 삭제 (items.category_id는 ON DELETE SET NULL 이므로 안전)
    const { error: delError } = await supabase
      .from('categories')
      .delete()
      .eq('id', id);

    if (delError) {
      console.error('Category delete error:', delError);
      if (delError.code === '42501') {
        return fail(403, { error: '권한이 없습니다. RLS/정책을 확인하세요.' });
      }
      return fail(500, { error: `삭제에 실패했습니다 (${delError.message || '알 수 없는 오류'})` });
    }

    return { success: true };
  }
};
