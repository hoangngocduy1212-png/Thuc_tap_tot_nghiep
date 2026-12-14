export interface ListingLocation {
  type: 'Point';
  coordinates: [number, number];
}

export interface PublicListing {
  _id: string;
  title: string;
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
  createdAt?: string;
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