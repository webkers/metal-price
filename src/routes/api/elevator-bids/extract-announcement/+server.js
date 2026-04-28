import { json } from '@sveltejs/kit';
import { analyzeAnnouncementFile } from '$lib/server/elevatorAnnouncementAnalysis.js';

/** @type {import('./$types').RequestHandler} */
export async function POST({ request, locals }) {
	const { user, profile } = locals;

	if (!user || profile?.role !== 'admin') {
		return json({ success: false, error: '관리자 권한이 필요합니다.' }, { status: 403 });
	}

	try {
		const formData = await request.formData();
		const file = formData.get('announcement_file');

		if (!(file instanceof File) || file.size === 0) {
			return json({ success: false, error: '분석할 공고문 파일을 선택해주세요.' }, { status: 400 });
		}

		const result = await analyzeAnnouncementFile(file);

		return json({
			success: true,
			data: {
				...result,
				extracted_at: new Date().toISOString()
			}
		});
	} catch (error) {
		console.error('[ELEVATOR ANNOUNCEMENT AI] 분석 실패:', error);
		return json({
			success: false,
			error: error.message || '공고문 분석 중 오류가 발생했습니다.'
		}, { status: 500 });
	}
}
