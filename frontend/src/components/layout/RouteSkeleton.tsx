export function RouteSkeleton({ cards = 3 }: { cards?: number }) {
  return <div className="mx-auto w-full max-w-[1320px] px-4 pb-14 pt-7 sm:px-6 sm:pt-9" aria-busy="true" aria-label="Đang tải trang">
    <div className="mb-6 h-16 animate-pulse rounded-lg bg-gray-100" />
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: cards }).map((_, index) => <div key={index} className="h-36 animate-pulse rounded-xl border border-gray-100 bg-gray-50" />)}
    </div>
  </div>;
}
