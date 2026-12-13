import { Router } from 'express';
import { ADMIN_ROLE } from '../../constants/roles';
import { requireAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import * as controller from './amenities.controller';
import {
	amenityIdParamsSchema,
	createAmenitySchema,
	createAmenityTypeSchema,
	listAmenitiesSchema,
	setAmenityHiddenSchema,
	setAmenityTypeHiddenSchema,
	updateAmenityTypeSchema,
} from './amenities.validation';

const router = Router();

router.get('/amenity-types', controller.listAmenityTypes);
router.get('/amenities', validate({ query: listAmenitiesSchema }), controller.listAmenities);

router.post(
	'/admin/amenity-types',
	requireAuth,
	requireRole(ADMIN_ROLE),
	validate({ body: createAmenityTypeSchema }),
	controller.createAmenityType,
);
router.patch(
	'/admin/amenity-types/:id',
	requireAuth,
	requireRole(ADMIN_ROLE),
	validate({ params: amenityIdParamsSchema, body: updateAmenityTypeSchema }),
	controller.updateAmenityType,
);
router.patch(
	'/admin/amenity-types/:id/hidden',
	requireAuth,
	requireRole(ADMIN_ROLE),
	validate({ params: amenityIdParamsSchema, body: setAmenityTypeHiddenSchema }),
	controller.setAmenityTypeHidden,
);
router.post(
	'/admin/amenities',
	requireAuth,
	requireRole(ADMIN_ROLE),
	validate({ body: createAmenitySchema }),
	controller.createAmenity,
);
router.patch(
	'/admin/amenities/:id/hidden',
	requireAuth,
	requireRole(ADMIN_ROLE),
	validate({ params: amenityIdParamsSchema, body: setAmenityHiddenSchema }),
	controller.setAmenityHidden,
);

export default router;
