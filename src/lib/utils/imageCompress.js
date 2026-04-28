/**
 * 브라우저에서 이미지 File을 리사이즈/재인코딩해서 용량을 줄인다.
 * Supabase Storage 업로드용 파생본을 만들 때 사용한다.
 *
 * @param {File} file 원본 이미지 파일
 * @param {{ maxEdge?: number, quality?: number, fileName?: string }} [options]
 * @returns {Promise<File>} 압축된 JPEG File
 */
export async function compressImage(file, options = {}) {
	const { maxEdge = 1600, quality = 0.85, fileName } = options;

	if (!(file instanceof File)) {
		throw new Error('compressImage: File 인스턴스가 필요합니다.');
	}

	const bitmap = await createImageBitmap(file);
	try {
		const longest = Math.max(bitmap.width, bitmap.height);
		const scale = longest > maxEdge ? maxEdge / longest : 1;
		const width = Math.max(1, Math.round(bitmap.width * scale));
		const height = Math.max(1, Math.round(bitmap.height * scale));

		const canvas = document.createElement('canvas');
		canvas.width = width;
		canvas.height = height;

		const ctx = canvas.getContext('2d');
		if (!ctx) {
			throw new Error('canvas 2d context를 생성할 수 없습니다.');
		}
		ctx.drawImage(bitmap, 0, 0, width, height);

		const blob = await new Promise((resolve, reject) => {
			canvas.toBlob(
				(result) => {
					if (result) resolve(result);
					else reject(new Error('이미지 인코딩에 실패했습니다.'));
				},
				'image/jpeg',
				quality
			);
		});

		const name = fileName || `product-${Date.now()}.jpg`;
		return new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() });
	} finally {
		bitmap.close?.();
	}
}
