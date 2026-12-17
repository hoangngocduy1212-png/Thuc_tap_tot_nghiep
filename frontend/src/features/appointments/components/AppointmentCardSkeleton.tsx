export function AppointmentCardSkeleton({ compact = false }: { compact?: boolean }) {
  return <div aria-hidden="true" className={`grid animate-pulse gap-4 rounded-xl border border-gray-200 bg-white p-4 sm:grid-cols-[112px_minmax(0,1fr)] ${compact ? '' : 'sm:p-5'}`}>
    <div className="h-28 rounded-lg bg-gray-100 sm:h-24" />
    <div className="space-y-3">
      <div className="h-4 w-2/3 rounded bg-gray-100" />
      <div className="h-3 w-1/2 rounded bg-gray-100" />
      <div className="h-3 w-1/3 rounded bg-gray-100" />
      <div className="h-9 w-full rounded bg-gray-100 sm:w-2/3" />
    </div>
  </div>;
}