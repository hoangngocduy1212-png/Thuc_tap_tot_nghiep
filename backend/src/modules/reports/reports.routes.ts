import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import { create } from './reports.controller';
import { createReportSchema } from './reports.validation';

const router = Router();
router.post('/reports', requireAuth, requireRole('renter','landlord'), validate({ body: createReportSchema }), create);
export default router;
