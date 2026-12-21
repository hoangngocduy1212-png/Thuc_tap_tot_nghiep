import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import { LANDLORD_ROLE } from '../../constants/roles';
import * as controller from './tenancies.controller';
import { createTenancySchema, landlordTenanciesQuerySchema, tenancyIdParamsSchema } from './tenancies.validation';

const router = Router();

router.post('/tenancies', requireAuth, requireRole(LANDLORD_ROLE), validate({ body: createTenancySchema }), controller.create);
router.get('/landlord/tenancies', requireAuth, requireRole(LANDLORD_ROLE), validate({ query: landlordTenanciesQuerySchema }), controller.listLandlord);
router.post('/tenancies/:id/revoke', requireAuth, requireRole(LANDLORD_ROLE), validate({ params: tenancyIdParamsSchema }), controller.revoke);
router.get('/tenancies/me', requireAuth, requireRole('renter'), controller.listMe);
router.post('/tenancies/:id/accept', requireAuth, requireRole('renter'), validate({ params: tenancyIdParamsSchema }), controller.accept);
router.post('/tenancies/:id/decline', requireAuth, requireRole('renter'), validate({ params: tenancyIdParamsSchema }), controller.decline);

export default router;