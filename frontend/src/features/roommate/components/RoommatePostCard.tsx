'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { ReportButton } from '@/components/common/ReportButton';
import { useAuthStore } from '@/store/authStore';
import { createRoommateComment, deleteRoommateComment, getRoommateComments, toggleRoommateLike, updateRoommateComment } from '../api/roommate.api';
import type { RoommateComment, RoommatePost } from '../types';

function StatusBadge({ status }: { status: RoommatePost['status'] }) {
  const meta: Record<RoommatePost['status'], { label: string; classes: string }> = {
    looking: { label: 'Đang tìm', classes: 'border-green-200 bg-green-50 text-green-800' },
    filled: { label: 'Đã đủ người', classes: 'border-amber-200 bg-amber-50 text-amber-800' },
    closed: { label: 'Đã đóng', classes: 'border-gray-200 bg-gray-50 text-gray-600' },
    hidden: { label: 'Đang ẩn', classes: 'border-gray-200 bg-gray-50 text-gray-600' },
  };
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-bold leading-4 ${meta[status].classes}`}>{meta[status].label}</span>;
}

function CommentItem({ comment, userId, onReply, onChanged, nested = false }: {
  comment: RoommateComment;
  userId?: string;
  onReply: (comment: RoommateComment) => void;
  onChanged: () => void;
  nested?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(comment.content);
  const [busy, setBusy] = useState(false);
  const mine = Boolean(userId && comment.authorId === userId);

  async function saveEdit() {
    setBusy(true);
    try { await updateRoommateComment(comment._id, text.trim()); setEditing(false); onChanged(); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!window.confirm('Xóa bình luận này?')) return;
    setBusy(true);
    try { await deleteRoommateComment(comment._id); onChanged(); }
    finally { setBusy(false); }
  }

  return <div className={`${nested ? 'ml-4 border-l-2 border-gray-100 pl-3' : ''}`}>
    <div className="flex items-start gap-2.5 py-2.5">
      <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gray-100 text-[10px] font-extrabold text-gray-600">{comment.author?.name?.trim().charAt(0).toUpperCase() || '?'}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-xs font-bold text-gray-800">{comment.author?.name ?? 'Người dùng'}</span><time className="text-[10px] text-gray-400">{new Date(comment.createdAt).toLocaleDateString('vi-VN')}</time></div>
        {editing ? <div className="mt-1"><textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={1000} rows={2} className="w-full rounded-md border border-gray-200 px-2 py-1.5 text-xs outline-none focus:border-red-400" /><div className="mt-1 flex gap-2"><button type="button" disabled={busy || !text.trim()} onClick={() => void saveEdit()} className="text-[11px] font-bold text-vinrent">Lưu</button><button type="button" onClick={() => { setText(comment.content); setEditing(false); }} className="text-[11px] text-gray-500">Hủy</button></div></div> : <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-gray-700">{comment.content}</p>}
        <div className="mt-1 flex flex-wrap items-center gap-3">{!nested && userId && <button type="button" onClick={() => onReply(comment)} className="text-[10px] font-semibold text-gray-500 hover:text-vinrent">Trả lời</button>}{mine && !editing && <><button type="button" onClick={() => setEditing(true)} className="text-[10px] font-semibold text-gray-500 hover:text-vinrent">Sửa</button><button type="button" disabled={busy} onClick={() => void remove()} className="text-[10px] font-semibold text-gray-500 hover:text-red-600">Xóa</button></>}{userId && !mine && <ReportButton targetType="comment" targetId={comment._id} compact />}</div>
      </div>
    </div>
    {!nested && comment.replies?.map((reply) => <CommentItem key={reply._id} comment={reply} userId={userId} onReply={onReply} onChanged={onChanged} nested />)}
  </div>;
}

export function RoommatePostCard({ post, onEdit, onClose, onDelete }: {
  post: RoommatePost;
  onEdit?: (post: RoommatePost) => void;
  onClose?: (post: RoommatePost, status: 'filled' | 'closed') => void;
  onDelete?: (post: RoommatePost) => void;
}) {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const [liked, setLiked] = useState(post.liked);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [commentCount, setCommentCount] = useState(post.commentCount);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<RoommateComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<RoommateComment | null>(null);
  const [loadingComments, setLoadingComments] = useState(false);
  const [busyComment, setBusyComment] = useState(false);
  const [error, setError] = useState('');
  const ownerControls = Boolean(onEdit && onClose && onDelete && post.isOwner);

  useEffect(() => { setLiked(post.liked); setLikeCount(post.likeCount); setCommentCount(post.commentCount); }, [post._id, post.liked, post.likeCount, post.commentCount]);

  async function loadComments() {
    setLoadingComments(true);
    setError('');
    try { setComments(await getRoommateComments(post._id)); }
    catch (loadError) { setError(loadError instanceof Error ? loadError.message : 'Không tải được bình luận.'); }
    finally { setLoadingComments(false); }
  }

  async function toggleComments() {
    const next = !commentsOpen;
    setCommentsOpen(next);
    setReplyTo(null);
    if (next) await loadComments();
  }

  async function toggleLike() {
    if (!user) { router.push(`/login?returnTo=${encodeURIComponent(`/roommates/${post._id}`)}`); return; }
    const oldLiked = liked;
    const oldCount = likeCount;
    setLiked(!oldLiked);
    setLikeCount(Math.max(0, oldCount + (oldLiked ? -1 : 1)));
    try {
      const result = await toggleRoommateLike(post._id);
      setLiked(result.liked);
      setLikeCount(result.likeCount);
    } catch (likeError) {
      setLiked(oldLiked);
      setLikeCount(oldCount);
      setError(likeError instanceof Error ? likeError.message : 'Không cập nhật được lượt thích.');
    }
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) { router.push(`/login?returnTo=${encodeURIComponent(`/roommates/${post._id}`)}`); return; }
    setBusyComment(true);
    setError('');
    try {
      await createRoommateComment(post._id, commentText.trim(), replyTo?._id);
      setCommentText('');
      setReplyTo(null);
      setCommentCount((count) => count + 1);
      await loadComments();
    } catch (commentError) {
      setError(commentError instanceof Error ? commentError.message : 'Không gửi được bình luận.');
    } finally { setBusyComment(false); }
  }

  const image = post.images[0]?.url ?? post.listing?.thumbnail;
  const closed = post.status !== 'looking';

  return <article className="overflow-hidden rounded-lg border border-gray-200 bg-white">
    {image && <Link href={`/roommates/${post._id}`} aria-label={`Xem bài ${post.title}`} className="relative block aspect-[16/7] max-h-64 bg-gray-100"><Image src={image} alt={post.title} fill sizes="(max-width: 768px) 100vw, 760px" unoptimized className="object-cover" /></Link>}
    <div className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2"><StatusBadge status={post.status} /><span className="text-[11px] text-gray-500">{post.area?.name ?? 'Khu vực chưa cập nhật'}</span></div>
          <Link href={`/roommates/${post._id}`} className="block text-base font-extrabold leading-6 text-ink hover:text-vinrent">{post.title}</Link>
          <p className="mt-1 text-xs text-gray-500">{post.listing?.title ?? 'Phòng đang thuê'}{post.listing?.address ? ` · ${post.listing.address}` : ''}</p>
        </div>
        <p className="shrink-0 text-right text-sm font-extrabold text-vinrent">{post.sharePrice.toLocaleString('vi-VN')} đ<span className="block text-[10px] font-medium text-gray-500">mỗi người / tháng</span></p>
      </div>
      <p className="mt-3 whitespace-pre-wrap break-words text-[13px] leading-6 text-gray-700">{post.description || 'Chưa có mô tả.'}</p>
      {post.requirements && <div className="mt-3 border-l-2 border-red-200 pl-3"><p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">Yêu cầu bạn ở ghép</p><p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-gray-700">{post.requirements}</p></div>}
      <p className="mt-3 text-xs font-semibold text-gray-600">Đang tìm {post.slotsNeeded} người · {post.author?.name ?? 'Người thuê'} · {new Date(post.createdAt).toLocaleDateString('vi-VN')}</p>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
        <button type="button" disabled={closed} onClick={() => void toggleLike()} className={`inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50 ${liked ? 'bg-red-50 text-vinrent' : 'text-gray-600 hover:bg-gray-50'}`}><span aria-hidden="true">{liked ? '♥' : '♡'}</span> Thích <span>{likeCount}</span></button>
        <button type="button" onClick={() => void toggleComments()} className="min-h-9 rounded-md px-3 text-xs font-bold text-gray-600 hover:bg-gray-50">Bình luận {commentCount}</button>
        {user && !post.isOwner && <button type="button" onClick={async () => {
          try {
            const { openRoommateConversation } = await import('@/features/chat/api/chat.api');
            const conversation = await openRoommateConversation(post._id);
            const chatBase = user.role === 'landlord' ? '/landlord/chat' : '/me/chat';
            router.push(`${chatBase}/${conversation.id}${conversation.created ? '?focus=1' : ''}`);
          } catch (chatError) { setError(chatError instanceof Error ? chatError.message : 'Không thể mở hội thoại.'); }
        }} className="min-h-9 rounded-md px-3 text-xs font-bold text-gray-600 hover:bg-gray-50">Nhắn tin</button>}
        {user && !post.isOwner && <ReportButton targetType="roommatePost" targetId={post._id} compact />}
        {ownerControls && <><button type="button" onClick={() => onEdit?.(post)} className="min-h-9 rounded-md px-3 text-xs font-bold text-gray-600 hover:bg-gray-50">Sửa</button>{post.status === 'looking' && <><button type="button" onClick={() => onClose?.(post, 'filled')} className="min-h-9 rounded-md px-3 text-xs font-bold text-gray-600 hover:bg-gray-50">Đã đủ người</button><button type="button" onClick={() => onClose?.(post, 'closed')} className="min-h-9 rounded-md px-3 text-xs font-bold text-gray-600 hover:bg-gray-50">Đóng bài</button></>}<button type="button" onClick={() => onDelete?.(post)} className="min-h-9 rounded-md px-3 text-xs font-bold text-red-700 hover:bg-red-50">Xóa</button></>}
      </div>

      {commentsOpen && <section className="mt-3 border-t border-gray-100 pt-2" aria-label="Bình luận bài ở ghép">
        {loadingComments ? <p className="py-3 text-xs text-gray-500">Đang tải bình luận...</p> : comments.length ? comments.map((comment) => <CommentItem key={comment._id} comment={comment} userId={user?.id} onReply={(target) => { setReplyTo(target); setCommentText(''); }} onChanged={() => void loadComments()} />) : <p className="py-3 text-xs text-gray-500">Chưa có bình luận.</p>}
        {replyTo && <div className="mb-2 flex items-center justify-between rounded-md bg-gray-50 px-3 py-2 text-[11px] text-gray-600"><span>Đang trả lời {replyTo.author?.name ?? 'bình luận'}</span><button type="button" onClick={() => setReplyTo(null)} className="font-bold text-vinrent">Hủy trả lời</button></div>}
        <form onSubmit={(event) => void submitComment(event)} className="mt-2 flex items-end gap-2"><label className="min-w-0 flex-1"><span className="sr-only">Viết bình luận</span><textarea value={commentText} onChange={(event) => setCommentText(event.target.value)} maxLength={1000} rows={2} disabled={closed} placeholder={closed ? 'Bài đã đóng, không nhận bình luận mới.' : 'Viết bình luận...'} className="w-full resize-y rounded-md border border-gray-200 px-3 py-2 text-xs outline-none focus:border-red-400 disabled:bg-gray-50" /></label><button type="submit" disabled={busyComment || !commentText.trim() || closed} className="min-h-9 rounded-md bg-vinrent px-3 text-xs font-bold text-white disabled:opacity-50">Gửi</button></form>
      </section>}
      {error && <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>}
    </div>
  </article>;
}