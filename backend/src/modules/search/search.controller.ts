import { asyncHandler } from '../../utils/asyncHandler';
import { sendSuccess } from '../../utils/apiResponse';
import { runAiSearch } from './search.service';
import type { AiSearchInput } from './search.validation';

export const searchAi = asyncHandler(async (req, res) => {
	const result = await runAiSearch(req.body as AiSearchInput, req.user?.id);
	sendSuccess(res, result);
});
