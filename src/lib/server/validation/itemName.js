import { z } from 'zod';
import {
	ITEM_NAME_MAX_LENGTH,
	ITEM_NAME_MESSAGES,
	ITEM_NAME_PATTERN
} from '$lib/validation/itemName.js';

export const itemNameSchema = z.string()
	.trim()
	.min(1, ITEM_NAME_MESSAGES.required)
	.max(ITEM_NAME_MAX_LENGTH, ITEM_NAME_MESSAGES.maxLength)
	.regex(ITEM_NAME_PATTERN, ITEM_NAME_MESSAGES.invalid);
