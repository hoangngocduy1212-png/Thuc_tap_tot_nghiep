import { FEATURE_CATALOG, FEATURE_CODES } from '../src/constants/features';
import { connectDB, disconnectDB } from '../src/config/db';
import { Listing } from '../src/modules/listings/listing.model';
import { normalizeVietnameseText } from '../src/utils/text';

const synonymToCode = new Map<string, string>();
for (const feature of FEATURE_CATALOG) {
	synonymToCode.set(normalizeVietnameseText(feature.code), feature.code);
	for (const synonym of feature.synonyms) synonymToCode.set(normalizeVietnameseText(synonym), feature.code);
}

export async function migrateFeatures() {
	const unmapped: Array<{ listingId: string; value: string }> = [];
	let updated = 0;
	const listings = Listing.find({}).select('_id features').cursor();
	for await (const listing of listings) {
		const previousFeatures = listing.features ?? [];
		const nextFeatures = [...new Set(previousFeatures.map((value) => {
			const code = synonymToCode.get(normalizeVietnameseText(value));
			if (!code) unmapped.push({ listingId: String(listing._id), value });
			return code ?? value;
		}))];
		if (nextFeatures.some((value, index) => value !== previousFeatures[index]) || nextFeatures.length !== previousFeatures.length) {
			await Listing.updateOne({ _id: listing._id }, { $set: { features: nextFeatures } });
			updated += 1;
		}
	}
	return { updated, unmapped, acceptedCodes: FEATURE_CODES };
}

async function main() {
	if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== 'true') {
		throw new Error('Feature migration is disabled in production without SEED_ALLOW_PRODUCTION=true');
	}
	try {
		await connectDB();
		const result = await migrateFeatures();
		console.log(`[migrate:features] updated=${result.updated} unmapped=${result.unmapped.length}`);
		for (const item of result.unmapped) console.log(`[migrate:features] unmapped listing=${item.listingId} value=${JSON.stringify(item.value)}`);
	} finally {
		await disconnectDB();
	}
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/migrateFeatures.ts')) {
	main().catch(() => {
		console.error('[migrate:features] Failed; no sensitive configuration was logged.');
		process.exitCode = 1;
	});
}