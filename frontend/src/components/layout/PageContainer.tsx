import type { ReactNode } from 'react';

export function PageContainer({ children, className = 'mx-auto max-w-[1320px] px-5 py-8' }: { children: ReactNode; className?: string }) {
	return <main className={className}>{children}</main>;
}

export function PageHeader({ title, action, subtitle }: { title: string; action?: ReactNode; subtitle?: ReactNode }) {
	return <header className="mb-6">
		<div className="flex items-end justify-between gap-4">
			<div>
				<p className="text-[11px] font-bold uppercase tracking-[0.1em] text-vinrent">TÀI KHOẢN NGƯỜI THUÊ</p>
				<h1 className="mt-1 text-[26px] font-extrabold text-ink">{title}</h1>
			</div>
			{action}
		</div>
		{subtitle && <div className="mt-2 text-xs text-gray-500">{subtitle}</div>}
	</header>;
}

export function AccountPageHeader({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle?: ReactNode; action?: ReactNode }) {
	return <header className="mb-5 border-b border-gray-200 pb-5 sm:mb-6">
		<p className="text-[10px] font-bold uppercase tracking-[0.12em] text-vinrent sm:text-[11px]">{eyebrow}</p>
		<div className="mt-1 flex items-end justify-between gap-4">
			<div>
				<h1 className="text-[26px] font-extrabold text-ink">{title}</h1>
				{subtitle && <div className="mt-2 text-xs text-gray-500">{subtitle}</div>}
			</div>
			{action}
		</div>
	</header>;
}

export function PillTabs<T extends string>({ tabs, value, onChange, ariaLabel }: { tabs: Array<{ id: T; label: string; count: number }>; value: T; onChange: (value: T) => void; ariaLabel: string }) {
	return <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label={ariaLabel}>
		{tabs.map((tab) => <button key={tab.id} type="button" role="tab" aria-selected={value === tab.id} onClick={() => onChange(tab.id)} className={`inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full px-3 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 ${value === tab.id ? 'bg-red-50 text-vinrent' : 'text-gray-500 hover:bg-gray-50 hover:text-gray-800'}`}>
			{tab.label}<span className={`grid min-w-5 place-items-center rounded-full px-1.5 py-0.5 text-[10px] ${value === tab.id ? 'bg-white text-vinrent' : 'bg-gray-100 text-gray-500'}`}>{tab.count}</span>
		</button>)}
	</div>;
}

export function AccountEmptyState({ title, dashed = false }: { title: string; dashed?: boolean }) {
	return <section className={`rounded-xl ${dashed ? 'border border-dashed border-gray-300' : 'border border-gray-200'} bg-white px-5 py-8 text-center text-[13px] text-gray-500 sm:py-12`}>
		<p className={dashed ? 'font-bold text-gray-800' : ''}>{title}</p>
	</section>;
}