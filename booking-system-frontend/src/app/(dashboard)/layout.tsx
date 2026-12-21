import { ProductAccessProvider } from '@/context/ProductAccessContext';
import { ReactNode } from 'react';
import { AuthProvider } from '@/context/AuthContext';
import { TenantSettingsProvider } from '@/context/TenantSettingsContext';
import DashboardShell from '@/modules/layout/components/DashboardShell';
import { LocationProvider } from '@/context/LocationContext';

type DashboardLayoutProps = {
  children: ReactNode;
};

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  return (
    <AuthProvider>
      <TenantSettingsProvider>
        <ProductAccessProvider>
          <LocationProvider>
            <DashboardShell>{children}</DashboardShell>
          </LocationProvider>
        </ProductAccessProvider>
      </TenantSettingsProvider>
    </AuthProvider>
  );
}
