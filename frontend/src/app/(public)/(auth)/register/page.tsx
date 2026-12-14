'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import axios from 'axios';
import { Button } from '@/components/ui/Button';
import { register } from '@/features/auth/api/auth.api';
import { useAuthStore } from '@/store/authStore';

export default function RegisterPage() {
  const router = useRouter();
  const setSession = useAuthStore((state) => state.setSession);
  const [role, setRole] = useState<'renter' | 'landlord'>('renter');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const passwordValid = password.length >= 8 && password.length <= 72 && /[A-Za-z]/.test(password) && /\d/.test(password);
  const phoneValid = /^(0|\+84)\d{9}$/.test(phone.replace(/[\s.-]/g, ''));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setTouched({ name: true, email: true, phone: true, password: true, confirm: true });
    setError('');
    if (name.trim().length < 2) return;
    if (!emailValid) return;
    if (role === 'landlord' && !phoneValid) return;
    if (!passwordValid) return;
    if (password !== confirm) return;

    setLoading(true);
    try {
      const result = await register({ role, name: name.trim(), email: email.trim().toLowerCase(), phone: role === 'landlord' ? phone.replace(/[\s.-]/g, '') : undefined, password });
      setSession(result.token, result.user);
      const destinations = {
        renter: '/',
        landlord: '/landlord/listings',
        cskh: '/cskh/conversations',
        admin: '/admin/listings',
      } as const;
      router.push(destinations[result.user.role] ?? '/');
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.error?.code;
        if (code === 'EMAIL_ALREADY_EXISTS') setError('Email này đã được sử dụng. Vui lòng đăng nhập hoặc dùng email khác.');
        else setError(err.response?.data?.error?.message ?? 'Không thể tạo tài khoản. Vui lòng thử lại.');
      } else setError(err instanceof Error ? err.message : 'Lỗi mạng. Vui lòng kiểm tra kết nối.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="w-full" noValidate>
      <div className="mb-4">
        <h1 className="text-[28px] font-extrabold text-ink">Tạo tài khoản</h1>
        <p className="mt-1 text-[13px] text-gray-500">Chọn vai trò và hoàn tất thông tin</p>
      </div>
      {error && <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">{error}</div>}

      <fieldset className="mb-3"><legend className="auth-label">Bạn là</legend>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setRole('renter')} className={`rounded-lg border px-3 py-2 text-left transition focus:outline-none focus:ring-2 focus:ring-red-200 ${role === 'renter' ? 'border-vinrent bg-red-50' : 'border-gray-300 bg-white hover:border-gray-400'}`}><strong className="block text-[13px]">Người thuê</strong><span className="hidden text-[11px] text-gray-500 sm:block">Tìm và lưu phòng trọ</span></button>
          <button type="button" onClick={() => setRole('landlord')} className={`rounded-lg border px-3 py-2 text-left transition focus:outline-none focus:ring-2 focus:ring-red-200 ${role === 'landlord' ? 'border-vinrent bg-red-50' : 'border-gray-300 bg-white hover:border-gray-400'}`}><strong className="block text-[13px]">Chủ trọ</strong><span className="hidden text-[11px] text-gray-500 sm:block">Đăng và quản lý tin</span></button>
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-x-3 gap-y-3 sm:grid-cols-2">
        <div><label htmlFor="name" className="auth-label">Họ và tên</label><input id="name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setTouched((v) => ({ ...v, name: true }))} className="auth-input" placeholder="Nguyễn Văn An" autoComplete="name" />{touched.name && name.trim().length < 2 && <p className="auth-error">Tên tối thiểu 2 ký tự</p>}</div>
        <div><label htmlFor="email" className="auth-label">Email</label><input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched((v) => ({ ...v, email: true }))} className="auth-input" placeholder="ban@example.com" autoComplete="email" />{touched.email && email && !emailValid && <p className="auth-error">Email không đúng định dạng</p>}</div>
        {role === 'landlord' && <div className="sm:col-span-2"><label htmlFor="phone" className="auth-label">Số điện thoại <span className="text-vinrent">*</span></label><input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={() => setTouched((v) => ({ ...v, phone: true }))} className="auth-input" placeholder="0912345678" autoComplete="tel" />{touched.phone && !phoneValid && <p className="auth-error">Số điện thoại không hợp lệ</p>}</div>}
        <div><label htmlFor="password" className="auth-label">Mật khẩu</label><div className="relative"><input id="password" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} onBlur={() => setTouched((v) => ({ ...v, password: true }))} className="auth-input pr-14" placeholder="Tối thiểu 8 ký tự" autoComplete="new-password" /><button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-gray-500" aria-label="Hiện hoặc ẩn mật khẩu">{showPassword ? 'Ẩn' : 'Hiện'}</button></div>{touched.password && password && !passwordValid && <p className="auth-error">Cần 8–72 ký tự, có chữ và số</p>}</div>
        <div><label htmlFor="confirm" className="auth-label">Xác nhận mật khẩu</label><input id="confirm" type={showPassword ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} onBlur={() => setTouched((v) => ({ ...v, confirm: true }))} className="auth-input" placeholder="Nhập lại mật khẩu" autoComplete="new-password" />{touched.confirm && confirm && confirm !== password && <p className="auth-error">Mật khẩu xác nhận chưa khớp</p>}</div>
      </div>

      <Button type="submit" disabled={loading} className="mt-4">{loading ? 'Đang tạo tài khoản...' : 'Đăng ký'}</Button>
      <p className="mt-3 text-center text-[13px] text-gray-600">Đã có tài khoản? <Link href="/login" className="font-bold text-vinrent hover:underline">Đăng nhập</Link></p>
    </form>
  );
}
