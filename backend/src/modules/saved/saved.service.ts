import { Listing } from '../listings/listing.model';
import { SavedListing } from './savedListing.model';
import { AppError } from '../../utils/appError';
import { ERROR_CODES } from '../../constants/errorCodes';

const AVAILABLE_LISTING_FILTER = {
	status: 'approved',
	roomStatus: 'available',
	deletedAt: null,
} as const;

export async function listSavedListings(userId: string) {
	const savedEntries = await SavedListing.find({ userId }).sort({ createdAt: -1 }).select('listingId createdAt').lean();
	if (!savedEntries.length) return { listings: [] };

	const listingIds = savedEntries.map(({ listingId }) => listingId);
	const listings = await Listing.find({ _id: { $in: listingIds }, ...AVAILABLE_LISTING_FILTER })
		.select('_id title price area address areaId location images features nearby avgRating reviewCount createdAt')
		.lean();
	const listingById = new Map(listings.map((listing) => [String(listing._id), listing]));

	return {
		listings: savedEntries.flatMap((entry) => {
			const listing = listingById.get(String(entry.listingId));
			return listing ? [{ ...listing, _id: String(listing._id), savedAt: entry.createdAt }] : [];
		}),
	};
}

export async function saveListing(userId: string, listingId: string) {
	const listing = await Listing.exists({ _id: listingId, ...AVAILABLE_LISTING_FILTER });
	if (!listing) throw new AppError(422, ERROR_CODES.LISTING_NOT_AVAILABLE, 'Chỉ có thể lưu tin đang hiển thị và còn phòng');

	try {
		await SavedListing.updateOne({ userId, listingId }, { $setOnInsert: { userId, listingId } }, { upsert: true });
	} catch (error) {
		if (!(error && typeof error === 'object' && 'code' in error && error.code === 11000)) throw error;
	}
	return { saved: true };
}

export async function unsaveListing(userId: string, listingId: string) {
	await SavedListing.deleteOne({ userId, listingId });
	return { deleted: true };
}
