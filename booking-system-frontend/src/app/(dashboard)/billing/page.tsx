'use client';

import BillingManagement from '@/modules/billing/components/BillingManagement';
import PlanCatalogManagement from '@/modules/billing/components/PlanCatalogManagement';
import CouponManagement from '@/modules/billing/components/CouponManagement';
import ApiKeyManagement from '@/modules/billing/components/ApiKeyManagement';
import { useAuth } from '@/context/AuthContext';
import { useSearchParams } from 'next/navigation';

export default function BillingPage() {
  const params = useSearchParams();
  const { user } = useAuth();
  const tenantId = params.get('tenant_id') ?? undefined;
  if (user?.role === 'SUPER_ADMIN' && !tenantId)
    return (
      <div className="space-y-6">
        <PlanCatalogManagement />
        <CouponManagement />
        <ApiKeyManagement />
      </div>
    );
  return <BillingManagement tenantId={tenantId} />;
}
