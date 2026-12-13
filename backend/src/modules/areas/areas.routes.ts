import { Router } from 'express';
import { ADMIN_ROLE } from '../../constants/roles';
import { requireAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import * as controller from './areas.controller';
import {
	areaIdParamsSchema,
	createAreaSchema,
	listAreasSchema,
	resolveAreaSchema,
	setAreaHiddenSchema,
	updateAreaSchema,
} from './areas.validation';

const router = Router();

router.get('/areas/resolve', validate({ query: resolveAreaSchema }), controller.resolveAreas);
router.get('/areas', validate({ query: listAreasSchema }), controller.listAreas);

router.post(
	'/admin/areas',
	requireAuth,
	requireRole(ADMIN_ROLE),
	validate({ body: createAreaSchema }),
	controller.createArea,
);
router.patch(
	'/admin/areas/:id',
	requireAuth,
	requireRole(ADMIN_ROLE),
	validate({ params: areaIdParamsSchema, body: updateAreaSchema }),
	controller.updateArea,
);
router.patch(
	'/admin/areas/:id/hidden',
	requireAuth,
	requireRole(ADMIN_ROLE),
	validate({ params: areaIdParamsSchema, body: setAreaHiddenSchema }),
	controller.setAreaHidden,
);

export default router;
