import { Schema, model } from 'mongoose';

const adminGuardSchema = new Schema(
  {
    _id: { type: String, required: true },
    version: { type: Number, required: true, default: 0 },
  },
  { collection: 'userAdminGuards', versionKey: false },
);

export const AdminGuard = model('AdminGuard', adminGuardSchema);