import { Router } from 'express';
import { FEATURE_CATALOG } from '../../constants/features';
import { sendSuccess } from '../../utils/apiResponse';

const router = Router();

router.get('/features', (_req, res) => sendSuccess(res, FEATURE_CATALOG));

export default router;