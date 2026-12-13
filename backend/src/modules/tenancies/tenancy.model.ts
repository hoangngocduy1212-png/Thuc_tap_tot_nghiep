import { Schema, model, InferSchemaType } from 'mongoose';
import { TENANCY_STATUS } from '../../constants/statuses';

const tenancySchema = new Schema(
  {
    listingId: { type: Schema.Types.ObjectId, ref: 'Listing', required: true },
    renterId: { type: Schema.Types.ObjectId, ref: 'User', required: true }, // người thuê được xác nhận
    landlordId: { type: Schema.Types.ObjectId, ref: 'User', required: true }, // người xác nhận
    status: { type: String, enum: TENANCY_STATUS, default: 'pending' },
    invitedAt: { type: Date, default: Date.now },
    respondedAt: { type: Date },
    revokedAt: { type: Date },
  },
  { collection: 'tenancies' },
);

// Không xác nhận trùng một người thuê (cần MongoDB 6.0+ cho $in trong partialFilterExpression)
tenancySchema.index(
  { listingId: 1, renterId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['pending', 'active'] } } },
);
tenancySchema.index({ renterId: 1, status: 1 });
tenancySchema.index({ landlordId: 1, status: 1 });
// Job hết hạn lời mời 7 ngày
tenancySchema.index({ status: 1, invitedAt: 1 });

export type ITenancy = InferSchemaType<typeof tenancySchema>;
export const Tenancy = model('Tenancy', tenancySchema);
