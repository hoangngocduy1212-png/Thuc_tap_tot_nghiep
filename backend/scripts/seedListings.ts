import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { AREA_LEVEL, AMENITY_SOURCE, LISTING_STATUS, ROOM_STATUS } from '../src/constants/statuses';
import { LANDLORD_ROLE, ACTIVE_USER_STATUS } from '../src/constants/roles';
import { connectDB, disconnectDB } from '../src/config/db';
import { Amenity } from '../src/modules/amenities/amenity.model';
import { computeNearby } from '../src/modules/amenities/amenities.service';
import { Area } from '../src/modules/areas/area.model';
import { Listing } from '../src/modules/listings/listing.model';
import { User } from '../src/modules/users/user.model';
import { isInsideHcm } from '../src/utils/geo';

const DEMO_EMAIL = 'vinrent-demo-landlord@vinrent.local';
const DEMO_COUNT = 200;

async function ensureDemoLandlord() {
	const existing = await User.findOne({ email: DEMO_EMAIL });
	if (existing) {
		if (existing.role !== LANDLORD_ROLE) throw new Error('The reserved demo account email is not a landlord account');
		return existing;
	}
	return User.create({
		email: DEMO_EMAIL,
		passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 10),
		name: 'Vinrent Demo Landlord',
		role: LANDLORD_ROLE,
		status: ACTIVE_USER_STATUS,
		emailVerified: true,
	});
}

function demoLocation(base: { type: 'Point'; coordinates: number[] }, index: number) {
	const longitudeOffset = ((index % 5) - 2) * 0.00015;
	const latitudeOffset = ((index % 7) - 3) * 0.00015;
	const longitude = base.coordinates[0] + longitudeOffset;
	const latitude = base.coordinates[1] + latitudeOffset;
	const coordinates: [number, number] = isInsideHcm(longitude, latitude)
		? [longitude, latitude]
		: [base.coordinates[0], base.coordinates[1]];
	return { type: 'Point' as const, coordinates };
}

export async function seedListings(purge = false) {
	const owner = purge ? await User.findOne({ email: DEMO_EMAIL }) : await ensureDemoLandlord();
	if (!owner) return { upserted: 0, purged: 0 };
	const ownerId = String(owner._id);
	const demoFilter = { ownerId: owner._id, title: /^\[DEMO\]/ };
	if (purge) {
		const result = await Listing.deleteMany(demoFilter);
		return { upserted: 0, purged: result.deletedCount };
	}

	const [wards, amenities] = await Promise.all([
		Area.find({ level: AREA_LEVEL[1], hidden: false }).select('_id name').lean(),
		Amenity.find({ source: AMENITY_SOURCE[0], hidden: false }).select('location').lean(),
	]);
	if (!wards.length) throw new Error('No visible ward areas found. Run seed:areas first.');
	if (!amenities.length) throw new Error('No visible OSM amenities found. Import OSM amenities first.');

	for (let index = 1; index <= DEMO_COUNT; index += 1) {
		const ward = wards[(index - 1) % wards.length];
		const amenity = amenities[(index - 1) % amenities.length];
		const location = demoLocation(amenity.location as { type: 'Point'; coordinates: number[] }, index);
		const nearby = await computeNearby(location);
		const title = `[DEMO] Phòng trọ mẫu ${String(index).padStart(3, '0')}`;
		await Listing.updateOne(
			{ ownerId: owner._id, title },
			{
				$set: {
					description: 'Tin đăng dữ liệu mẫu Vinrent, không đại diện cho phòng cho thuê có thật.',
					price: 1_500_000 + (index % 13) * 250_000,
					area: 15 + (index % 36),
					address: `Địa chỉ mẫu ${index}, ${ward.name}, TP. Hồ Chí Minh`,
					areaId: ward._id,
					location,
					images: [{
						url: `https://placehold.co/800x600?text=Vinrent+Demo+${index}`,
						publicId: `vinrent/listings/${ownerId}/demo-${String(index).padStart(3, '0')}`,
					}],
					features: index % 2 ? ['gác'] : ['máy lạnh'],
					nearby,
					status: LISTING_STATUS[2],
					roomStatus: ROOM_STATUS[0],
					possibleDuplicate: false,
					deletedAt: null,
				},
				$setOnInsert: { ownerId: owner._id },
			},
			{ upsert: true, runValidators: true },
		);
	}
	return { upserted: DEMO_COUNT, purged: 0 };
}

async function main() {
	if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== 'true') {
		throw new Error('Listing seeding is disabled in production without SEED_ALLOW_PRODUCTION=true');
	}
	try {
		await connectDB();
		const result = await seedListings(process.argv.includes('--purge'));
		console.log(`[seed:listings] ${JSON.stringify(result)}`);
	} finally {
		await disconnectDB();
	}
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/seedListings.ts')) {
	main().catch(() => {
		console.error('[seed:listings] Failed; no sensitive configuration was logged.');
		process.exitCode = 1;
	});
}
