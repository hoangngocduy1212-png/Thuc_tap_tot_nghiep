import { apiClient } from '@/lib/apiClient';
import type { ApiSuccess, AuthUser, LoginPayload, RegisterPayload } from '../types';

export interface LoginResult {
  token: string;
  user: AuthUser;
}

export async function login(payload: LoginPayload): Promise<LoginResult> {
  const { data } = await apiClient.post<ApiSuccess<LoginResult>>('/auth/login', payload);
  return data.data;
}

export async function getCurrentUser(): Promise<AuthUser> {
  const { data } = await apiClient.get<ApiSuccess<{ user: AuthUser }>>('/auth/me');
  return data.data.user;
}

export async function register(payload: RegisterPayload): Promise<LoginResult> {
  const { data } = await apiClient.post<ApiSuccess<LoginResult & { message: string }>>('/auth/register', payload);
  return data.data;
}

export async function verifyEmail(token: string): Promise<void> {
  await apiClient.post<ApiSuccess<{ verified: boolean }>>('/auth/verify-email', { token });
}

export async function resendVerification(email: string): Promise<void> {
  await apiClient.post<ApiSuccess<{ message: string }>>('/auth/resend-verification', { email });
}

export async function requestPasswordReset(email: string): Promise<void> {
  await apiClient.post<ApiSuccess<{ message: string }>>('/auth/forgot-password', { email });
}

export async function resetPassword(token: string, password: string): Promise<void> {
  await apiClient.post<ApiSuccess<{ changed: boolean }>>('/auth/reset-password', { token, password });
}
