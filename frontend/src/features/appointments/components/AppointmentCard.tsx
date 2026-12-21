'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { openAppointmentConversation, openLandlordConversation } from '@/features/chat/api/chat.api';
import { getListingReviewEligibility } from '@/features/listings/api/listings.api';
import { formatAppointmentDateTime, formatVnd } from '@/lib/formatters';
import type { AppointmentAction } from '@/features/appointments/api/appointments.api';
import type { AppointmentItem, AppointmentRole, AppointmentStatus } from '@/features/appointments/types';
import { AppointmentConfirmDialog } from './AppointmentConfirmDialog';
import { AppointmentProposalDialog } from './AppointmentProposalDialog';
import { AppointmentStatusBadge } from './AppointmentStatusBadge';
import { ResponseCountdown } from './ResponseCountdown';

interface Props {
  appointment: AppointmentItem;
  role: AppointmentRole;
  now: number;
  busy: boolean;
  highlighted: boolean;
  onAction: (id: string, action: AppointmentAction, payload?: { proposedTime: string }) => Promise<boolean>;
  onError: (message: string) => void;
}

function listingOf(appointment: AppointmentItem) {
  return typeof appointment.listingId === 'string' ? null : appointment.listingId;
}

function personName(appointment: AppointmentItem, role: AppointmentRole): string {
  const person = role === 'landlord' ? appointment.renterId : appointment.landlordId;
  return typeof person === 'string' ? (role === 'landlord' ? 'Người thuê' : 'Chủ trọ') : person.name || (role === 'landlord' ? 'Người thuê' : 'Chủ trọ');
}

function localStatus(appointment: AppointmentItem, now: number): AppointmentStatus {
  if ((appointment.status === 'pending' || appointment.status === 'counter') && appointment.respondBy && new Date(appointment.respondBy).getTime() <= now) return 'expired';
  return appointment.status;
}

function ActionButton({ children, primary = false, disabled = false, onClick, label }: { children: React.ReactNode; primary?: boolean; disabled?: boolean; onClick: () => void; label: string }) {
  return <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={`min-h-10 rounded-lg px-3.5 py-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:cursor-not-allowed disabled:opacity-50 ${primary ? 'bg-vinrent text-white hover:bg-red-700' : 'border border-gray-200 bg-white text-gray-700 hover:border-red-200 hover:text-vinrent'}`}>{children}</button>;
}

