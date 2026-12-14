'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { requestPasswordReset } from '@/features/auth/api/auth.api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (loading) return;
    setTouched(true);
    if (!valid) return;
    setLoading(true);
    try {
      await requestPasswordReset(email.trim().toLowerCase());
      setSent(true);
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div className="w-full">
        <h1 className="text-[28px] font-extrabold text-ink">Kiểm tra email của bạn</h1>
        <div role="status" className="mt-5 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-[14px] leading-6 text-green-800">Nếu email tồn tại trong hệ thống, chúng tôi đã gửi liên kết đặt lại mật khẩu. Liên kết có thể hết hạn sau một thời gian.</div>
        <Link href="/login" className="mt-6 block text-center text-[13px] font-bold text-vinrent hover:underline">Quay lại đăng nhập</Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="w-full" noValidate>
      <h1 className="text-[28px] font-extrabold text-ink">Quên mật khẩu?</h1>
      <p className="mt-2 text-[14px] leading-6 text-gray-600">Nhập email của bạn để nhận liên kết đặt lại mật khẩu.</p>
      <div className="mt-6">
        <label htmlFor="email" className="auth-label">Email</label>
        <input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => setTouched(true)} className="auth-input" placeholder="ban@example.com" />
        {touched && !valid && <p className="auth-error">Email không đúng định dạng</p>}
      </div>
      <Button type="submit" disabled={loading} className="mt-5">{loading ? 'Đang gửi...' : 'Gửi liên kết'}</Button>
      <Link href="/login" className="mt-5 block text-center text-[13px] font-bold text-vinrent hover:underline">Quay lại đăng nhập</Link>
    </form>
  );
}
