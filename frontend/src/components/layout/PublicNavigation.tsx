'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Logo } from '@/features/auth/components/Logo';
import { getCurrentUser } from '@/features/auth/api/auth.api';
import { useAuthStore } from '@/store/authStore';

function BellLink() {
  return <Link href="/notifications" aria-label="Thông báo" title="Thông báo" className="relative grid h-9 w-9 place-items-center rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 hover:text-vinrent">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
  </Link>;
}

const personalRoutes = {
  renter: [
    ['Lịch sử xem', '/me/history'], ['Đánh giá', '/me/reviews'],
    ['Lời mời thuê', '/me/tenancies'], ['Bài ở ghép của tôi', '/me/roommate-posts'],
  ],
  landlord: [
    ['Lịch hẹn', '/landlord/appointments'], ['Người thuê', '/landlord/tenants'],
  ],
  cskh: [['Hội thoại CSKH', '/cskh/conversations'], ['Báo cáo', '/cskh/reports']],
  admin: [['Quản trị tin đăng', '/admin/listings'], ['Quản trị người dùng', '/admin/users']],
} as const;

export function PublicNavigation() {
  const router = useRouter();
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const setSession = useAuthStore((state) => state.setSession);
  const clearSession = useAuthStore((state) => state.clearSession);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const storedToken = localStorage.getItem('vinrent_token');
    if (!storedToken || user) return;
    getCurrentUser().then((currentUser) => setSession(storedToken, currentUser)).catch(() => {
      clearSession();
    });
  }, [clearSession, setSession, user]);

  function signOut() {
    clearSession();
    setMenuOpen(false);
    router.replace('/');
  }

  const active = (href: string) => pathname === href || (href !== '/' && pathname.startsWith(href));
  const navClass = (href: string) => `whitespace-nowrap rounded-md px-2.5 py-2 text-[13px] font-semibold transition ${active(href) ? 'text-vinrent' : 'text-gray-700 hover:text-vinrent'}`;

  return <header className="sticky top-0 z-[1000] border-b border-gray-200 bg-white/95 backdrop-blur">
    <div className="mx-auto flex min-h-[68px] max-w-[1320px] items-center justify-between gap-4 px-5">
      <Logo />
      <nav aria-label="Điều hướng chính" className="flex min-w-0 items-center gap-1 overflow-x-auto">
        <Link href="/search" className={navClass('/search')}>Tìm phòng</Link>
        <Link href="/roommate" className={navClass('/roommate')}>Ở ghép</Link>
        {user?.role === 'renter' && <>
          <Link href="/me/saved" className={`hidden lg:block ${navClass('/me/saved')}`}>Đã lưu</Link>
          <Link href="/me/appointments" className={`hidden lg:block ${navClass('/me/appointments')}`}>Lịch hẹn</Link>
          <Link href="/me/chat" className={`hidden xl:block ${navClass('/me/chat')}`}>Tin nhắn</Link>
        </>}
        {user?.role === 'landlord' && <>
          <Link href="/landlord/listings" className={navClass('/landlord/listings')}>Quản lý tin</Link>
          <Link href="/landlord/chat" className="hidden lg:block whitespace-nowrap rounded-md px-2.5 py-2 text-[13px] font-semibold text-gray-700 hover:text-vinrent">Tin nhắn</Link>
          <Link href="/landlord/listings/new" className="ml-1 whitespace-nowrap rounded-lg bg-vinrent px-3 py-2 text-[12px] font-bold text-white hover:bg-red-700">Đăng tin</Link>
        </>}
      </nav>
      <div className="flex shrink-0 items-center gap-2">
        {user ? <>
          {(user.role === 'renter' || user.role === 'landlord') && <BellLink />}
          <details className="relative" open={menuOpen} onToggle={(event) => setMenuOpen(event.currentTarget.open)}>
            <summary aria-label="Mở menu tài khoản" className="flex cursor-pointer list-none items-center gap-2 rounded-full p-1 hover:bg-gray-50">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-red-50 text-[12px] font-extrabold text-vinrent">{user.name.trim().charAt(0).toUpperCase()}</span>
              <span className="hidden max-w-[105px] truncate text-[12px] font-semibold text-gray-700 sm:block">{user.name}</span>
            </summary>
            <div className="absolute right-0 top-11 z-20 w-56 rounded-xl border border-gray-200 bg-white p-2 shadow-lg">
              <p className="truncate px-3 py-2 text-[12px] font-semibold text-gray-500">{user.name}</p>
              {personalRoutes[user.role].map(([label, href]) => <Link key={href} href={href} onClick={() => setMenuOpen(false)} className="block rounded-md px-3 py-2 text-[13px] text-gray-700 hover:bg-gray-50">{label}</Link>)}
              <button type="button" onClick={signOut} className="mt-1 w-full rounded-md border-t border-gray-100 px-3 py-2.5 text-left text-[13px] font-semibold text-red-600 hover:bg-red-50">Đăng xuất</button>
            </div>
          </details>
        </> : <>
          {!token && <>
            <Link href="/login" className="whitespace-nowrap rounded-lg px-3 py-2 text-[13px] font-semibold text-gray-700 hover:text-vinrent">Đăng nhập</Link>
            <Link href="/register" className="whitespace-nowrap rounded-lg bg-vinrent px-3.5 py-2 text-[13px] font-bold text-white hover:bg-red-700">Đăng ký</Link>
          </>}
        </>}
      </div>
    </div>
  </header>;
}