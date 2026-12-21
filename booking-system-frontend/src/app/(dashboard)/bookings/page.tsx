'use client';

import BookingsManagement from '@/modules/bookings/components/BookingsManagement';
import PlatformBookingsManagement from '@/modules/bookings/components/PlatformBookingsManagement';
import { useAuth } from '@/context/AuthContext';

export default function BookingsPage() {
  const { user } = useAuth();
  return user?.role === 'SUPER_ADMIN' ? <PlatformBookingsManagement /> : <BookingsManagement />;
}
