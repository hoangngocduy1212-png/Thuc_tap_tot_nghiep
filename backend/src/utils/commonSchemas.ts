import { Schema } from 'mongoose';

/** GeoJSON Point: coordinates = [kinh độ (lng), vĩ độ (lat)]. */
export const geoPointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true, default: 'Point' },
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (v: number[]) =>
          Array.isArray(v) && v.length === 2 &&
          v[0] >= -180 && v[0] <= 180 && v[1] >= -90 && v[1] <= 90,
        message: 'coordinates phải là [lng, lat] hợp lệ',
      },
    },
  },
  { _id: false },
);

/** Ảnh lưu trên Cloudinary. */
export const imageSchema = new Schema(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
  },
  { _id: false },
);
