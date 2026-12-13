import { Area } from '../src/modules/areas/area.model';
import { AREA_LEVEL, AREA_TYPE, type AreaType } from '../src/constants/statuses';
import { connectDB, disconnectDB } from '../src/config/db';
import { normalizeVietnameseText } from '../src/utils/text';
import wards from './data/hcm-wards.json';

const PROVINCE_NAME = 'Thành phố Hồ Chí Minh';
const SEED_AREA_TYPE: AreaType = AREA_TYPE[0];

export async function seedAreas() {
	const searchText = normalizeVietnameseText(PROVINCE_NAME);
	await Area.updateOne(
		{ name: PROVINCE_NAME, level: AREA_LEVEL[0], parentId: null },
		{
			$set: { type: SEED_AREA_TYPE, aliases: [], searchText },
			$setOnInsert: { name: PROVINCE_NAME, level: AREA_LEVEL[0], parentId: null, hidden: false },
		},
		{ upsert: true },
	);

	const province = await Area.findOne({ name: PROVINCE_NAME, level: AREA_LEVEL[0], parentId: null }).select('_id');
	if (!province) throw new Error('Province seed upsert did not produce a province record');

	for (const ward of wards) {
		const fields: Record<string, unknown> = {
			name: ward.name,
			aliases: ward.aliases,
			level: AREA_LEVEL[1],
			type: ward.type,
			parentId: province._id,
			searchText: normalizeVietnameseText([ward.name, ...ward.aliases].join(' ')),
		};
		if (ward.legacyProvince) fields.legacyProvince = ward.legacyProvince;

		const existing = await Area.findOne({ code: ward.code }).select('_id').lean();
		if (!existing) {
			const legacy = await Area.findOne({
				name: ward.name,
				level: AREA_LEVEL[1],
				$or: [{ code: { $exists: false } }, { code: null }],
			}).select('_id').lean();
			if (legacy) {
				await Area.updateOne({ _id: legacy._id }, { $set: { ...fields, code: ward.code } });
				continue;
			}
		}

		await Area.updateOne(
			{ code: ward.code },
			{ $set: fields, $setOnInsert: { code: ward.code, hidden: false } },
			{ upsert: true },
		);
	}

	const counts = Object.fromEntries(
		AREA_TYPE.map((type) => [type, type === AREA_TYPE[0] ? 1 : wards.filter((ward) => ward.type === type).length]),
	);
	console.log(`[seed:areas] ${JSON.stringify(counts)}`);
	return counts;
}

async function main() {
	if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== 'true') {
		throw new Error('Area seeding is disabled in production without SEED_ALLOW_PRODUCTION=true');
	}

	try {
		await connectDB();
		await seedAreas();
	} finally {
		await disconnectDB();
	}
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/seedAreas.ts')) {
	main().catch(() => {
		console.error('[seed:areas] Failed; no sensitive configuration was logged.');
		process.exitCode = 1;
	});
}
