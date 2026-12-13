import { Schema, model, InferSchemaType } from 'mongoose';
import { AMENITY_SOURCE } from '../../constants/statuses';
import { geoPointSchema } from '../../utils/commonSchemas';

const amenitySchema = new Schema(
  {
    typeId: { type: Schema.Types.ObjectId, ref: 'AmenityType', required: true },
    name: { type: String, trim: true },
    location: { type: geoPointSchema, required: true },
    source: { type: String, enum: AMENITY_SOURCE, required: true },
    // Bổ sung (ngoài tài liệu): id đối tượng OSM để import lại không bị trùng
    osmId: { type: String },
    hidden: { type: Boolean, default: false }, // ẩn điểm sai hoặc đã đóng cửa
  },
  { collection: 'amenities' },
);

amenitySchema.index({ location: '2dsphere' });
amenitySchema.index({ typeId: 1 });
amenitySchema.index({ osmId: 1 }, { unique: true, sparse: true });

export type IAmenity = InferSchemaType<typeof amenitySchema>;
export const Amenity = model('Amenity', amenitySchema);
