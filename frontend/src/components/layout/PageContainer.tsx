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