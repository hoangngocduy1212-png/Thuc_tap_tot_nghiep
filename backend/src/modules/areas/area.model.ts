import { Schema, model, InferSchemaType } from 'mongoose';
import { AREA_LEVEL, AREA_TYPE, LEGACY_PROVINCE } from '../../constants/statuses';
import { normalizeVietnameseText } from '../../utils/text';

const areaSchema = new Schema(
  {
    code: { type: String, trim: true, unique: true, sparse: true },
    name: { type: String, required: true, trim: true }, // tên hiện hành, vd "Phường Bình Trưng"
    aliases: { type: [String], default: [] }, // tên cũ, vd "Thủ Đức", "Bình Trưng Tây"
    level: { type: String, enum: AREA_LEVEL, required: true },
    type: { type: String, enum: AREA_TYPE, required: true },
    legacyProvince: { type: String, enum: LEGACY_PROVINCE },
    searchText: { type: String, default: '' },
    parentId: { type: Schema.Types.ObjectId, ref: 'Area', default: null }, // rỗng nếu là cấp cao nhất
    hidden: { type: Boolean, default: false }, // ẩn thay vì xóa khi đang có tin dùng
  },
  { collection: 'areas' },
);

areaSchema.pre('validate', function () {
  if (!this.type) this.type = this.level === AREA_LEVEL[0] ? AREA_TYPE[0] : AREA_TYPE[1];
});

areaSchema.pre('save', function () {
  this.searchText = normalizeVietnameseText([this.name, ...this.aliases].join(' '));
});

areaSchema.index({ parentId: 1, level: 1 });
areaSchema.index({ name: 1 });
areaSchema.index({ aliases: 1 });
areaSchema.index({ searchText: 1 });

export type IArea = InferSchemaType<typeof areaSchema>;
export const Area = model('Area', areaSchema);
