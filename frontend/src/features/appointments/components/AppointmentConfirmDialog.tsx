'use client';

import { useEffect } from 'react';

export interface ConfirmationDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function AppointmentConfirmDialog({ title, description, confirmLabel, destructive = false, busy = false, onCancel, onConfirm }: ConfirmationDialogProps) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !busy) onCancel();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onCancel]);

  return <div className="fixed inset-0 z-[1200] grid place-items-center bg-gray-950/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="appointment-dialog-title" className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-5 shadow-2xl">
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-vinrent">Xác nhận thao tác</p>
      <h2 id="appointment-dialog-title" className="mt-1 text-lg font-extrabold text-ink">{title}</h2>
      <p className="mt-3 text-sm leading-6 text-gray-600">{description}</p>
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" disabled={busy} onClick={onCancel} className="h-10 rounded-lg border border-gray-200 px-4 text-sm font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50">Quay lại</button>
        <button type="button" disabled={busy} onClick={onConfirm} className={`h-10 rounded-lg px-4 text-sm font-bold text-white disabled:opacity-50 ${destructive ? 'bg-vinrent hover:bg-red-700' : 'bg-vinrent hover:bg-red-700'}`}>{busy ? 'Đang xử lý...' : confirmLabel}</button>
      </div>
    </section>
  </div>;
}