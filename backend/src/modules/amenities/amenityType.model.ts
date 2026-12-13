import { Schema, model, InferSchemaType } from 'mongoose';

const amenityTypeSchema = new Schema(
  {
    // market, supermarket, school, hospital, busStop, busStation...
    // code cũng là khóa trong listings.nearby
    code: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    hidden: { type: Boolean, default: false },
  },
  { collection: 'amenityTypes' },
);

export type IAmenityType = InferSchemaType<typeof amenityTypeSchema>;
export const AmenityType = model('AmenityType', amenityTypeSchema);
