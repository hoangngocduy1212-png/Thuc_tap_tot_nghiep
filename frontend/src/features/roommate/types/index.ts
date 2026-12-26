export type RoommatePostStatus = 'looking' | 'filled' | 'closed' | 'hidden';

export interface RoommateImage {
	url: string;
	publicId: string;
}

export interface RoommatePerson {
	_id: string;
	name: string;
}

export interface RoommatePost {
	_id: string;
	authorId: string;
	tenancyId: string;
	title: string;
	description: string;
	images: RoommateImage[];
	areaId: string;
	area: { _id: string; name: string } | null;
	listing: { title: string; address: string; area: number; thumbnail: string | null } | null;
	sharePrice: number;
	slotsNeeded: number;
	requirements: string;
	status: RoommatePostStatus;
	deletedAt: string | null;
	likeCount: number;
	commentCount: number;
	liked: boolean;
	isOwner: boolean;
	author: RoommatePerson | null;
	createdAt: string;
	updatedAt: string;
}

export interface RoommatePostInput {
	title: string;
	description: string;
	images: RoommateImage[];
	sharePrice: number;
	slotsNeeded: number;
	requirements: string;
}

export interface RoommateComment {
	_id: string;
	postId: string;
	authorId: string;
	author: RoommatePerson | null;
	parentId: string | null;
	content: string;
	createdAt: string;
	replies: RoommateComment[];
}

export interface RoommatePostingEligibility {
	pending: number;
	active: Array<{ tenancyId: string; listingId: string; title: string; address: string; area: string; thumbnail: string | null }>;
}

export interface RoommatePageResult {
	posts: RoommatePost[];
	meta: { page: number; limit: number; total: number };
}
