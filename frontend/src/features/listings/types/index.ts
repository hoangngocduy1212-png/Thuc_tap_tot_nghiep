export interface ListingLocation {
  type: 'Point';
  coordinates: [number, number];
}

export interface ListingOwner {
  name?: string | null;
  phone?: string | null;
}

export interface PublicListing {
  _id: string;
  title: string;
  description?: string;
  price: number;
  area: number;
  address: string;
  areaId: string | null;
  location: ListingLocation;
  thumbnail: string | null;
  images?: Array<{ url: string; publicId: string }>;
  features?: string[];
  nearby?: Record<string, number>;
  avgRating?: number;
  reviewCount?: number;
  roomStatus?: 'available' | 'full';
  status?: string;
  owner?: ListingOwner;
  ownerId?: string;
  pendingRevision?: Record<string, unknown> | null;
  createdAt?: string;
  activeTenancy?: { _id: string; respondedAt?: string };
}

export interface PublicListingPin {
  _id: string;
  title: string;
  price: number;
  location: ListingLocation;
  thumbnail: string | null;
}

export interface ListingQuery {
  areaId?: string;
  minPrice?: number;
  maxPrice?: number;
  minArea?: number;
  maxArea?: number;
  features?: string;
  amenities?: string;
  lat?: number;
  lng?: number;
  radius?: number;
  sort?: 'price' | '-price' | '-createdAt' | 'distance';
  page?: number;
  limit?: number;
}

export interface ListingPage {
  listings: PublicListing[];
  meta: { page: number; limit: number; total: number };
}

export interface ListingReview {
  _id: string;
  renterId?: { name?: string } | string;
  rating: number;
  comment?: string;
  ownerReply?: string;
  createdAt?: string;
}

export interface ListingDirections {
  geometry?: { type: 'LineString'; coordinates: [number, number][] };
  polyline?: [number, number][];
  distance?: number;
  duration?: number;
  googleMapsUrl?: string;
}