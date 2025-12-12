<script>
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';

	let { data, form } = $props();

	// 현재 날짜 상태
	let currentYear = $state(data.currentYear);
	let currentMonth = $state(data.currentMonth);

	// 이벤트 데이터
	let events = $state(data.events || []);
	let recurringEvents = $state(data.recurringEvents || []);
	let categories = $state(data.categories || []);

	// 모달 상태
	let showEventModal = $state(false);
	let showRecurringModal = $state(false);
	let editingEvent = $state(null);
	let editingRecurringEvent = $state(null);
	let selectedDate = $state(null);

	// 이벤트 폼 상태
	let eventForm = $state({
		title: '',
		description: '',
		start_date: '',
		end_date: '',
		start_time: '',
		end_time: '',
		is_all_day: true,
		category_id: ''
	});

	// 반복 이벤트 폼 상태
	let recurringForm = $state({
		title: '',
		description: '',
		start_time: '',
		end_time: '',
		is_all_day: true,
		category_id: '',
		recurrence_type: 'weekly',
		recurrence_interval: 1,
		weekly_days: 0,
		monthly_day: 1,
		start_date: '',
		end_date: ''
	});

	// 필터 상태
	let selectedCategoryFilter = $state('');

	// 요일 이름
	const dayNames = ['일', '월', '화', '수', '목', '금', '토'];
	const monthNames = ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'];

	// 반복 인스턴스 생성 함수
	function generateRecurringInstances(recurring, year, month) {
		const instances = [];
		const monthStart = new Date(year, month, 1);
		const monthEnd = new Date(year, month + 1, 0);
		const startDate = new Date(recurring.start_date);
		const endDate = recurring.end_date ? new Date(recurring.end_date) : null;
		const exceptions = recurring.exceptions || [];

		// 예외 날짜 Set
		const skipDates = new Set(
			exceptions.filter(e => e.exception_type === 'skip').map(e => e.exception_date)
		);

		const formatDate = (d) => {
			const y = d.getFullYear();
			const m = String(d.getMonth() + 1).padStart(2, '0');
			const day = String(d.getDate()).padStart(2, '0');
			return `${y}-${m}-${day}`;
		};

		let current = new Date(monthStart);

		while (current <= monthEnd) {
			const dateStr = formatDate(current);

			// 시작일 이전이거나 종료일 이후면 건너뛰기
			if (current < startDate || (endDate && current > endDate)) {
				current.setDate(current.getDate() + 1);
				continue;
			}

			// 예외 날짜면 건너뛰기
			if (skipDates.has(dateStr)) {
				current.setDate(current.getDate() + 1);
				continue;
			}

			let shouldShow = false;

			switch (recurring.recurrence_type) {
				case 'weekly': {
					const dayOfWeek = current.getDay();
					const dayBit = 1 << dayOfWeek;
					if ((recurring.weekly_days & dayBit) !== 0) {
						shouldShow = true;
					}
					break;
				}
				case 'monthly': {
					if (current.getDate() === recurring.monthly_day) {
						shouldShow = true;
					}
					break;
				}
				case 'yearly': {
					const startMonth = startDate.getMonth();
					const startDay = startDate.getDate();
					if (current.getMonth() === startMonth && current.getDate() === startDay) {
						shouldShow = true;
					}
					break;
				}
			}

			if (shouldShow) {
				instances.push({
					...recurring,
					instance_date: dateStr,
					is_recurring: true,
					display_date: dateStr
				});
			}

			current.setDate(current.getDate() + 1);
		}

		return instances;
	}

	// 달력 날짜 계산
	let calendarDays = $derived(() => {
		const firstDay = new Date(currentYear, currentMonth, 1);
		const lastDay = new Date(currentYear, currentMonth + 1, 0);
		const startDayOfWeek = firstDay.getDay();
		const daysInMonth = lastDay.getDate();

		const days = [];

		// 이전 달 날짜 채우기
		const prevMonthLastDay = new Date(currentYear, currentMonth, 0).getDate();
		for (let i = startDayOfWeek - 1; i >= 0; i--) {
			const day = prevMonthLastDay - i;
			const date = new Date(currentYear, currentMonth - 1, day);
			days.push({
				day,
				date,
				dateStr: formatDateStr(date),
				isCurrentMonth: false,
				isToday: false,
				events: []
			});
		}

		// 현재 달 날짜
		const today = new Date();
		for (let day = 1; day <= daysInMonth; day++) {
			const date = new Date(currentYear, currentMonth, day);
			const dateStr = formatDateStr(date);
			const isToday =
				today.getFullYear() === currentYear &&
				today.getMonth() === currentMonth &&
				today.getDate() === day;

			days.push({
				day,
				date,
				dateStr,
				isCurrentMonth: true,
				isToday,
				events: []
			});
		}

		// 다음 달 날짜로 6주 채우기
		const remainingDays = 42 - days.length;
		for (let day = 1; day <= remainingDays; day++) {
			const date = new Date(currentYear, currentMonth + 1, day);
			days.push({
				day,
				date,
				dateStr: formatDateStr(date),
				isCurrentMonth: false,
				isToday: false,
				events: []
			});
		}

		// 일반 이벤트 배치
		const filteredEvents = selectedCategoryFilter
			? events.filter(e => e.category_id === selectedCategoryFilter)
			: events;

		for (const event of filteredEvents) {
			const dayItem = days.find(d => d.dateStr === event.start_date);
			if (dayItem) {
				dayItem.events.push({ ...event, is_recurring: false });
			}
		}

		// 반복 이벤트 인스턴스 배치
		const filteredRecurring = selectedCategoryFilter
			? recurringEvents.filter(e => e.category_id === selectedCategoryFilter)
			: recurringEvents;

		for (const recurring of filteredRecurring) {
			const instances = generateRecurringInstances(recurring, currentYear, currentMonth);
			for (const instance of instances) {
				const dayItem = days.find(d => d.dateStr === instance.instance_date);
				if (dayItem) {
					dayItem.events.push(instance);
				}
			}
		}

		return days;
	});

	// 날짜 포맷
	function formatDateStr(date) {
		const y = date.getFullYear();
		const m = String(date.getMonth() + 1).padStart(2, '0');
		const d = String(date.getDate()).padStart(2, '0');
		return `${y}-${m}-${d}`;
	}

	// 월 네비게이션
	function prevMonth() {
		if (currentMonth === 0) {
			currentMonth = 11;
			currentYear -= 1;
		} else {
			currentMonth -= 1;
		}
		navigateToMonth();
	}

	function nextMonth() {
		if (currentMonth === 11) {
			currentMonth = 0;
			currentYear += 1;
		} else {
			currentMonth += 1;
		}
		navigateToMonth();
	}

	function goToday() {
		const today = new Date();
		currentYear = today.getFullYear();
		currentMonth = today.getMonth();
		navigateToMonth();
	}

	function navigateToMonth() {
		goto(`/admin/calendar?year=${currentYear}&month=${currentMonth}`, { replaceState: true });
	}

	// 날짜 클릭 핸들러
	function handleDateClick(dateStr) {
		selectedDate = dateStr;
		eventForm = {
			title: '',
			description: '',
			start_date: dateStr,
			end_date: '',
			start_time: '',
			end_time: '',
			is_all_day: true,
			category_id: ''
		};
		editingEvent = null;
		showEventModal = true;
	}

	// 이벤트 클릭 핸들러
	function handleEventClick(event, e) {
		e.stopPropagation();

		if (event.is_recurring) {
			// 반복 이벤트인 경우
			editingRecurringEvent = event;
			recurringForm = {
				title: event.title || '',
				description: event.description || '',
				start_time: event.start_time || '',
				end_time: event.end_time || '',
				is_all_day: event.is_all_day ?? true,
				category_id: event.category_id || '',
				recurrence_type: event.recurrence_type || 'weekly',
				recurrence_interval: event.recurrence_interval || 1,
				weekly_days: event.weekly_days || 0,
				monthly_day: event.monthly_day || 1,
				start_date: event.start_date || '',
				end_date: event.end_date || ''
			};
			showRecurringModal = true;
		} else {
			// 일반 이벤트인 경우
			editingEvent = event;
			eventForm = {
				title: event.title || '',
				description: event.description || '',
				start_date: event.start_date || '',
				end_date: event.end_date || '',
				start_time: event.start_time || '',
				end_time: event.end_time || '',
				is_all_day: event.is_all_day ?? true,
				category_id: event.category_id || ''
			};
			showEventModal = true;
		}
	}

	// 반복 이벤트 추가 버튼
	function openRecurringModal() {
		const today = new Date();
		editingRecurringEvent = null;
		recurringForm = {
			title: '',
			description: '',
			start_time: '',
			end_time: '',
			is_all_day: true,
			category_id: '',
			recurrence_type: 'weekly',
			recurrence_interval: 1,
			weekly_days: 0,
			monthly_day: 1,
			start_date: formatDateStr(today),
			end_date: ''
		};
		showRecurringModal = true;
	}

	// 모달 닫기
	function closeEventModal() {
		showEventModal = false;
		editingEvent = null;
	}

	function closeRecurringModal() {
		showRecurringModal = false;
		editingRecurringEvent = null;
	}

	// 요일 토글 (비트마스크)
	function toggleWeekday(dayIndex) {
		const bit = 1 << dayIndex;
		if ((recurringForm.weekly_days & bit) !== 0) {
			recurringForm.weekly_days &= ~bit;
		} else {
			recurringForm.weekly_days |= bit;
		}
	}

	function isWeekdaySelected(dayIndex) {
		const bit = 1 << dayIndex;
		return (recurringForm.weekly_days & bit) !== 0;
	}

	// 폼 제출 핸들러
	function handleEventSubmit() {
		return async ({ result, update }) => {
			if (result.type === 'success') {
				closeEventModal();
				await update();
				// 데이터 새로고침
				events = data.events || [];
			}
		};
	}

	function handleRecurringSubmit() {
		return async ({ result, update }) => {
			if (result.type === 'success') {
				closeRecurringModal();
				await update();
				// 데이터 새로고침
				recurringEvents = data.recurringEvents || [];
			}
		};
	}

	// form 결과에 따른 처리
	$effect(() => {
		if (form?.success) {
			showEventModal = false;
			showRecurringModal = false;
			editingEvent = null;
			editingRecurringEvent = null;
		}
	});

	// 데이터 동기화
	$effect(() => {
		events = data.events || [];
		recurringEvents = data.recurringEvents || [];
		categories = data.categories || [];
		currentYear = data.currentYear;
		currentMonth = data.currentMonth;
	});
