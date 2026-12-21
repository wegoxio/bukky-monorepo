import PublicBookingManageFlow from '@/modules/bookings/components/PublicBookingManageFlow';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Gestionar cita | Bukky',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

type PageProps = {
  params: Promise<{ token: string }>;
};

export default async function PublicBookingManagePage({ params }: PageProps) {
  const { token } = await params;
  return <PublicBookingManageFlow token={token} />;
}
