import { connectDB, disconnectDB } from '../src/config/db';
import { AMENITY_TYPE_DEFINITIONS } from '../src/constants/amenities';
import { AmenityType } from '../src/modules/amenities/amenityType.model';

export async function seedAmenityTypes() {
	for (const amenity of AMENITY_TYPE_DEFINITIONS) {
		await AmenityType.updateOne(
			{ code: amenity.code },
			{ $setOnInsert: { code: amenity.code, name: amenity.name, hidden: false } },
			{ upsert: true },
		);
	}
	console.log(`[seed:amenity-types] ${AMENITY_TYPE_DEFINITIONS.length} types upserted`);
}

async function main() {
	if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== 'true') {
		throw new Error('Amenity type seeding is disabled in production without SEED_ALLOW_PRODUCTION=true');
	}

	try {
		await connectDB();
		await seedAmenityTypes();
	} finally {
		await disconnectDB();
	}
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/seedAmenityTypes.ts')) {
	main().catch(() => {
		console.error('[seed:amenity-types] Failed; no sensitive configuration was logged.');
		process.exitCode = 1;
	});
}
