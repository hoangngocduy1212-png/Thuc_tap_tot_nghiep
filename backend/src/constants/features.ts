export const FEATURE_CATALOG = [
	{ code: 'loft', label: 'Có gác', synonyms: ['có gác', 'co gac', 'gác lửng', 'gac lung', 'gác', 'gac', 'loft'] },
	{ code: 'aircon', label: 'Máy lạnh', synonyms: ['máy lạnh', 'may lanh', 'điều hòa', 'dieu hoa', 'máy điều hòa', 'may dieu hoa', 'aircon'] },
	{ code: 'parking', label: 'Chỗ để xe', synonyms: ['chỗ để xe', 'cho de xe', 'gửi xe', 'gui xe', 'bãi xe', 'bai xe', 'parking'] },
	{ code: 'private_wc', label: 'WC riêng', synonyms: ['wc riêng', 'wc rieng', 'nhà vệ sinh riêng', 'nha ve sinh rieng', 'vệ sinh khép kín', 've sinh khep kin', 'toilet riêng'] },
	{ code: 'window', label: 'Cửa sổ / ban công', synonyms: ['cửa sổ', 'cua so', 'ban công', 'ban cong', 'có cửa sổ', 'co cua so'] },
	{ code: 'kitchen', label: 'Bếp', synonyms: ['bếp', 'bep', 'khu bếp', 'khu bep', 'nấu ăn', 'nau an', 'kitchen'] },
	{ code: 'furnished', label: 'Nội thất', synonyms: ['nội thất', 'noi that', 'đầy đủ nội thất', 'day du noi that', 'đủ đồ', 'du do', 'furnished'] },
	{ code: 'washing_machine', label: 'Máy giặt', synonyms: ['máy giặt', 'may giat', 'có máy giặt', 'co may giat', 'washing machine'] },
	{ code: 'free_hours', label: 'Giờ giấc tự do', synonyms: ['giờ giấc tự do', 'gio giac tu do', 'tự do giờ giấc', 'tu do gio giac', 'không giới hạn giờ', 'khong gioi han gio'] },
	{ code: 'pet_ok', label: 'Cho nuôi thú cưng', synonyms: ['nuôi thú cưng', 'nuoi thu cung', 'cho nuôi thú cưng', 'cho nuoi thu cung', 'được nuôi chó mèo', 'duoc nuoi cho meo', 'pet friendly'] },
] as const;

export const FEATURE_CODES = FEATURE_CATALOG.map((feature) => feature.code) as [
	(typeof FEATURE_CATALOG)[number]['code'],
	...(typeof FEATURE_CATALOG)[number]['code'][],
];

export type FeatureCode = (typeof FEATURE_CATALOG)[number]['code'];