import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { requireRole } from '../../middlewares/requireRole';
import { validate } from '../../middlewares/validate';
import { listingIdParamsSchema } from '../listings/listings.validation';
import * as controller from './appointments.controller';
import { appointmentIdParamsSchema, appointmentListQuerySchema, appointmentSlotsQuerySchema, counterAppointmentSchema, createAppointmentSchema } from './appointments.validation';

const router = Router();

router.get('/listings/:id/slots', validate({ params: listingIdParamsSchema, query: appointmentSlotsQuerySchema }), controller.getSlots);
router.post('/appointments', requireAuth, requireRole('renter'), validate({ body: createAppointmentSchema }), controller.create);
router.get('/appointments/me', requireAuth, requireRole('renter'), validate({ query: appointmentListQuerySchema }), controller.listMine);
router.get('/landlord/appointments', requireAuth, requireRole('landlord'), validate({ query: appointmentListQuerySchema }), controller.listLandlord);
router.get('/appointments/:id', requireAuth, validate({ params: appointmentIdParamsSchema }), controller.getOne);
router.post('/appointments/:id/confirm', requireAuth, requireRole('landlord'), validate({ params: appointmentIdParamsSchema }), controller.confirm);
router.post('/appointments/:id/reject', requireAuth, requireRole('landlord'), validate({ params: appointmentIdParamsSchema }), controller.reject);
router.post('/appointments/:id/counter', requireAuth, requireRole('landlord'), validate({ params: appointmentIdParamsSchema, body: counterAppointmentSchema }), controller.counter);
router.post('/appointments/:id/accept-counter', requireAuth, requireRole('renter'), validate({ params: appointmentIdParamsSchema }), controller.acceptCounter);
router.post('/appointments/:id/cancel', requireAuth, validate({ params: appointmentIdParamsSchema }), controller.cancel);
router.post('/appointments/:id/complete', requireAuth, requireRole('landlord'), validate({ params: appointmentIdParamsSchema }), controller.complete);
router.post('/appointments/:id/noshow', requireAuth, requireRole('landlord'), validate({ params: appointmentIdParamsSchema }), controller.noShow);
router.post('/appointments/:id/arrived', requireAuth, requireRole('renter'), validate({ params: appointmentIdParamsSchema }), controller.arrived);

export default router;
