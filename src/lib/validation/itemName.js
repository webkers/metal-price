export const ITEM_NAME_MAX_LENGTH = 100;
export const ITEM_NAME_PATTERN = /^[가-힣a-zA-Z0-9\s()\-.,:\[\]_\/]+$/;
export const ITEM_NAME_INVALID_PATTERN = /[^가-힣a-zA-Z0-9\s()\-.,:\[\]_\/]+/g;

export const ITEM_NAME_MESSAGES = {
	required: '상품명을 입력해주세요',
	maxLength: `상품명은 ${ITEM_NAME_MAX_LENGTH}자 이하여야 합니다`,
	invalid: '상품명에 사용할 수 없는 문자가 포함되어 있습니다'
};

export function validateItemName(value) {
	const itemName = value?.toString().trim() ?? '';

	if (!itemName) {
		return {
			success: false,
			error: ITEM_NAME_MESSAGES.required
		};
	}

	if (itemName.length > ITEM_NAME_MAX_LENGTH) {
		return {
			success: false,
			error: ITEM_NAME_MESSAGES.maxLength
		};
	}

	if (!ITEM_NAME_PATTERN.test(itemName)) {
		return {
			success: false,
			error: ITEM_NAME_MESSAGES.invalid
		};
	}

	return {
		success: true,
		value: itemName
	};
}

export function sanitizeItemName(value) {
	return (value?.toString() ?? '')
		.replace(ITEM_NAME_INVALID_PATTERN, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

export function getZodIssues(error) {
	return error?.issues || error?.errors || [];
}

export function getFirstZodIssueMessage(error, fallback = '입력 데이터가 유효하지 않습니다') {
	return getZodIssues(error)[0]?.message || fallback;
}

export function getZodFieldErrors(error) {
	return Object.fromEntries(
		getZodIssues(error).map((issue) => [
			issue.path && issue.path.length > 0 ? issue.path[0] : 'general',
			issue.message
		])
	);
}
