import TenantAdminsManagement from '@/modules/tenant-admins/components/TenantAdminsManagement';
import { Suspense } from 'react';

export default function UsersModulePage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-3xl border border-border bg-surface p-8 text-sm text-muted">
          Cargando administradores…
        </div>
      }
    >
      <TenantAdminsManagement />
    </Suspense>
  );
}
