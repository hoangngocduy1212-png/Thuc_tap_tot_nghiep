export const AMENITY_MAX_DISTANCE_M = 2000;
export const AMENITY_MAX_RESULTS = 500;

export const AMENITY_TYPE_DEFINITIONS = [
	{ code: 'market', name: 'Chợ', tagKey: 'amenity', tagValue: 'marketplace' },
	{ code: 'supermarket', name: 'Siêu thị', tagKey: 'shop', tagValue: 'supermarket' },
	{ code: 'school', name: 'Trường học', tagKey: 'amenity', tagValue: 'school' },
	{ code: 'hospital', name: 'Bệnh viện', tagKey: 'amenity', tagValue: 'hospital' },
	{ code: 'busStop', name: 'Trạm xe buýt', tagKey: 'highway', tagValue: 'bus_stop' },
	{ code: 'busStation', name: 'Bến xe', tagKey: 'amenity', tagValue: 'bus_station' },
] as const;