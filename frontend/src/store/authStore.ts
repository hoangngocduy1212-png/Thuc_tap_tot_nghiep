import { create } from 'zustand';
import type { AuthUser } from '@/features/auth/types';

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  setSession: (token: string, user: AuthUser) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: null,
  setSession: (token, user) => {
    localStorage.setItem('vinrent_token', token);
    set({ token, user });
  },
  clearSession: () => {
    localStorage.removeItem('vinrent_token');
    set({ user: null, token: null });
  },
}));
