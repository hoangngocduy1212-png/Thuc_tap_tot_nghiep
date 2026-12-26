'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { PublicNavigation } from '@/components/layout/PublicNavigation';
import { PageContainer } from '@/components/layout/PageContainer';
import { getRoommatePost } from '../api/roommate.api';
import type { RoommatePost } from '../types';
import { RoommatePostCard } from './RoommatePostCard';

export function RoommateDetailWorkspace({ id }: { id: string }) {
  const [post, setPost] = useState<RoommatePost | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setPost(await getRoommatePost(id)); }
    catch (loadError) { setError(loadError instanceof Error ? loadError.message : 'Không tải được bài ở ghép.'); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  return <>
    <PublicNavigation />
    <PageContainer className="mx-auto w-full max-w-[900px] px-4 pb-14 pt-6 sm:px-6 sm:pt-8">
      <Link href="/roommates" className="mb-4 inline-flex min-h-9 items-center text-xs font-bold text-gray-600 hover:text-vinrent">← Tất cả bài ở ghép</Link>
      {loading ? <div aria-label="Đang tải bài ở ghép" className="h-72 animate-pulse rounded-lg border border-gray-200 bg-gray-100" />
        : error || !post ? <section className="rounded-lg border border-gray-200 bg-white px-5 py-12 text-center"><h1 className="text-base font-extrabold text-ink">Không tải được bài ở ghép</h1><p role="alert" className="mt-2 text-xs text-gray-600">{error || 'Bài đăng không còn hiển thị.'}</p><button type="button" onClick={() => void load()} className="mt-4 min-h-10 rounded-md bg-vinrent px-4 text-xs font-bold text-white">Thử lại</button></section>
          : <RoommatePostCard post={post} />}
    </PageContainer>
  </>;
}