export function AppointmentCard({ appointment, role, now, busy, highlighted, onAction, onError }: Props) {
  const listing = listingOf(appointment);
  const listingId = listing?._id ?? (typeof appointment.listingId === 'string' ? appointment.listingId : '');
  const status = localStatus(appointment, now);
  const [dialog, setDialog] = useState<'cancel' | 'reject' | 'noshow' | null>(null);
  const [proposalOpen, setProposalOpen] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [hasReview, setHasReview] = useState<boolean | null>(null);
  const pastAppointment = new Date(appointment.time).getTime() <= now;
  const remainingMs = appointment.respondBy ? new Date(appointment.respondBy).getTime() - now : Number.POSITIVE_INFINITY;
  const nearAppointment = new Date(appointment.time).getTime() - now < 2 * 60 * 60_000;
  const canCancel = ['pending', 'counter', 'confirmed'].includes(appointment.status) && status !== 'expired' && !pastAppointment;
  const canBrowseListing = listing?.status === 'approved' && !listing.deletedAt;
  const canBookAgain = ['rejected', 'expired', 'cancelled'].includes(status) && canBrowseListing;
  const eventTime = appointment.status === 'counter' && appointment.proposedTime ? appointment.proposedTime : appointment.time;
  const displayName = personName(appointment, role);

  useEffect(() => {
    if (role !== 'renter' || appointment.status !== 'completed' || !listingId) return;
    let active = true;
    getListingReviewEligibility(listingId).then((result) => {
      if (active) setHasReview(Boolean(result.review));
    }).catch(() => { if (active) setHasReview(false); });
    return () => { active = false; };
  }, [appointment.status, listingId, role]);

  const closeDialog = useCallback(() => setDialog(null), []);
  const confirmDialog = useMemo(() => {
    if (!dialog) return null;
    const config = {
      cancel: {
        title: 'Hủy lịch hẹn?',
        description: nearAppointment ? 'Hủy sát giờ sẽ được ghi nhận để thống kê. Bạn có chắc muốn hủy lịch này không?' : 'Lịch hẹn sẽ được hủy và bên còn lại sẽ nhận thông báo.',
        confirmLabel: 'Xác nhận hủy',
        action: 'cancel' as const,
      },
      reject: {
        title: 'Từ chối lịch hẹn?',
        description: 'Người thuê sẽ nhận thông báo lịch hẹn bị từ chối.',
        confirmLabel: 'Từ chối lịch',
        action: 'reject' as const,
      },
      noshow: {
        title: 'Xác nhận người thuê không đến?',
        description: 'Thao tác này sẽ chốt lịch là Không đến và không thể hoàn tác.',
        confirmLabel: 'Ghi nhận không đến',
        action: 'noshow' as const,
      },
    }[dialog];
    return <AppointmentConfirmDialog
      title={config.title}
      description={config.description}
      confirmLabel={config.confirmLabel}
      destructive
      busy={busy}
      onCancel={closeDialog}
      onConfirm={() => { void onAction(appointment._id, config.action).then((success) => { if (success) closeDialog(); }); }}
    />;
  }, [appointment._id, busy, closeDialog, dialog, nearAppointment, onAction]);

  async function messageOtherParty() {
    if (!listingId || chatBusy) return;
    setChatBusy(true);
    try {
      const conversation = role === 'renter'
        ? await openLandlordConversation(listingId)
        : await openAppointmentConversation(appointment._id);
      const base = role === 'landlord' ? '/landlord/chat' : '/me/chat';
      window.location.assign(`${base}/${encodeURIComponent(conversation.id)}${conversation.created ? '?focus=1' : ''}`);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Không thể mở hội thoại.');
    } finally {
      setChatBusy(false);
    }
  }

  const image = listing?.images?.[0]?.url ?? 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=800&q=80';
  const coordinates = listing?.location?.coordinates;
  const mapUrl = coordinates ? `https://www.google.com/maps/search/?api=1&query=${coordinates[1]},${coordinates[0]}` : listingId ? `/listings/${listingId}#map` : '';

  return <article id={`appointment-${appointment._id}`} className={`rounded-xl border bg-white p-4 transition ${role === 'renter' ? '' : 'shadow-[0_4px_18px_rgba(15,23,42,.04)] sm:p-5'} ${highlighted ? 'border-amber-400 ring-2 ring-amber-200' : 'border-gray-200'}`}>
    <div className="grid gap-4 sm:grid-cols-[112px_minmax(0,1fr)]">
      {listingId && canBrowseListing ? <Link href={`/listings/${listingId}`} aria-label={`Mở tin ${listing?.title ?? 'phòng trọ'}`} className="block h-28 overflow-hidden rounded-lg bg-gray-100 sm:h-24">
        <Image src={image} alt={listing?.title ?? 'Ảnh phòng trọ'} className="h-full w-full object-cover" width={112} height={112} />
      </Link> : <div className="h-28 overflow-hidden rounded-lg bg-gray-100 sm:h-24"><Image src={image} alt="Ảnh phòng trọ" className="h-full w-full object-cover" width={112} height={112} /></div>}
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {role === 'landlord' && <div className="mb-1 flex items-center gap-2"><span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-red-50 text-xs font-extrabold text-vinrent">{displayName.trim().charAt(0).toUpperCase()}</span><span className="truncate text-xs font-bold text-gray-700">{displayName}</span></div>}
            {listingId && canBrowseListing ? <Link href={`/listings/${listingId}`} className={`line-clamp-2 leading-5 text-ink hover:text-vinrent ${role === 'renter' ? 'text-[14px] font-bold' : 'text-sm font-extrabold'}`}>{listing?.title ?? 'Tin đăng'}</Link> : <h2 className={`line-clamp-2 leading-5 text-ink ${role === 'renter' ? 'text-[14px] font-bold' : 'text-sm font-extrabold'}`}>{listing?.title ?? 'Tin đăng không còn hiển thị'}</h2>}
            <p className="mt-1 line-clamp-1 text-xs text-gray-500">{listing?.address ?? 'Địa chỉ chưa cập nhật'}</p>
            <p className={`mt-1 font-extrabold text-vinrent ${role === 'renter' ? 'text-[15px]' : 'text-sm'}`}>{formatVnd(listing?.price)}<span className="ml-1 text-[11px] font-medium text-gray-500">/ tháng</span></p>
          </div>
          <AppointmentStatusBadge status={status} />
        </div>
        <p className="mt-3 text-sm font-bold text-gray-900">{formatAppointmentDateTime(eventTime)}</p>
        {appointment.status === 'counter' && appointment.proposedTime && <p className="mt-2 text-xs leading-5 text-gray-600">Giờ ban đầu: <s>{formatAppointmentDateTime(appointment.time)}</s><br />Giờ đề xuất: <strong className="text-gray-900">{formatAppointmentDateTime(appointment.proposedTime)}</strong></p>}
        {appointment.note && <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-gray-600">Ghi chú: {appointment.note}</p>}
        {(appointment.status === 'pending' || appointment.status === 'counter') && appointment.respondBy && status !== 'expired' && <div className="mt-3"><ResponseCountdown deadline={appointment.respondBy} /></div>}
        {role === 'landlord' && appointment.status === 'counter' && status !== 'expired' && <p className="mt-2 text-xs font-semibold text-gray-600">Đang chờ người thuê trả lời</p>}
        {role === 'landlord' && appointment.status === 'confirmed' && pastAppointment && <p className="mt-2 text-xs font-semibold text-amber-800">Sau 48 giờ không ai thao tác, lịch sẽ chuyển Không xác nhận.</p>}
        {highlighted && <p className="mt-2 text-xs font-bold text-amber-800">Lịch hẹn được mở từ thông báo</p>}
      </div>
    </div>

    <div className="mt-4 flex flex-wrap gap-2 border-t border-gray-100 pt-4">
      {role === 'renter' && appointment.status === 'pending' && canCancel && <ActionButton label="Hủy lịch hẹn" disabled={busy} onClick={() => setDialog('cancel')}>Hủy lịch</ActionButton>}
      {role === 'renter' && appointment.status === 'counter' && status !== 'expired' && <>
        <ActionButton primary label="Đồng ý giờ hẹn mới" disabled={busy || remainingMs <= 0} onClick={() => void onAction(appointment._id, 'accept-counter')}>Đồng ý giờ mới</ActionButton>
        {canCancel && <ActionButton label="Hủy lịch hẹn" disabled={busy} onClick={() => setDialog('cancel')}>Hủy lịch</ActionButton>}
      </>}
      {role === 'renter' && appointment.status === 'confirmed' && <>
        {canCancel && <ActionButton label="Hủy lịch hẹn" disabled={busy} onClick={() => setDialog('cancel')}>Hủy lịch</ActionButton>}
        {mapUrl && <a aria-label="Chỉ đường đến phòng trọ" href={mapUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-lg border border-gray-200 px-3.5 py-2 text-xs font-bold text-gray-700 hover:border-red-200 hover:text-vinrent">Chỉ đường</a>}
        <ActionButton label="Nhắn tin chủ trọ" disabled={chatBusy} onClick={() => void messageOtherParty()}>{chatBusy ? 'Đang mở...' : 'Nhắn tin chủ trọ'}</ActionButton>
        {pastAppointment && <ActionButton primary label="Tôi đã đến" disabled={busy} onClick={() => void onAction(appointment._id, 'arrived')}>Tôi đã đến</ActionButton>}
      </>}
      {role === 'renter' && appointment.status === 'completed' && listingId && <Link href={`/listings/${listingId}#reviews`} className="inline-flex min-h-10 items-center rounded-lg bg-vinrent px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700">{hasReview ? 'Sửa đánh giá' : 'Viết đánh giá'}</Link>}
      {role === 'renter' && (appointment.status === 'noshow' || appointment.status === 'unconfirmed') && <>
        <p className="basis-full text-xs leading-5 text-gray-600">{appointment.status === 'noshow' ? 'Lịch đã được chủ trọ ghi nhận là bạn không đến.' : 'Lịch chưa được hai bên chốt kết quả trong thời hạn.'}</p>
        <Link href="/me/chat" className="inline-flex min-h-10 items-center rounded-lg border border-gray-200 px-3.5 py-2 text-xs font-bold text-gray-700 hover:border-red-200 hover:text-vinrent">Liên hệ CSKH</Link>
      </>}
      {role === 'renter' && canBookAgain && listingId && <Link href={`/listings/${listingId}`} className="inline-flex min-h-10 items-center rounded-lg bg-vinrent px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700">Đặt lại</Link>}

      {role === 'landlord' && appointment.status === 'pending' && status !== 'expired' && <>
        <ActionButton primary label="Xác nhận lịch hẹn" disabled={busy} onClick={() => void onAction(appointment._id, 'confirm')}>Xác nhận</ActionButton>
        <ActionButton label="Từ chối lịch hẹn" disabled={busy} onClick={() => setDialog('reject')}>Từ chối</ActionButton>
        <ActionButton label="Đề xuất giờ khác" disabled={busy} onClick={() => setProposalOpen(true)}>Đề xuất giờ khác</ActionButton>
      </>}
      {role === 'landlord' && appointment.status === 'confirmed' && <>
        {canCancel && <ActionButton label="Hủy lịch hẹn" disabled={busy} onClick={() => setDialog('cancel')}>Hủy lịch</ActionButton>}
        <ActionButton label="Nhắn tin người thuê" onClick={() => void messageOtherParty()}>Nhắn tin người thuê</ActionButton>
        {pastAppointment && <>
          <ActionButton primary label="Đánh dấu hoàn thành" disabled={busy} onClick={() => void onAction(appointment._id, 'complete')}>Hoàn thành</ActionButton>
          <ActionButton label="Đánh dấu người thuê không đến" disabled={busy} onClick={() => setDialog('noshow')}>Không đến</ActionButton>
        </>}
      </>}
    </div>
    {confirmDialog}
    {proposalOpen && <AppointmentProposalDialog appointment={appointment} busy={busy} onClose={() => setProposalOpen(false)} onSubmit={(proposedTime) => { void onAction(appointment._id, 'counter', { proposedTime }).then((success) => { if (success) setProposalOpen(false); }); }} />}
    {status === 'expired' && appointment.status !== 'expired' && <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">Hạn phản hồi đã qua. Đang chờ hệ thống cập nhật trạng thái lịch hẹn.</p>}
    {status === 'rejected' && <p className="mt-3 text-xs text-gray-500">Chủ trọ đã từ chối yêu cầu này.</p>}
    {status === 'expired' && appointment.status === 'expired' && <p className="mt-3 text-xs text-gray-500">Lịch đã hết thời gian phản hồi.</p>}
    {status === 'cancelled' && <p className="mt-3 text-xs text-gray-500">Lịch hẹn đã được hủy.</p>}
  </article>;
}