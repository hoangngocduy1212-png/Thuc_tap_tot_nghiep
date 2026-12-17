'use client';

import { useEffect, useState } from 'react';
import { getListingSlots } from '@/features/listings/api/listings.api';
import { formatAppointmentTime, hcmDateInputValue } from '@/lib/formatters';
import type { AppointmentItem } from '@/features/appointments/types';

interface Props {
  appointment: AppointmentItem;
  busy: boolean;
  onClose: () => void;
  onSubmit: (isoTime: string) => void;
}

function listingIdOf(appointment: AppointmentItem): string {
  return typeof appointment.listingId === 'string' ? appointment.listingId : appointment.listingId._id;
}

export function AppointmentProposalDialog({ appointment, busy, onClose, onSubmit }: Props) {
  const listingId = listingIdOf(appointment);
  const [date, setDate] = useState(hcmDateInputValue());
  const [slots, setSlots] = useState<Array<{ time: string; available: boolean }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    getListingSlots(listingId, date).then((result) => {
      if (active) setSlots(result);
    }).catch((error: unknown) => {
      if (active) setLoadError(error instanceof Error ? error.message : 'Không tải được khung giờ.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [date, listingId]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  return <div className="fixed inset-0 z-[1200] grid place-items-center bg-gray-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="appointment-proposal-title" className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-gray-200 bg-white p-5 shadow-2xl">
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-vinrent">Đề xuất lịch mới</p>
      <h2 id="appointment-proposal-title" className="mt-1 text-lg font-extrabold text-ink">Chọn ngày và khung giờ</h2>
      <p className="mt-2 text-sm text-gray-600">Giờ hiện tại: {formatAppointmentTime(appointment.time)} · Chọn khung 30 phút theo giờ TP. Hồ Chí Minh.</p>
      <label htmlFor="appointment-proposal-date" className="mt-5 block text-xs font-bold text-gray-700">Ngày hẹn</label>
      <input id="appointment-proposal-date" type="date" min={hcmDateInputValue()} value={date} onChange={(event) => { setDate(event.target.value); setSelected(''); }} className="mt-1 h-11 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100" />
      {loadError && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{loadError}</p>}
      {loading ? <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6">{Array.from({ length: 12 }, (_, index) => <span key={index} className="h-9 animate-pulse rounded-md bg-gray-100" />)}</div> : <div className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6">
        {slots.map((slot) => {
          const label = formatAppointmentTime(slot.time);
          const disabled = !slot.available;
          return <button key={slot.time} type="button" disabled={disabled} aria-pressed={selected === slot.time} onClick={() => setSelected(slot.time)} className={`h-10 rounded-md border text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 ${selected === slot.time ? 'border-vinrent bg-red-50 text-vinrent' : disabled ? 'cursor-not-allowed border-gray-100 bg-gray-50 text-gray-300' : 'border-gray-200 text-gray-700 hover:border-red-300 hover:text-vinrent'}`}>{label}</button>;
        })}
      </div>}
      {!loading && !loadError && slots.every((slot) => !slot.available) && <p className="mt-3 text-center text-xs text-gray-500">Ngày này không còn khung giờ trống.</p>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" disabled={busy} onClick={onClose} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-bold text-gray-700 hover:bg-gray-50">Đóng</button>
        <button type="button" disabled={!selected || busy || loading} onClick={() => onSubmit(selected)} className="h-10 rounded-lg bg-vinrent px-4 text-sm font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Đang gửi...' : 'Gửi đề xuất'}</button>
      </div>
    </section>
  </div>;
}