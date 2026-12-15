'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import axios from 'axios';
import { Button } from '@/components/ui/Button';
import { login } from '@/features/auth/api/auth.api';
import { useAuthStore } from '@/store/authStore';

export default function LoginPage() {
  const router = useRouter();
  const setSession = useAuthStore((state) => state.setSession);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [formError, setFormError] = useState('');

  const validateEmail = (value: string) => {
    setEmail(value);
    setEmailError(value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? '' : value ? 'Email không đúng định dạng' : '');
  };

  const validatePassword = (value: string) => {
    setPassword(value);
    setPasswordError(value && value.length < 8 ? 'Mật khẩu tối thiểu 8 ký tự' : '');
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setFormError('');
    const invalidEmail = !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const invalidPassword = !password || password.length < 8;
    setEmailError(invalidEmail ? 'Email không hợp lệ' : '');
    setPasswordError(invalidPassword ? 'Mật khẩu tối thiểu 8 ký tự' : '');
    if (invalidEmail || invalidPassword) return;

    setLoading(true);
    try {
      const result = await login({ email: email.trim().toLowerCase(), password });
      setSession(result.token, result.user);
      const returnTo = new URLSearchParams(window.location.search).get('returnTo');
      const destinations = {
        renter: '/', landlord: '/landlord/listings', cskh: '/cskh/conversations', admin: '/admin/listings',
      } as const;
      router.push(returnTo && returnTo.startsWith('/') ? returnTo : destinations[result.user.role] ?? '/');
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const code = error.response?.data?.error?.code;
        if (code === 'ACCOUNT_LOCKED') setFormError('Tài khoản đã bị khóa. Vui lòng liên hệ email hỗ trợ để được hỗ trợ khiếu nại.');
        else setFormError(error.response?.data?.error?.message ?? 'Email hoặc mật khẩu không đúng');
      } else {
        setFormError(error instanceof Error ? error.message : 'Không thể kết nối đến máy chủ. Vui lòng thử lại.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="w-full" noValidate>
      <div className="mb-7">
        <h1 className="text-[28px] font-extrabold text-ink">Đăng nhập</h1>
        <p className="mt-1 text-[13px] text-gray-500">Chào mừng bạn quay lại Vinrent</p>
      </div>
      {formError && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] leading-5 text-red-700">{formError}</div>}
      <div className="mb-4">
        <label htmlFor="email" className="auth-label">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" value={email} onChange={(e) => validateEmail(e.target.value)} onBlur={() => validateEmail(email)} className="auth-input" placeholder="ban@example.com" aria-invalid={!!emailError} />
        {emailError && <p className="auth-error">{emailError}</p>}
      </div>
      <div className="mb-2">
        <label htmlFor="password" className="auth-label">Mật khẩu</label>
        <div className="relative">
          <input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => validatePassword(e.target.value)} onBlur={() => validatePassword(password)} className="auth-input pr-16" placeholder="Nhập mật khẩu" aria-invalid={!!passwordError} />
          <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-gray-500 hover:text-vinrent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300" aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>{showPassword ? 'Ẩn' : 'Hiện'}</button>
        </div>
        {passwordError && <p className="auth-error">{passwordError}</p>}
      </div>
      <div className="mb-5 text-right"><Link href="/forgot-password" className="text-[13px] font-semibold text-vinrent hover:underline">Quên mật khẩu?</Link></div>
      <Button type="submit" disabled={loading}>{loading ? 'Đang đăng nhập...' : 'Đăng nhập'}</Button>
      <p className="mt-5 text-center text-[13px] text-gray-600">Chưa có tài khoản? <Link href="/register" className="font-bold text-vinrent hover:underline">Đăng ký ngay</Link></p>
    </form>
  );
}
