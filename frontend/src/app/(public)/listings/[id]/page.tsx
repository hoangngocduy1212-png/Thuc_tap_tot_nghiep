import type { Metadata } from 'next';
import { ListingDetail } from '@/features/listings/components/ListingDetail';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  try {
    const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
    const response = await fetch(`${baseUrl}/listings/${id}`, { cache: 'no-store' });
    if (!response.ok) return { title: 'Không tìm thấy tin đăng | Vinrent', description: 'Tin đăng không còn hiển thị trên Vinrent.' };
    const payload = await response.json();
    const listing = payload?.data?.listing;
    if (!listing) return { title: 'Không tìm thấy tin đăng | Vinrent' };
    const price = typeof listing.price === 'number' ? `${listing.price.toLocaleString('vi-VN')} đ/tháng` : 'Giá liên hệ';
    const area = listing.address ? ` - ${listing.address}` : '';
    return {
      title: `${listing.title} | Vinrent`,
      description: `${price}${area}`,
      openGraph: { title: listing.title, description: `${price}${area}`, images: listing.thumbnail ? [listing.thumbnail] : [] },
    };
  } catch {
    return { title: 'Tin đăng | Vinrent', description: 'Khám phá phòng trọ trên Vinrent.' };
  }
}

export default async function ListingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ListingDetail id={id} />;
}
