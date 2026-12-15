import { Router } from 'express';
import { ADMIN_ROLE, LANDLORD_ROLE } from '../../constants/roles';
import { requireAuth, optionalAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import { directionsLimiter } from '../../middlewares/rateLimiter';
import * as controller from './listings.controller';
import {
	adminListingQuerySchema,
	createListingSchema,
	directionsQuerySchema,
	listingDirectionsQuerySchema,
	landlordListingQuerySchema,
	listingIdParamsSchema,
	lockListingSchema,
	mapListingQuerySchema,
	publicListingQuerySchema,
	rejectListingSchema,
	roomStatusSchema,
	updateListingSchema,
} from './listings.validation';

const router = Router();

router.get('/listings/map', validate({ query: mapListingQuerySchema }), controller.listMap);
router.get('/listings', validate({ query: publicListingQuerySchema }), controller.listPublic);
router.get('/listings/:id', optionalAuth, validate({ params: listingIdParamsSchema }), controller.getPublic);
router.get('/listings/:id/similar', validate({ params: listingIdParamsSchema }), controller.listSimilar);

router.get('/landlord/listings', requireAuth, requireRole(LANDLORD_ROLE), validate({ query: landlordListingQuerySchema }), controller.listLandlord);
router.post('/landlord/listings', requireAuth, requireRole(LANDLORD_ROLE), validate({ body: createListingSchema }), controller.createLandlord);
router.get('/landlord/listings/:id', requireAuth, requireRole(LANDLORD_ROLE), validate({ params: listingIdParamsSchema }), controller.getLandlord);
router.patch('/landlord/listings/:id', requireAuth, requireRole(LANDLORD_ROLE), validate({ params: listingIdParamsSchema, body: updateListingSchema }), controller.updateLandlord);
router.post('/landlord/listings/:id/submit', requireAuth, requireRole(LANDLORD_ROLE), validate({ params: listingIdParamsSchema }), controller.submitLandlord);
router.patch('/landlord/listings/:id/room-status', requireAuth, requireRole(LANDLORD_ROLE), validate({ params: listingIdParamsSchema, body: roomStatusSchema }), controller.updateRoomStatus);
router.post('/landlord/listings/:id/hide', requireAuth, requireRole(LANDLORD_ROLE), validate({ params: listingIdParamsSchema }), controller.hideLandlord);
router.post('/landlord/listings/:id/show', requireAuth, requireRole(LANDLORD_ROLE), validate({ params: listingIdParamsSchema }), controller.showLandlord);
router.delete('/landlord/listings/:id', requireAuth, requireRole(LANDLORD_ROLE), validate({ params: listingIdParamsSchema }), controller.deleteLandlord);

router.get('/admin/listings', requireAuth, requireRole(ADMIN_ROLE), validate({ query: adminListingQuerySchema }), controller.listAdmin);
router.get('/admin/listings/:id', requireAuth, requireRole(ADMIN_ROLE), validate({ params: listingIdParamsSchema }), controller.getAdmin);
router.post('/admin/listings/:id/approve', requireAuth, requireRole(ADMIN_ROLE), validate({ params: listingIdParamsSchema }), controller.approveAdmin);
router.post('/admin/listings/:id/reject', requireAuth, requireRole(ADMIN_ROLE), validate({ params: listingIdParamsSchema, body: rejectListingSchema }), controller.rejectAdmin);
router.post('/admin/listings/:id/lock', requireAuth, requireRole(ADMIN_ROLE), validate({ params: listingIdParamsSchema, body: lockListingSchema }), controller.lockAdmin);
router.post('/admin/listings/:id/unlock', requireAuth, requireRole(ADMIN_ROLE), validate({ params: listingIdParamsSchema }), controller.unlockAdmin);

router.get('/directions', directionsLimiter, validate({ query: directionsQuerySchema }), controller.getDirections);
router.get('/listings/:id/directions', directionsLimiter, validate({ params: listingIdParamsSchema, query: listingDirectionsQuerySchema }), controller.getListingDirections);

export default router;
