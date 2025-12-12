import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';

// 일반 이벤트 스키마
const EventSchema = z.object({
	title: z.string().min(1, '제목을 입력해주세요').max(200, '제목은 200자 이내로 입력해주세요'),
	description: z.string().max(1000).optional(),
	start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '올바른 날짜 형식이 아닙니다'),
	end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
	start_time: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
	end_time: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
	is_all_day: z.boolean().default(true),
	category_id: z.string().uuid().optional().nullable()
});

// 반복 이벤트 스키마
const RecurringEventSchema = z.object({
	title: z.string().min(1, '제목을 입력해주세요').max(200, '제목은 200자 이내로 입력해주세요'),
	description: z.string().max(1000).optional(),
	start_time: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
	end_time: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
	is_all_day: z.boolean().default(true),
	category_id: z.string().uuid().optional().nullable(),
	recurrence_type: z.enum(['weekly', 'monthly', 'yearly']),
	recurrence_interval: z.number().int().positive().default(1),
	weekly_days: z.number().int().min(0).max(127).default(0),
	monthly_day: z.number().int().min(1).max(31).optional().nullable(),
	start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '올바른 날짜 형식이 아닙니다'),
	end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable()
});

/** @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
	const { supabase, user, profile } = locals;

	// 관리자 권한 확인
	if (!user || profile?.role !== 'admin') {
		throw redirect(303, '/login?error=unauthorized');
	}

	try {
		// URL 파라미터에서 년/월 가져오기
		const now = new Date();
		const yearParam = url.searchParams.get('year');
		const monthParam = url.searchParams.get('month');

		const year = yearParam ? parseInt(yearParam) : now.getFullYear();
		const month = monthParam ? parseInt(monthParam) : now.getMonth();

		// 달력 표시 범위 계산 (해당 월의 1일 ~ 말일)
		const monthStart = new Date(year, month, 1);
		const monthEnd = new Date(year, month + 1, 0);

		const formatDate = (d) => d.toISOString().split('T')[0];
		const startStr = formatDate(monthStart);
		const endStr = formatDate(monthEnd);

		// 1. 일반 이벤트 조회 (반복 이벤트 인스턴스 제외)
		const { data: events, error: eventsError } = await supabase
			.from('events')
			.select(`
				*,
				category:event_categories(id, name, color)
			`)
			.is('recurring_event_id', null)
			.or(`start_date.gte.${startStr},start_date.lte.${endStr},and(start_date.lte.${startStr},end_date.gte.${startStr})`)
			.order('start_date', { ascending: true })
			.order('start_time', { ascending: true, nullsFirst: true });

		if (eventsError) {
			console.error('Events load error:', eventsError);
			throw error(500, '이벤트를 불러오는데 실패했습니다');
		}

		// 2. 반복 이벤트 조회 (해당 월에 표시될 수 있는 것들)
		const { data: recurringEvents, error: recurringError } = await supabase
			.from('recurring_events')
			.select(`
				*,
				category:event_categories(id, name, color),
				exceptions:recurring_event_exceptions(*)
			`)
			.lte('start_date', endStr)
			.or(`end_date.is.null,end_date.gte.${startStr}`);

		if (recurringError) {
			console.error('Recurring events load error:', recurringError);
			throw error(500, '반복 이벤트를 불러오는데 실패했습니다');
		}

		// 3. 카테고리 목록 조회
		const { data: categories, error: categoriesError } = await supabase
			.from('event_categories')
			.select('*')
			.eq('is_active', true)
			.order('sort_order', { ascending: true });

		if (categoriesError) {
			console.error('Categories load error:', categoriesError);
			throw error(500, '카테고리를 불러오는데 실패했습니다');
		}

		// 4. 통계 계산
		const stats = {
			total_events: events?.length || 0,
			total_recurring: recurringEvents?.length || 0,
			categories_count: categories?.length || 0
		};

		return {
			events: events || [],
			recurringEvents: recurringEvents || [],
			categories: categories || [],
			stats,
			currentYear: year,
			currentMonth: month,
			meta: {
				title: '일정 관리 - Metal Price Admin',
				description: '캘린더 일정을 관리합니다.'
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
	// 일반 이벤트 생성
	createEvent: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const eventData = {
				title: formData.get('title')?.toString() || '',
				description: formData.get('description')?.toString() || null,
				start_date: formData.get('start_date')?.toString() || '',
				end_date: formData.get('end_date')?.toString() || null,
				start_time: formData.get('start_time')?.toString() || null,
				end_time: formData.get('end_time')?.toString() || null,
				is_all_day: formData.get('is_all_day') === 'true',
				category_id: formData.get('category_id')?.toString() || null
			};

			// 빈 문자열을 null로 변환
			if (!eventData.end_date) eventData.end_date = null;
			if (!eventData.start_time) eventData.start_time = null;
			if (!eventData.end_time) eventData.end_time = null;
			if (!eventData.category_id) eventData.category_id = null;

			// Zod 검증
			const validation = EventSchema.safeParse(eventData);
			if (!validation.success) {
				const errors = validation.error.errors || [];
				return fail(400, { error: errors[0]?.message || '입력 데이터가 유효하지 않습니다' });
			}

			// 이벤트 삽입
			const { error: insertError } = await supabase
				.from('events')
				.insert(validation.data);

			if (insertError) {
				console.error('Event insert error:', insertError);
				return fail(500, { error: '이벤트 생성에 실패했습니다' });
			}

			return { success: true, message: '이벤트가 생성되었습니다' };
		} catch (err) {
			console.error('Create event error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 일반 이벤트 수정
	updateEvent: async ({ locals, request }) => {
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

			const eventData = {
				title: formData.get('title')?.toString() || '',
				description: formData.get('description')?.toString() || null,
				start_date: formData.get('start_date')?.toString() || '',
				end_date: formData.get('end_date')?.toString() || null,
				start_time: formData.get('start_time')?.toString() || null,
				end_time: formData.get('end_time')?.toString() || null,
				is_all_day: formData.get('is_all_day') === 'true',
				category_id: formData.get('category_id')?.toString() || null
			};

			// 빈 문자열을 null로 변환
			if (!eventData.end_date) eventData.end_date = null;
			if (!eventData.start_time) eventData.start_time = null;
			if (!eventData.end_time) eventData.end_time = null;
			if (!eventData.category_id) eventData.category_id = null;

			// Zod 검증
			const validation = EventSchema.safeParse(eventData);
			if (!validation.success) {
				const errors = validation.error.errors || [];
				return fail(400, { error: errors[0]?.message || '입력 데이터가 유효하지 않습니다' });
			}

			// 이벤트 업데이트
			const { error: updateError } = await supabase
				.from('events')
				.update(validation.data)
				.eq('id', id);

			if (updateError) {
				console.error('Event update error:', updateError);
				return fail(500, { error: '이벤트 수정에 실패했습니다' });
			}

			return { success: true, message: '이벤트가 수정되었습니다' };
		} catch (err) {
			console.error('Update event error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 이벤트 삭제
	deleteEvent: async ({ locals, request }) => {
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

			const { error: deleteError } = await supabase
				.from('events')
				.delete()
				.eq('id', id);

			if (deleteError) {
				console.error('Event delete error:', deleteError);
				return fail(500, { error: '이벤트 삭제에 실패했습니다' });
			}

			return { success: true, message: '이벤트가 삭제되었습니다' };
		} catch (err) {
			console.error('Delete event error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 반복 이벤트 생성
	createRecurringEvent: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const eventData = {
				title: formData.get('title')?.toString() || '',
				description: formData.get('description')?.toString() || null,
				start_time: formData.get('start_time')?.toString() || null,
				end_time: formData.get('end_time')?.toString() || null,
				is_all_day: formData.get('is_all_day') === 'true',
				category_id: formData.get('category_id')?.toString() || null,
				recurrence_type: formData.get('recurrence_type')?.toString() || 'weekly',
				recurrence_interval: parseInt(formData.get('recurrence_interval')?.toString() || '1'),
				weekly_days: parseInt(formData.get('weekly_days')?.toString() || '0'),
				monthly_day: formData.get('monthly_day') ? parseInt(formData.get('monthly_day').toString()) : null,
				start_date: formData.get('start_date')?.toString() || '',
				end_date: formData.get('end_date')?.toString() || null
			};

			// 빈 문자열을 null로 변환
			if (!eventData.start_time) eventData.start_time = null;
			if (!eventData.end_time) eventData.end_time = null;
			if (!eventData.category_id) eventData.category_id = null;
			if (!eventData.end_date) eventData.end_date = null;

			// Zod 검증
			const validation = RecurringEventSchema.safeParse(eventData);
			if (!validation.success) {
				const errors = validation.error.errors || [];
				return fail(400, { error: errors[0]?.message || '입력 데이터가 유효하지 않습니다' });
			}

			// 반복 이벤트 삽입
			const { error: insertError } = await supabase
				.from('recurring_events')
				.insert(validation.data);

			if (insertError) {
				console.error('Recurring event insert error:', insertError);
				return fail(500, { error: '반복 이벤트 생성에 실패했습니다' });
			}

			return { success: true, message: '반복 이벤트가 생성되었습니다' };
		} catch (err) {
			console.error('Create recurring event error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 반복 이벤트 수정
	updateRecurringEvent: async ({ locals, request }) => {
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

			const eventData = {
				title: formData.get('title')?.toString() || '',
				description: formData.get('description')?.toString() || null,
				start_time: formData.get('start_time')?.toString() || null,
				end_time: formData.get('end_time')?.toString() || null,
				is_all_day: formData.get('is_all_day') === 'true',
				category_id: formData.get('category_id')?.toString() || null,
				recurrence_type: formData.get('recurrence_type')?.toString() || 'weekly',
				recurrence_interval: parseInt(formData.get('recurrence_interval')?.toString() || '1'),
				weekly_days: parseInt(formData.get('weekly_days')?.toString() || '0'),
				monthly_day: formData.get('monthly_day') ? parseInt(formData.get('monthly_day').toString()) : null,
				start_date: formData.get('start_date')?.toString() || '',
				end_date: formData.get('end_date')?.toString() || null
			};

			// 빈 문자열을 null로 변환
			if (!eventData.start_time) eventData.start_time = null;
			if (!eventData.end_time) eventData.end_time = null;
			if (!eventData.category_id) eventData.category_id = null;
			if (!eventData.end_date) eventData.end_date = null;

			// Zod 검증
			const validation = RecurringEventSchema.safeParse(eventData);
			if (!validation.success) {
				const errors = validation.error.errors || [];
				return fail(400, { error: errors[0]?.message || '입력 데이터가 유효하지 않습니다' });
			}

			// 반복 이벤트 업데이트
			const { error: updateError } = await supabase
				.from('recurring_events')
				.update(validation.data)
				.eq('id', id);

			if (updateError) {
				console.error('Recurring event update error:', updateError);
				return fail(500, { error: '반복 이벤트 수정에 실패했습니다' });
			}

			return { success: true, message: '반복 이벤트가 수정되었습니다' };
		} catch (err) {
			console.error('Update recurring event error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 반복 이벤트 삭제
	deleteRecurringEvent: async ({ locals, request }) => {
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

			const { error: deleteError } = await supabase
				.from('recurring_events')
				.delete()
				.eq('id', id);

			if (deleteError) {
				console.error('Recurring event delete error:', deleteError);
				return fail(500, { error: '반복 이벤트 삭제에 실패했습니다' });
			}

			return { success: true, message: '반복 이벤트가 삭제되었습니다' };
		} catch (err) {
			console.error('Delete recurring event error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	},

	// 반복 인스턴스 건너뛰기
	skipRecurringInstance: async ({ locals, request }) => {
		const { supabase, user, profile } = locals;

		if (!user || profile?.role !== 'admin') {
			return fail(403, { error: '관리자 권한이 필요합니다' });
		}

		try {
			const formData = await request.formData();
			const recurringEventId = formData.get('recurring_event_id')?.toString();
			const exceptionDate = formData.get('exception_date')?.toString();

			if (!recurringEventId || !exceptionDate) {
				return fail(400, { error: '필수 정보가 누락되었습니다' });
			}

			// 예외 추가
			const { error: insertError } = await supabase
				.from('recurring_event_exceptions')
				.insert({
					recurring_event_id: recurringEventId,
					exception_date: exceptionDate,
					exception_type: 'skip'
				});

			if (insertError) {
				console.error('Skip instance error:', insertError);
				return fail(500, { error: '인스턴스 건너뛰기에 실패했습니다' });
			}

			return { success: true, message: '해당 날짜의 일정이 건너뛰어졌습니다' };
		} catch (err) {
			console.error('Skip instance error:', err);
			return fail(500, { error: '서버 오류가 발생했습니다' });
		}
	}
};
