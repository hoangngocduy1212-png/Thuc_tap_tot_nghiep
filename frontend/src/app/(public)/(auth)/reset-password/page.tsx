'use client';

import Link from 'next/link';
import { Suspense, FormEvent, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { resetPassword } from '@/features/auth/api/auth.api';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [touched, setTouched] = useState(false);
  const passwordValid = password.length >= 8 && password.length <= 72 && /[A-Za-z]/.test(password) && /\d/.test(password);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setTouched(true);
    setError('');
    if (!passwordValid) return;
    if (password !== confirm) return;
    setLoading(true);
    try {
      await resetPassword(token, password);
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.');
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <div className="w-full">
        <h1 className="text-[28px] font-extrabold text-ink">Liên kết không hợp lệ</h1>
        <p className="mt-3 text-[14px] leading-6 text-gray-600">Liên kết đặt lại mật khẩu bị thiếu, sai hoặc đã hết hạn. Hãy gửi lại yêu cầu mới.</p>
        <Link href="/forgot-password" className="mt-6 block"><Button type="button">Gửi liên kết mới</Button></Link>
      </div>
    );
  }

  if (success) {
    return (
      <div className="w-full text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-green-50 text-[24px] text-green-700">✓</div>
        <h1 className="text-[26px] font-extrabold text-ink">Đặt lại mật khẩu thành công</h1>
        <p className="mt-3 text-[14px] text-gray-600">Bạn có thể đăng nhập bằng mật khẩu mới.</p>
        <Link href="/login" className="mt-6 block"><Button type="button">Đăng nhập</Button></Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="w-full" noValidate>
      <h1 className="text-[28px] font-extrabold text-ink">Đặt lại mật khẩu</h1>
      <p className="mt-2 text-[14px] text-gray-600">Tạo mật khẩu mới cho tài khoản của bạn.</p>
      {error && <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-700">{error} <Link href="/forgot-password" className="ml-1 font-bold underline">Gửi liên kết mới</Link></div>}
      <div className="mt-5">
        <label htmlFor="password" className="auth-label">Mật khẩu mới</label>
        <div className="relative">
          <input id="password" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} onBlur={() => setTouched(true)} className="auth-input pr-14" placeholder="Tối thiểu 8 ký tự" autoComplete="new-password" />
          <button type="button" onClick={() => setShowPassword((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-gray-500">{showPassword ? 'Ẩn' : 'Hiện'}</button>
        </div>
        {touched && !passwordValid && <p className="auth-error">Cần 8–72 ký tự, có chữ và số</p>}
      </div>
      <div className="mt-4">
        <label htmlFor="confirm" className="auth-label">Xác nhận mật khẩu</label>
        <input id="confirm" type={showPassword ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} onBlur={() => setTouched(true)} className="auth-input" placeholder="Nhập lại mật khẩu" autoComplete="new-password" />
        {touched && confirm && confirm !== password && <p className="auth-error">Mật khẩu xác nhận chưa khớp</p>}
      </div>
      <Button type="submit" disabled={loading} className="mt-5">{loading ? 'Đang cập nhật...' : 'Đặt lại mật khẩu'}</Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="w-full text-sm text-gray-500">Đang tải liên kết...</div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
