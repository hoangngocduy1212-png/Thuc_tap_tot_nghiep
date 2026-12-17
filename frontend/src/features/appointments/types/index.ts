export const APPOINTMENT_STATUSES = [
  'pending', 'confirmed', 'counter', 'rejected', 'expired', 'completed', 'noshow', 'unconfirmed', 'cancelled',
] as const;

export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export type AppointmentRole = 'renter' | 'landlord';

export interface AppointmentListing {
  _id: string;
  title?: string;
  address?: string;
  price?: number;
  images?: Array<{ url: string; publicId: string }>;
  location?: { type: 'Point'; coordinates: [number, number] };
  status?: string;
  roomStatus?: string;
  deletedAt?: string | null;
}

export interface AppointmentPerson {
  _id: string;
  name?: string;
}

export interface AppointmentItem {
  _id: string;
  listingId: AppointmentListing | string;
  renterId: AppointmentPerson | string;
  landlordId: AppointmentPerson | string;
  time: string;
  proposedTime?: string;
  note?: string;
  respondBy?: string;
  status: AppointmentStatus;
  cancelledAt?: string;
}

export interface AppointmentPageData {
  appointments: AppointmentItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    tabCounts?: Partial<Record<RenterAppointmentTab | LandlordAppointmentTab | 'waiting', number>>;
  };
}

export type RenterAppointmentTab = 'action' | 'upcoming' | 'done' | 'closed';
export type LandlordAppointmentTab = 'response' | 'upcoming' | 'result' | 'closed';
export type AppointmentBucket = RenterAppointmentTab | LandlordAppointmentTab;
