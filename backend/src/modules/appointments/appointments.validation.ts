import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'ID không hợp lệ');

export const appointmentListingParamsSchema = z.object({ id: objectIdSchema });
export const appointmentIdParamsSchema = z.object({ id: objectIdSchema });

export const appointmentSlotsQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có định dạng YYYY-MM-DD'),
});

export const createAppointmentSchema = z.object({
  listingId: objectIdSchema,
  time: z.string().datetime({ offset: true, message: 'Thời gian không hợp lệ' }),
  note: z.string().trim().max(500).optional(),
});

export const counterAppointmentSchema = z.object({
  proposedTime: z.string().datetime({ offset: true, message: 'Thời gian đề xuất không hợp lệ' }),
});

export const appointmentListQuerySchema = z.object({
  status: z.enum(['pending','confirmed','counter','rejected','expired','completed','noshow','unconfirmed','cancelled']).optional(),
  bucket: z.enum(['action', 'upcoming', 'done', 'closed', 'response', 'result']).optional(),
  listingId: objectIdSchema.optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20),
});
