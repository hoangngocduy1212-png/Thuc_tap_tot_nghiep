'use client';

import { useState } from 'react';
import { createReport, type ReportPayload } from '@/features/reports/api/reports.api';

const reasons: Array<{ value: ReportPayload['reason']; label: string }> = [
	{ value: 'fake', label: 'Thông tin không đúng' },
	{ value: 'wrong_price', label: 'Giá không chính xác' },
	{ value: 'scam', label: 'Có dấu hiệu lừa đảo' },
	{ value: 'offensive', label: 'Nội dung không phù hợp' },
	{ value: 'spam', label: 'Spam hoặc trùng lặp' },
];

export function ReportButton({ targetType, targetId, compact = false }: { targetType: ReportPayload['targetType']; targetId: string; compact?: boolean }) {
	const [open, setOpen] = useState(false);
	const [reason, setReason] = useState<ReportPayload['reason']>('fake');
	const [note, setNote] = useState('');
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState('');

	async function submit() {
		setBusy(true);
		setMessage('');
		try {
			await createReport({ targetType, targetId, reason, ...(note.trim() ? { note: note.trim() } : {}) });
			setMessage('Đã gửi báo cáo. Cảm ơn bạn đã thông tin.');
			setOpen(false);
		} catch (error) {
			setMessage(error instanceof Error ? error.message : 'Không thể gửi báo cáo.');
		} finally {
			setBusy(false);
		}
	}

	return <>
		<button type="button" onClick={() => setOpen(true)} className={`${compact ? 'min-h-8 px-2' : 'min-h-9 px-3'} rounded-md text-xs font-semibold text-gray-500 hover:bg-gray-100 hover:text-gray-800`}>Báo cáo</button>
		{message && !open && <span role="status" className="text-xs text-gray-600">{message}</span>}
		{open && <div className="fixed inset-0 z-[1200] grid place-items-center bg-black/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
			<section role="dialog" aria-modal="true" aria-labelledby="report-title" className="w-full max-w-md rounded-lg border border-gray-200 bg-white p-5 shadow-xl">
				<div className="flex items-start justify-between gap-3"><h2 id="report-title" className="text-base font-extrabold text-ink">Báo cáo vi phạm</h2><button type="button" aria-label="Đóng" onClick={() => setOpen(false)} className="grid h-8 w-8 place-items-center rounded-md text-lg text-gray-500 hover:bg-gray-100">×</button></div>
				<label className="mt-4 block text-xs font-bold text-gray-700">Lý do<select value={reason} onChange={(event) => setReason(event.target.value as ReportPayload['reason'])} className="mt-1 h-10 w-full rounded-md border border-gray-200 bg-white px-3 text-sm font-medium outline-none focus:border-red-400">{reasons.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
				<label className="mt-3 block text-xs font-bold text-gray-700">Ghi chú (không bắt buộc)<textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={3} className="mt-1 w-full resize-y rounded-md border border-gray-200 px-3 py-2 text-sm font-normal outline-none focus:border-red-400" /></label>
				{message && <p role="alert" className="mt-3 text-xs text-red-700">{message}</p>}
				<div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setOpen(false)} className="min-h-10 rounded-md border border-gray-200 px-4 text-xs font-bold text-gray-700">Hủy</button><button type="button" onClick={() => void submit()} disabled={busy} className="min-h-10 rounded-md bg-vinrent px-4 text-xs font-bold text-white disabled:opacity-50">{busy ? 'Đang gửi...' : 'Gửi báo cáo'}</button></div>
			</section>
		</div>}
	</>;
}
