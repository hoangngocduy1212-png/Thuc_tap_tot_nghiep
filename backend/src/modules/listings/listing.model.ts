import { Schema, model, InferSchemaType } from 'mongoose';
import { LISTING_STATUS, ROOM_STATUS, LOCK_REASON } from '../../constants/statuses';
import { geoPointSchema, imageSchema } from '../../utils/commonSchemas';

/** Bản sửa chờ duyệt: tin vẫn hiển thị nội dung cũ cho tới khi admin duyệt. */
const pendingRevisionSchema = new Schema(
  {
    price: { type: Number, min: 0 },
    address: { type: String, trim: true },
    areaId: { type: Schema.Types.ObjectId, ref: 'Area' },
    location: { type: geoPointSchema },
    images: { type: [imageSchema] },
    submittedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

// Lưu ý: tin nháp có thể chưa đủ trường. Việc bắt buộc (giá > 0, >= 1 ảnh,
// có tọa độ, khu vực thuộc danh mục) kiểm tra ở service khi chuyển sang "pending".
const listingSchema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 5000 },
    price: { type: Number, min: 0 }, // giá thuê mỗi tháng
    area: { type: Number, min: 0 }, // diện tích (m²)
    address: { type: String, trim: true },
    areaId: { type: Schema.Types.ObjectId, ref: 'Area' },
    location: { type: geoPointSchema },
    images: { type: [imageSchema], default: [] },
    features: { type: [String], default: [] }, // có gác, máy lạnh, chỗ để xe...
    // Khoảng cách (m) tới điểm gần nhất của từng loại; khóa = amenityTypes.code
    // Tính khi admin duyệt và khi đổi vị trí.
    nearby: { type: Map, of: Number, default: {} },
    roomStatus: { type: String, enum: ROOM_STATUS, default: 'available' },
    status: { type: String, enum: LISTING_STATUS, default: 'draft' },
    lockReason: { type: String, enum: LOCK_REASON }, // chỉ có khi status = locked
    pendingRevision: { type: pendingRevisionSchema },
    rejectReason: { type: String, trim: true },
    possibleDuplicate: { type: Boolean, default: false }, // cờ nghi trùng (cùng địa chỉ + giá) cho admin
    deletedAt: { type: Date, default: null }, // xóa mềm
    avgRating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, collection: 'listings' },
);

listingSchema.index({ location: '2dsphere' });
// Trường so sánh bằng đứng trước trường lọc khoảng (price)
listingSchema.index({ status: 1, roomStatus: 1, areaId: 1, price: 1 });
listingSchema.index({ status: 1, roomStatus: 1, deletedAt: 1, createdAt: -1 });
listingSchema.index({ ownerId: 1, status: 1 });

export type IListing = InferSchemaType<typeof listingSchema>;
export const Listing = model('Listing', listingSchema);
