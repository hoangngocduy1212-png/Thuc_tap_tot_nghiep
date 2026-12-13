import { Schema, model, InferSchemaType } from 'mongoose';

const savedListingSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    listingId: { type: Schema.Types.ObjectId, ref: 'Listing', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'savedListings' },
);

// Không lưu trùng
savedListingSchema.index({ userId: 1, listingId: 1 }, { unique: true });

export type ISavedListing = InferSchemaType<typeof savedListingSchema>;
export const SavedListing = model('SavedListing', savedListingSchema);
