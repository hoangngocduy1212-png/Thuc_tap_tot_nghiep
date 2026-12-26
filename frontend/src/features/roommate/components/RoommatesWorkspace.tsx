'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AccountEmptyState, AccountPageHeader, PageContainer } from '@/components/layout/PageContainer';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import { getCurrentUser } from '@/features/auth/api/auth.api';
import { getAreas, type Area } from '@/features/areas/api/areas.api';
import { useAuthStore } from '@/store/authStore';
import { createRoommatePost, getRoommatePosts, getRoommatePostingEligibility } from '../api/roommate.api';
import type { RoommatePageResult, RoommatePost, RoommatePostInput, RoommatePostingEligibility } from '../types';
import { RoommatePostCard } from './RoommatePostCard';
import { RoommatePostForm } from './RoommatePostForm';

export function RoommatesWorkspace() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.token);
  const setSession = useAuthStore((state) => state.setSession);
  const clearSession = useAuthStore((state) => state.clearSession);
  const [checked, setChecked] = useState(false);
  const [eligibility, setEligibility] = useState<RoommatePostingEligibility | null>(null);
  const [checkingEligibility, setCheckingEligibility] = useState(false);
  const [eligibilityError, setEligibilityError] = useState('');
  const [areas, setAreas] = useState<Area[]>([]);
  const [posts, setPosts] = useState<RoommatePost[]>([]);
  const [meta, setMeta] = useState<RoommatePageResult['meta']>({ page: 1, limit: 12, total: 0 });
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [areaDraft, setAreaDraft] = useState('');
  const [priceDraft, setPriceDraft] = useState('');
  const [minPriceDraft, setMinPriceDraft] = useState('');
  const [filter, setFilter] = useState<{ areaId?: string; minPrice?: number; maxPrice?: number }>({});
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadPosts = useCallback(async (page = 1, append = false) => {
    if (page === 1) { setLoading(true); setError(''); } else setLoadingMore(true);
    try {
      const result = await getRoommatePosts({ ...filter, page, limit: 12 });
      setPosts((current) => append ? [...current, ...result.posts] : result.posts);
      setMeta(result.meta);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Không thể tải danh sách bài ở ghép.');
    } finally { setLoading(false); setLoadingMore(false); }
  }, [filter]);

  useEffect(() => {
    let active = true;
    const storedToken = token ?? localStorage.getItem('vinrent_token');
    if (user) { setChecked(true); return () => { active = false; }; }
    if (!storedToken) { setChecked(true); return () => { active = false; }; }
    getCurrentUser().then((current) => {
      if (!active) return;
      setSession(storedToken, current);
      setChecked(true);
    }).catch(() => {
      if (!active) return;
      clearSession();
      setChecked(true);
    });
    return () => { active = false; };
  }, [clearSession, setSession, token, user]);

  useEffect(() => { void loadPosts(1); }, [loadPosts]);
  useEffect(() => { getAreas({ level: 'ward', limit: 50 }).then(setAreas).catch(() => setAreas([])); }, []);

  useEffect(() => {
    if (!checked || user?.role !== 'renter') { setEligibility(null); setEligibilityError(''); return; }
    let active = true;
    setEligibilityError('');
    getRoommatePostingEligibility().then((result) => { if (active) setEligibility(result); }).catch((loadError) => {
      if (active) setEligibilityError(loadError instanceof Error ? loadError.message : 'Không kiểm tra được quyền đăng bài.');
    });
    return () => { active = false; };
  }, [checked, user?.role]);

  async function submitFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const minimum = minPriceDraft.trim() ? Number(minPriceDraft) : undefined;
    const maximum = priceDraft.trim() ? Number(priceDraft) : undefined;
    if (minimum !== undefined && maximum !== undefined && minimum > maximum) {
      setError('Mức tối thiểu không thể lớn hơn mức tối đa.');
      return;
    }
    setFilter({ ...(areaDraft ? { areaId: areaDraft } : {}), ...(minimum !== undefined ? { minPrice: minimum } : {}), ...(maximum !== undefined ? { maxPrice: maximum } : {}) });
  }

  async function startPost() {
    if (!user) { router.push(`/login?returnTo=${encodeURIComponent('/roommates')}`); return; }
    if (user.role !== 'renter') return;
    setCheckingEligibility(true);
    setEligibilityError('');
    try {
      const latest = await getRoommatePostingEligibility();
      setEligibility(latest);
      if (latest.active.length) { setFormError(''); setFormOpen(true); }
    } catch (checkError) {
      setEligibilityError(checkError instanceof Error ? checkError.message : 'Không kiểm tra được quyền đăng bài.');
    } finally { setCheckingEligibility(false); }
  }

  async function publish(input: RoommatePostInput) {
    setSaving(true);
    setFormError('');
    try {
      const created = await createRoommatePost(input);
      setFormOpen(false);
      setPosts((current) => [created, ...current.filter((post) => post._id !== created._id)]);
      setMeta((current) => ({ ...current, total: current.total + 1 }));
    } catch (saveError) {
      setFormError(saveError instanceof Error ? saveError.message : 'Không thể đăng bài. Vui lòng thử lại.');
    } finally { setSaving(false); }
  }

  const activeRoom = eligibility?.active[0];
  const postingAllowed = Boolean(user?.role === 'renter' && activeRoom);
  const hasPending = Boolean(user?.role === 'renter' && !activeRoom && eligibility?.pending);

  return <>
    <PublicNavigation />
    <PageContainer className="mx-auto w-full max-w-[1120px] px-4 pb-14 pt-7 sm:px-6 sm:pt-9">
      <AccountPageHeader eyebrow="CỘNG ĐỒNG VINRENT" title="Ở ghép" subtitle="Tìm người ở cùng, chia sẻ chi phí phòng thuê." />

      {!formOpen && <section className="mb-5 rounded-lg border border-gray-200 bg-white p-4 sm:flex sm:items-center sm:justify-between sm:gap-5 sm:p-5">
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-ink">{postingAllowed ? 'Bạn đang thuê phòng đã được xác nhận' : hasPending ? 'Bạn có lời mời xác nhận thuê phòng đang chờ' : 'Bài ở ghép dành cho người đang thuê'}</p>
          <p className="mt-1 text-xs leading-5 text-gray-600">{postingAllowed ? `${activeRoom?.title} · ${activeRoom?.area || 'Khu vực chưa xác định'}` : hasPending ? 'Đồng ý lời mời để xác nhận trạng thái thuê phòng.' : 'Bài ở ghép chỉ dành cho người đang thuê phòng và đã được chủ trọ xác nhận.'}</p>
          {eligibilityError && <p role="alert" className="mt-2 text-xs text-red-700">{eligibilityError}</p>}
        </div>
        {postingAllowed ? <button type="button" disabled={checkingEligibility} onClick={() => void startPost()} className="mt-4 min-h-11 w-full shrink-0 rounded-md bg-vinrent px-5 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-60 sm:mt-0 sm:w-auto">{checkingEligibility ? 'Đang kiểm tra...' : 'Đăng bài ở ghép'}</button>
          : hasPending ? <Link href="/me/tenancies" className="mt-4 inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-md border border-red-200 px-5 text-xs font-extrabold text-vinrent hover:bg-red-50 sm:mt-0 sm:w-auto">Xem lời mời</Link>
          : <div className="mt-4 flex w-full shrink-0 flex-col gap-2 sm:mt-0 sm:w-auto">{!user && <button type="button" onClick={() => void startPost()} className="min-h-11 rounded-md bg-vinrent px-5 text-xs font-extrabold text-white hover:bg-red-700">Đăng bài ở ghép</button>}<Link href="/search" className="inline-flex min-h-11 items-center justify-center rounded-md border border-gray-200 px-5 text-xs font-bold text-gray-700 hover:border-red-200 hover:text-vinrent">Tìm phòng</Link></div>}
      </section>}

      {formOpen && activeRoom && <div className="mb-5"><RoommatePostForm room={activeRoom} saving={saving} error={formError} onCancel={() => setFormOpen(false)} onSave={(input) => void publish(input)} /></div>}

      <form onSubmit={(event) => void submitFilters(event)} className="mb-4 grid gap-2 rounded-lg border border-gray-200 bg-white p-3 sm:grid-cols-[minmax(180px,1fr)_minmax(130px,.65fr)_minmax(130px,.65fr)_auto] sm:items-end sm:p-4">
        <label><span className="block text-[11px] font-bold text-gray-600">Khu vực</span><select value={areaDraft} onChange={(event) => setAreaDraft(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-gray-200 bg-white px-3 text-xs font-semibold text-gray-700 outline-none focus:border-red-400"><option value="">Tất cả khu vực</option>{areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}</select></label>
        <label><span className="block text-[11px] font-bold text-gray-600">Từ (đ/người)</span><input type="number" min={0} value={minPriceDraft} onChange={(event) => setMinPriceDraft(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-gray-200 px-3 text-xs outline-none focus:border-red-400" placeholder="Không giới hạn" /></label>
        <label><span className="block text-[11px] font-bold text-gray-600">Đến (đ/người)</span><input type="number" min={0} value={priceDraft} onChange={(event) => setPriceDraft(event.target.value)} className="mt-1 h-10 w-full rounded-md border border-gray-200 px-3 text-xs outline-none focus:border-red-400" placeholder="Không giới hạn" /></label>
        <div className="flex gap-2"><button type="submit" className="min-h-10 flex-1 rounded-md bg-gray-900 px-4 text-xs font-bold text-white hover:bg-black sm:flex-none">Lọc</button><button type="button" onClick={() => { setAreaDraft(''); setMinPriceDraft(''); setPriceDraft(''); setFilter({}); }} className="min-h-10 rounded-md border border-gray-200 px-3 text-xs font-bold text-gray-600 hover:bg-gray-50">Xóa lọc</button></div>
      </form>

      {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"><span>{error}</span><button type="button" onClick={() => void loadPosts(1)} className="min-h-8 rounded-md border border-red-200 bg-white px-3 font-bold">Thử lại</button></div>}
      {loading ? <div className="space-y-3" aria-label="Đang tải bài ở ghép">{[0, 1, 2].map((item) => <div key={item} className="h-52 animate-pulse rounded-lg border border-gray-200 bg-gray-100" />)}</div>
        : error ? null
          : posts.length === 0 ? <AccountEmptyState title="Chưa có bài ở ghép phù hợp với lựa chọn của bạn." />
          : <div className="space-y-3">{posts.map((post) => <RoommatePostCard key={post._id} post={post} />)}</div>}
      {!loading && posts.length < meta.total && <div className="mt-5 text-center"><button type="button" disabled={loadingMore} onClick={() => void loadPosts(meta.page + 1, true)} className="min-h-10 rounded-md border border-gray-200 bg-white px-5 text-xs font-bold text-gray-700 hover:border-red-200 hover:text-vinrent disabled:opacity-50">{loadingMore ? 'Đang tải...' : 'Xem thêm bài'}</button></div>}
    </PageContainer>
  </>;
}