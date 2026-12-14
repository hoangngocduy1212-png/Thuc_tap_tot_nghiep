export type AuthRole = 'renter' | 'landlord' | 'cskh' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: AuthRole;
  phone?: string | null;
  status?: 'active' | 'locked';
  emailVerified?: boolean;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  role: 'renter' | 'landlord';
  name: string;
  email: string;
  phone?: string;
  password: string;
}

export interface ApiSuccess<T> {
  success: boolean;
  data: T;
}