</script>

<div class="space-y-6">
	<!-- 헤더 -->
	<div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
		<div>
			<h1 class="text-2xl font-bold notion-text-primary">일정 관리</h1>
			<p class="notion-text-secondary text-sm mt-1">캘린더에서 일정을 관리합니다</p>
		</div>
		<div class="flex gap-2">
			<a
				href="/admin/calendar/categories"
				class="notion-button-secondary text-sm"
			>
				카테고리 관리
			</a>
			<button
				onclick={openRecurringModal}
				class="notion-button text-sm"
			>
				+ 반복 일정 추가
			</button>
		</div>
	</div>

	<!-- 통계 카드 -->
	<div class="grid grid-cols-1 md:grid-cols-3 gap-4">
		<div class="notion-card p-4 text-center">
			<div class="text-2xl font-bold notion-text-primary">{data.stats?.total_events || 0}</div>
			<div class="notion-text-secondary text-sm">일반 이벤트</div>
		</div>
		<div class="notion-card p-4 text-center">
			<div class="text-2xl font-bold notion-text-primary">{data.stats?.total_recurring || 0}</div>
			<div class="notion-text-secondary text-sm">반복 이벤트</div>
		</div>
		<div class="notion-card p-4 text-center">
			<div class="text-2xl font-bold notion-text-primary">{data.stats?.categories_count || 0}</div>
			<div class="notion-text-secondary text-sm">카테고리</div>
		</div>
	</div>

	<!-- 캘린더 카드 -->
	<div class="notion-card p-4">
		<!-- 캘린더 헤더 -->
		<div class="flex flex-col sm:flex-row justify-between items-center gap-4 mb-6">
			<div class="flex items-center gap-4">
				<button
					onclick={prevMonth}
					class="p-2 hover:bg-gray-100 rounded-lg transition-colors"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7" />
					</svg>
				</button>
				<h2 class="text-xl font-bold notion-text-primary min-w-[140px] text-center">
					{currentYear}년 {monthNames[currentMonth]}
				</h2>
				<button
					onclick={nextMonth}
					class="p-2 hover:bg-gray-100 rounded-lg transition-colors"
				>
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
					</svg>
				</button>
				<button
					onclick={goToday}
					class="px-3 py-1 text-sm border rounded-lg hover:bg-gray-50 transition-colors"
				>
					오늘
				</button>
			</div>

			<!-- 카테고리 필터 -->
			<div class="flex items-center gap-2">
				<label class="text-sm notion-text-secondary">카테고리:</label>
				<select
					bind:value={selectedCategoryFilter}
					class="px-3 py-1.5 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
				>
					<option value="">전체</option>
					{#each categories as category}
						<option value={category.id}>
							{category.name}
						</option>
					{/each}
				</select>
			</div>
		</div>

		<!-- 요일 헤더 -->
		<div class="grid grid-cols-7 gap-1 mb-2">
			{#each dayNames as day, i}
				<div class="text-center py-2 text-sm font-medium {i === 0 ? 'text-red-500' : i === 6 ? 'text-blue-500' : 'notion-text-secondary'}">
					{day}
				</div>
			{/each}
		</div>

		<!-- 날짜 그리드 -->
		<div class="grid grid-cols-7 gap-1">
			{#each calendarDays() as day}
				<button
					onclick={() => handleDateClick(day.dateStr)}
					class="min-h-24 p-1 border rounded-lg text-left transition-colors
						{day.isCurrentMonth ? 'bg-white hover:bg-gray-50' : 'bg-gray-50 hover:bg-gray-100'}
						{day.isToday ? 'ring-2 ring-blue-500' : 'border-gray-200'}"
				>
					<div class="flex justify-between items-start mb-1">
						<span class="text-sm font-medium
							{!day.isCurrentMonth ? 'opacity-40' : ''}
							{day.date.getDay() === 0 ? 'text-red-500' : day.date.getDay() === 6 ? 'text-blue-500' : 'notion-text-primary'}">
							{day.day}
						</span>
						{#if day.isToday}
							<span class="text-xs bg-blue-500 text-white px-1 rounded">오늘</span>
						{/if}
					</div>

					<!-- 이벤트 목록 -->
					<div class="space-y-0.5 overflow-hidden max-h-16">
						{#each day.events.slice(0, 3) as event}
							<button
								onclick={(e) => handleEventClick(event, e)}
								class="w-full text-left text-xs truncate rounded px-1 py-0.5 flex items-center gap-1"
								style="background-color: {event.category?.color || '#6B7280'}20; border-left: 2px solid {event.category?.color || '#6B7280'};"
							>
								<span class="truncate">{event.title}</span>
								{#if event.is_recurring}
									<span class="flex-shrink-0 text-[10px] bg-gray-200 px-1 rounded">반복</span>
								{/if}
							</button>
						{/each}
						{#if day.events.length > 3}
							<div class="text-xs notion-text-tertiary text-center">
								+{day.events.length - 3}개 더보기
							</div>
						{/if}
					</div>
				</button>
			{/each}
		</div>
	</div>

	<!-- 카테고리 범례 -->
	<div class="notion-card p-4">
		<h3 class="text-sm font-medium notion-text-primary mb-3">카테고리 범례</h3>
		<div class="flex flex-wrap gap-3">
			{#each categories as category}
				<div class="flex items-center gap-2">
					<div
						class="w-3 h-3 rounded-full"
						style="background-color: {category.color};"
					></div>
					<span class="text-sm notion-text-secondary">{category.name}</span>
				</div>
			{/each}
		</div>
	</div>
</div>

<!-- 일반 이벤트 모달 -->
{#if showEventModal}
	<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
		<div class="notion-card max-w-md w-full p-6 max-h-[90vh] overflow-y-auto">
			<div class="flex justify-between items-center mb-4">
				<h3 class="text-lg font-bold notion-text-primary">
					{editingEvent ? '이벤트 수정' : '새 이벤트'}
				</h3>
				<button onclick={closeEventModal} class="p-1 hover:bg-gray-100 rounded">
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>

			<form
				method="POST"
				action={editingEvent ? '?/updateEvent' : '?/createEvent'}
				use:enhance={handleEventSubmit}
				class="space-y-4"
			>
				{#if editingEvent}
					<input type="hidden" name="id" value={editingEvent.id} />
				{/if}

				<div>
					<label class="block text-sm font-medium notion-text-primary mb-1">제목 *</label>
					<input
						type="text"
						name="title"
						bind:value={eventForm.title}
						class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
						placeholder="이벤트 제목"
						required
					/>
				</div>

				<div>
					<label class="block text-sm font-medium notion-text-primary mb-1">내용</label>
					<textarea
						name="description"
						bind:value={eventForm.description}
						class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
						rows="3"
						placeholder="이벤트 설명"
					></textarea>
				</div>

				<div>
					<label class="flex items-center gap-2">
						<input
							type="checkbox"
							name="is_all_day"
							bind:checked={eventForm.is_all_day}
							value="true"
							class="rounded"
						/>
						<span class="text-sm notion-text-primary">종일</span>
					</label>
					<input type="hidden" name="is_all_day" value={eventForm.is_all_day ? 'true' : 'false'} />
				</div>

				<div class="grid grid-cols-2 gap-4">
					<div>
						<label class="block text-sm font-medium notion-text-primary mb-1">시작일 *</label>
						<input
							type="date"
							name="start_date"
							bind:value={eventForm.start_date}
							class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
							required
						/>
					</div>
					<div>
						<label class="block text-sm font-medium notion-text-primary mb-1">종료일</label>
						<input
							type="date"
							name="end_date"
							bind:value={eventForm.end_date}
							class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
						/>
					</div>
				</div>

				{#if !eventForm.is_all_day}
					<div class="grid grid-cols-2 gap-4">
						<div>
							<label class="block text-sm font-medium notion-text-primary mb-1">시작 시간</label>
							<input
								type="time"
								name="start_time"
								bind:value={eventForm.start_time}
								class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
							/>
						</div>
						<div>
							<label class="block text-sm font-medium notion-text-primary mb-1">종료 시간</label>
							<input
								type="time"
								name="end_time"
								bind:value={eventForm.end_time}
								class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
							/>
						</div>
					</div>
				{/if}

				<div>
					<label class="block text-sm font-medium notion-text-primary mb-1">카테고리</label>
					<select
						name="category_id"
						bind:value={eventForm.category_id}
						class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
					>
						<option value="">선택 안함</option>
						{#each categories as category}
							<option value={category.id}>{category.name}</option>
						{/each}
					</select>
				</div>

				{#if form?.error}
					<div class="p-3 bg-red-50 text-red-600 rounded-lg text-sm">
						{form.error}
					</div>
				{/if}

				<div class="flex gap-2 pt-4">
					{#if editingEvent}
						<form method="POST" action="?/deleteEvent" use:enhance class="flex-1">
							<input type="hidden" name="id" value={editingEvent.id} />
							<button
								type="submit"
								class="w-full py-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 transition-colors"
								onclick={(e) => {
									if (!confirm('이 이벤트를 삭제하시겠습니까?')) {
										e.preventDefault();
									}
								}}
							>
								삭제
							</button>
						</form>
					{/if}
					<button
						type="button"
						onclick={closeEventModal}
						class="flex-1 py-2 border rounded-lg hover:bg-gray-50 transition-colors"
					>
						취소
					</button>
					<button
						type="submit"
						class="flex-1 py-2 notion-button"
					>
						{editingEvent ? '수정' : '생성'}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}

<!-- 반복 이벤트 모달 -->
{#if showRecurringModal}
	<div class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
		<div class="notion-card max-w-md w-full p-6 max-h-[90vh] overflow-y-auto">
			<div class="flex justify-between items-center mb-4">
				<h3 class="text-lg font-bold notion-text-primary">
					{editingRecurringEvent ? '반복 이벤트 수정' : '새 반복 이벤트'}
				</h3>
				<button onclick={closeRecurringModal} class="p-1 hover:bg-gray-100 rounded">
					<svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
						<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
					</svg>
				</button>
			</div>

			<form
				method="POST"
				action={editingRecurringEvent ? '?/updateRecurringEvent' : '?/createRecurringEvent'}
				use:enhance={handleRecurringSubmit}
				class="space-y-4"
			>
				{#if editingRecurringEvent}
					<input type="hidden" name="id" value={editingRecurringEvent.id} />
				{/if}

				<div>
					<label class="block text-sm font-medium notion-text-primary mb-1">제목 *</label>
					<input
						type="text"
						name="title"
						bind:value={recurringForm.title}
						class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
						placeholder="반복 이벤트 제목"
						required
					/>
				</div>

				<div>
					<label class="block text-sm font-medium notion-text-primary mb-1">내용</label>
					<textarea
						name="description"
						bind:value={recurringForm.description}
						class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
						rows="2"
						placeholder="이벤트 설명"
					></textarea>
				</div>

				<div>
					<label class="flex items-center gap-2">
						<input
							type="checkbox"
							bind:checked={recurringForm.is_all_day}
							class="rounded"
						/>
						<span class="text-sm notion-text-primary">종일</span>
					</label>
					<input type="hidden" name="is_all_day" value={recurringForm.is_all_day ? 'true' : 'false'} />
				</div>

				{#if !recurringForm.is_all_day}
					<div class="grid grid-cols-2 gap-4">
						<div>
							<label class="block text-sm font-medium notion-text-primary mb-1">시작 시간</label>
							<input
								type="time"
								name="start_time"
								bind:value={recurringForm.start_time}
								class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
							/>
						</div>
						<div>
							<label class="block text-sm font-medium notion-text-primary mb-1">종료 시간</label>
							<input
								type="time"
								name="end_time"
								bind:value={recurringForm.end_time}
								class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
							/>
						</div>
					</div>
				{/if}

				<div>
					<label class="block text-sm font-medium notion-text-primary mb-1">카테고리</label>
					<select
						name="category_id"
						bind:value={recurringForm.category_id}
						class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
					>
						<option value="">선택 안함</option>
						{#each categories as category}
							<option value={category.id}>{category.name}</option>
						{/each}
					</select>
				</div>

				<!-- 반복 설정 섹션 -->
				<div class="p-4 bg-blue-50 rounded-lg space-y-4">
					<h4 class="font-medium text-blue-900">반복 설정</h4>

					<div>
						<label class="block text-sm font-medium text-blue-800 mb-1">반복 유형 *</label>
						<select
							name="recurrence_type"
							bind:value={recurringForm.recurrence_type}
							class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
						>
							<option value="weekly">주별</option>
							<option value="monthly">월별</option>
							<option value="yearly">년별</option>
						</select>
					</div>

					<input type="hidden" name="recurrence_interval" value={recurringForm.recurrence_interval} />

					{#if recurringForm.recurrence_type === 'weekly'}
						<div>
							<label class="block text-sm font-medium text-blue-800 mb-2">반복 요일 *</label>
							<div class="flex gap-1 flex-wrap">
								{#each dayNames as day, i}
									<button
										type="button"
										onclick={() => toggleWeekday(i)}
										class="w-9 h-9 rounded-full text-sm font-medium transition-colors
											{isWeekdaySelected(i) ? 'bg-blue-500 text-white' : 'bg-white border hover:bg-gray-50'}"
									>
										{day}
									</button>
								{/each}
							</div>
							<input type="hidden" name="weekly_days" value={recurringForm.weekly_days} />
						</div>
					{/if}

					{#if recurringForm.recurrence_type === 'monthly'}
						<div>
							<label class="block text-sm font-medium text-blue-800 mb-1">매월</label>
							<div class="flex items-center gap-2">
								<input
									type="number"
									name="monthly_day"
									bind:value={recurringForm.monthly_day}
									min="1"
									max="31"
									class="w-20 px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
								/>
								<span class="text-sm text-blue-800">일</span>
							</div>
						</div>
					{/if}

					<div class="grid grid-cols-2 gap-4">
						<div>
							<label class="block text-sm font-medium text-blue-800 mb-1">시작일 *</label>
							<input
								type="date"
								name="start_date"
								bind:value={recurringForm.start_date}
								class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
								required
							/>
						</div>
						<div>
							<label class="block text-sm font-medium text-blue-800 mb-1">종료일</label>
							<input
								type="date"
								name="end_date"
								bind:value={recurringForm.end_date}
								class="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
							/>
							<p class="text-xs text-blue-600 mt-1">비워두면 무한 반복</p>
						</div>
					</div>
				</div>

				{#if form?.error}
					<div class="p-3 bg-red-50 text-red-600 rounded-lg text-sm">
						{form.error}
					</div>
				{/if}

				<div class="flex gap-2 pt-4">
					{#if editingRecurringEvent}
						<form method="POST" action="?/deleteRecurringEvent" use:enhance class="flex-1">
							<input type="hidden" name="id" value={editingRecurringEvent.id} />
							<button
								type="submit"
								class="w-full py-2 border border-red-200 text-red-600 rounded-lg hover:bg-red-50 transition-colors"
								onclick={(e) => {
									if (!confirm('이 반복 이벤트를 삭제하시겠습니까?\n모든 반복 일정이 삭제됩니다.')) {
										e.preventDefault();
									}
								}}
							>
								삭제
							</button>
						</form>
					{/if}
					<button
						type="button"
						onclick={closeRecurringModal}
						class="flex-1 py-2 border rounded-lg hover:bg-gray-50 transition-colors"
					>
						취소
					</button>
					<button
						type="submit"
						class="flex-1 py-2 notion-button"
					>
						{editingRecurringEvent ? '수정' : '생성'}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
