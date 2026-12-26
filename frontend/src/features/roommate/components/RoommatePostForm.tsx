'use client';

import { useState, type FormEvent } from 'react';
import Image from 'next/image';
import { uploadRoommateImage } from '../api/roommate.api';
import type { RoommateImage, RoommatePost, RoommatePostInput, RoommatePostingEligibility } from '../types';

type ActiveRoom = RoommatePostingEligibility['active'][number];

export function RoommatePostForm({ room, post, saving = false, error = '', onCancel, onSave }: {
  room: ActiveRoom | { title: string; area: string; address?: string; thumbnail?: string | null };
  post?: RoommatePost;
  saving?: boolean;
  error?: string;
  onCancel: () => void;
  onSave: (input: RoommatePostInput) => void;
}) {
  const [title, setTitle] = useState(post?.title ?? '');
  const [description, setDescription] = useState(post?.description ?? '');
  const [sharePrice, setSharePrice] = useState(post?.sharePrice ?? 0);
  const [slotsNeeded, setSlotsNeeded] = useState(post?.slotsNeeded ?? 1);
  const [requirements, setRequirements] = useState(post?.requirements ?? '');
  const [images, setImages] = useState<RoommateImage[]>(post?.images ?? []);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const selected = Array.from(files).slice(0, Math.max(0, 8 - images.length));
    if (selected.length === 0) return;
    setUploading(true);
    setUploadError('');
    try {
      const uploaded = await Promise.all(selected.map(uploadRoommateImage));
      setImages((current) => [...current, ...uploaded].slice(0, 8));
    } catch (uploadFailure) {
      setUploadError(uploadFailure instanceof Error ? uploadFailure.message : 'Không tải được ảnh.');
    } finally {
      setUploading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave({ title: title.trim(), description: description.trim(), images, sharePrice: Number(sharePrice), slotsNeeded: Number(slotsNeeded), requirements: requirements.trim() });
  }

  return <form onSubmit={submit} className="rounded-lg border border-gray-200 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4">
      <div><p className="text-[10px] font-bold uppercase tracking-[0.1em] text-vinrent">{post ? 'CẬP NHẬT BÀI' : 'BÀI ĐĂNG MỚI'}</p><h2 className="mt-1 text-lg font-extrabold text-ink">{post ? 'Sửa bài ở ghép' : 'Đăng bài ở ghép'}</h2></div>
      <button type="button" onClick={onCancel} className="min-h-9 rounded-md border border-gray-200 px-3 text-xs font-bold text-gray-600 hover:bg-gray-50">Hủy</button>
    </div>

    <div className="mt-4 rounded-md bg-gray-50 px-3 py-3">
      <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500">Phòng đang thuê</p>
      <p className="mt-1 text-sm font-bold text-gray-900">{room.title}</p>
      <p className="mt-1 text-xs text-gray-600">Khu vực: {room.area || 'Chưa xác định'}</p>
    </div>

    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <label className="sm:col-span-2"><span className="block text-xs font-bold text-gray-700">Tiêu đề</span><input required minLength={5} maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 h-11 w-full rounded-md border border-gray-200 px-3 text-sm outline-none focus:border-red-400" placeholder="Ví dụ: Tìm bạn ở ghép gần trường" /></label>
      <label className="sm:col-span-2"><span className="block text-xs font-bold text-gray-700">Mô tả</span><textarea maxLength={5000} rows={4} value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1 w-full resize-y rounded-md border border-gray-200 px-3 py-2 text-sm outline-none focus:border-red-400" placeholder="Chia sẻ thông tin về phòng và sinh hoạt chung" /></label>
      <label><span className="block text-xs font-bold text-gray-700">Tiền chia mỗi người (đ/tháng)</span><input required type="number" min={0} max={1_000_000_000} value={sharePrice} onChange={(event) => setSharePrice(Number(event.target.value))} className="mt-1 h-11 w-full rounded-md border border-gray-200 px-3 text-sm outline-none focus:border-red-400" /></label>
      <label><span className="block text-xs font-bold text-gray-700">Số người cần tìm</span><input required type="number" min={1} max={20} step={1} value={slotsNeeded} onChange={(event) => setSlotsNeeded(Number(event.target.value))} className="mt-1 h-11 w-full rounded-md border border-gray-200 px-3 text-sm outline-none focus:border-red-400" /></label>
      <label className="sm:col-span-2"><span className="block text-xs font-bold text-gray-700">Yêu cầu bạn ở ghép</span><textarea maxLength={2000} rows={3} value={requirements} onChange={(event) => setRequirements(event.target.value)} className="mt-1 w-full resize-y rounded-md border border-gray-200 px-3 py-2 text-sm outline-none focus:border-red-400" placeholder="Thói quen sinh hoạt, thời gian chuyển vào..." /></label>
    </div>

    <div className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold text-gray-700">Ảnh phòng <span className="font-normal text-gray-500">({images.length}/8)</span></p><label className="inline-flex min-h-9 cursor-pointer items-center rounded-md border border-gray-200 px-3 text-xs font-bold text-gray-700 hover:border-red-200 hover:text-vinrent">{uploading ? 'Đang tải ảnh...' : 'Thêm ảnh'}<input type="file" accept="image/*" multiple disabled={uploading || images.length >= 8} onChange={(event) => { void addFiles(event.target.files); event.currentTarget.value = ''; }} className="sr-only" /></label></div>
      {images.length > 0 && <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">{images.map((image, index) => <div key={image.publicId} className="relative aspect-[4/3] overflow-hidden rounded-md bg-gray-100"><Image src={image.url} alt={`Ảnh phòng ${index + 1}`} fill sizes="(max-width: 640px) 33vw, 180px" unoptimized className="object-cover" /><button type="button" aria-label={`Xóa ảnh ${index + 1}`} onClick={() => setImages((current) => current.filter((item) => item.publicId !== image.publicId))} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/65 text-sm text-white">×</button></div>)}</div>}
      {uploadError && <p role="alert" className="mt-2 text-xs text-red-700">{uploadError}</p>}
    </div>

    {error && <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs leading-5 text-red-800">{error}</p>}
    <div className="mt-5 flex flex-col-reverse gap-2 border-t border-gray-100 pt-4 sm:flex-row sm:justify-end"><button type="button" onClick={onCancel} className="min-h-10 rounded-md border border-gray-200 px-4 text-xs font-bold text-gray-700">Hủy</button><button type="submit" disabled={saving || uploading} className="min-h-10 rounded-md bg-vinrent px-5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50">{saving ? 'Đang lưu...' : post ? 'Lưu thay đổi' : 'Đăng bài'}</button></div>
  </form>;
}