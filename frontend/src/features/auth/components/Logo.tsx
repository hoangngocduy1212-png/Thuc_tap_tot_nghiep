import Link from 'next/link';

export function Logo() {
  return (
    <Link href="/" aria-label="Về trang chủ Vinrent" className="inline-flex items-baseline text-[26px] leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300">
      <span className="font-extrabold text-vinrent">Vin</span>
      <span className="font-normal text-ink">rent</span>
    </Link>
  );
}
