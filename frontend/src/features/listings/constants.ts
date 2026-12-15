export const LISTING_STATUS_LABELS = {
  draft: 'Bản nháp',
  pending: 'Chờ duyệt',
  approved: 'Đang hiển thị',
  rejected: 'Bị từ chối',
  hidden: 'Đang ẩn',
  locked: 'Đã khóa',
} as const;

export const APPOINTMENT_SLOT_START_HOUR = 7;
export const APPOINTMENT_SLOT_END_HOUR = 21;
export const APPOINTMENT_SLOT_MINUTES = 30;
export const APPOINTMENT_PENDING_LIMIT = 3;
export const APPOINTMENT_RESPONSE_HOURS = 24;

export const AMENITY_LABELS: Record<string, string> = {
  market: 'Chợ', supermarket: 'Siêu thị', school: 'Trường học', hospital: 'Bệnh viện',
  busStop: 'Trạm xe buýt', busStation: 'Bến xe buýt',
};

export const AMENITY_CODES = ['market', 'supermarket', 'school', 'hospital', 'busStop', 'busStation'] as const;

export const FEATURE_LABELS: Record<string, string> = {
  loft: 'Có gác', aircon: 'Máy lạnh', parking: 'Chỗ để xe', private_wc: 'WC riêng',
  window: 'Cửa sổ / ban công', kitchen: 'Bếp', furnished: 'Nội thất', washing_machine: 'Máy giặt',
  free_hours: 'Giờ giấc tự do', pet_ok: 'Cho nuôi thú cưng',
};
