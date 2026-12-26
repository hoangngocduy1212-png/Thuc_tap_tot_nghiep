'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AccountEmptyState, AccountPageHeader, PageContainer, PillTabs } from '@/components/layout/PageContainer';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import { getCurrentUser } from '@/features/auth/api/auth.api';
import { useAuthStore } from '@/store/authStore';
import { closeRoommatePost, deleteRoommatePost, getMyRoommatePosts, updateRoommatePost } from '../api/roommate.api';
import type { RoommatePost, RoommatePostInput } from '../types';
import { RoommatePostCard } from './RoommatePostCard';
import { RoommatePostForm } from './RoommatePostForm';

type Tab = 'looking' | 'filled' | 'closed';
const tabs: Array<{ id: Tab; label: string }> = [
  { id: 'looking', label: 'Đang tìm' },
  { id: 'filled', label: 'Đã đủ người' },
  { id: 'closed', label: 'Đã đóng' },
];

export function MyRoommatePostsWorkspace() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const setSession = useAuthStore((state) => state.setSession);
  const clearSession = useAuthStore((state) => state.clearSession);
  const [authorized, setAuthorized] = useState(false);
  const [posts, setPosts] = useState<RoommatePost[]>([]);
  const [tab, setTab] = useState<Tab>('looking');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<RoommatePost | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let active = true;
    const storedToken = token ?? localStorage.getItem('vinrent_token');
    if (user) {
      if (user.role !== 'renter') router.replace('/roommates');
      else setAuthorized(true);
      return () => { active = false; };
    }
    if (!storedToken) { router.replace(`/login?returnTo=${encodeURIComponent('/me/roommate-posts')}`); return () => { active = false; }; }
    getCurrentUser().then((current) => {
      if (!active) return;
      setSession(storedToken, current);
      if (current.role !== 'renter') router.replace('/roommates');
      else setAuthorized(true);
    }).catch(() => {
      if (!active) return;
      clearSession();
      router.replace(`/login?returnTo=${encodeURIComponent('/me/roommate-posts')}`);
    });
    return () => { active = false; };
  }, [clearSession, router, setSession, token, user]);

  async function reload() {
    setLoading(true);
    setError('');
    try { setPosts(await getMyRoommatePosts()); }
    catch (loadError) { setError(loadError instanceof Error ? loadError.message : 'Không thể tải bài ở ghép của bạn.'); }
    finally { setLoading(false); }
  }

  useEffect(() => { if (authorized) void reload(); }, [authorized]);

  const counts = useMemo(() => ({
    looking: posts.filter((post) => post.status === 'looking').length,
    filled: posts.filter((post) => post.status === 'filled').length,
    closed: posts.filter((post) => post.status === 'closed' || post.status === 'hidden').length,
  }), [posts]);
  const visiblePosts = posts.filter((post) => tab === 'closed' ? post.status === 'closed' || post.status === 'hidden' : post.status === tab);

  async function save(input: RoommatePostInput) {
    if (!editing) return;
    setSaving(true);
    setSaveError('');
    try { await updateRoommatePost(editing._id, input); setEditing(null); await reload(); }
    catch (saveFailure) { setSaveError(saveFailure instanceof Error ? saveFailure.message : 'Không thể cập nhật bài.'); }
    finally { setSaving(false); }
  }

  async function close(post: RoommatePost, status: 'filled' | 'closed') {
    setBusyId(post._id);
    setError('');
    try { await closeRoommatePost(post._id, status); await reload(); }
    catch (closeError) { setError(closeError instanceof Error ? closeError.message : 'Không thể đóng bài.'); }
    finally { setBusyId(''); }
  }

  async function remove(post: RoommatePost) {
    if (!window.confirm('Xóa mềm bài ở ghép này? Bài sẽ không còn hiển thị công khai.')) return;
    setBusyId(post._id);
    setError('');
    try { await deleteRoommatePost(post._id); await reload(); }
    catch (deleteError) { setError(deleteError instanceof Error ? deleteError.message : 'Không thể xóa bài.'); }
    finally { setBusyId(''); }
  }

  return <>
    <PublicNavigation />
    <PageContainer className="mx-auto w-full max-w-[1120px] px-4 pb-14 pt-7 sm:px-6 sm:pt-9">
      <AccountPageHeader eyebrow="TÀI KHOẢN NGƯỜI THUÊ" title="Bài ở ghép của tôi" subtitle="Quản lý trạng thái và nội dung bài đã đăng." action={<Link href="/roommates" className="inline-flex min-h-10 items-center rounded-md bg-vinrent px-4 text-xs font-bold text-white hover:bg-red-700">Xem bài ở ghép</Link>} />
      {editing && <div className="mb-5"><RoommatePostForm room={{ title: editing.listing?.title ?? 'Phòng đang thuê', area: editing.area?.name ?? 'Khu vực chưa xác định', address: editing.listing?.address }} post={editing} saving={saving} error={saveError} onCancel={() => { setEditing(null); setSaveError(''); }} onSave={(input) => void save(input)} /></div>}
      {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"><span>{error}</span><button type="button" onClick={() => void reload()} className="min-h-8 rounded-md border border-red-200 bg-white px-3 font-bold">Thử lại</button></div>}
      <PillTabs tabs={tabs.map((item) => ({ ...item, count: counts[item.id] }))} value={tab} onChange={setTab} ariaLabel="Lọc bài ở ghép theo trạng thái" />
      <section className="mt-4 space-y-3" aria-live="polite">
        {loading ? [0, 1].map((item) => <div key={item} className="h-48 animate-pulse rounded-lg border border-gray-200 bg-gray-100" />)
          : visiblePosts.length ? visiblePosts.map((post) => <div key={post._id} className={busyId === post._id ? 'pointer-events-none opacity-60' : ''}><RoommatePostCard post={post} onEdit={(selected) => { setSaveError(''); setEditing(selected); }} onClose={(selected, status) => void close(selected, status)} onDelete={(selected) => void remove(selected)} /></div>)
            : <AccountEmptyState title={tab === 'looking' ? 'Bạn chưa có bài đang tìm người ở ghép.' : tab === 'filled' ? 'Chưa có bài nào đã đủ người.' : 'Chưa có bài nào đã đóng.'} />}
      </section>
    </PageContainer>
  </>;
}