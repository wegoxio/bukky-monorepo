'use client';

import { ReactNode, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import DashboardNavbar from '@/modules/layout/components/DashboardNavbar';
import DashboardSidebar from '@/modules/layout/components/DashboardSidebar';
import OnboardingGuidePanel from '@/modules/onboarding/components/OnboardingGuidePanel';
import { getDashboardNavItems, isRoleAllowedPath } from '@/modules/layout/config/dashboard-nav';
import { ProductAccessBanner, useProductAccess } from '@/context/ProductAccessContext';
import Link from 'next/link';

type DashboardShellProps = {
  children: ReactNode;
};

export default function DashboardShell({ children }: DashboardShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, isAuthenticated, isLoading } = useAuth();
  const { tenant, error: accessError, refresh } = useProductAccess();
  const setupRequired =
    user?.role === 'TENANT_ADMIN' && Boolean(tenant?.setup_required && !tenant.setup_completed_at);
  const setupEscape = pathname.startsWith('/billing') || pathname.startsWith('/profile');
  useEffect(() => {
    if (setupRequired && pathname !== '/setup' && !setupEscape) router.replace('/setup');
  }, [setupRequired, pathname, setupEscape, router]);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace('/');
    }
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!isLoading && user && !isRoleAllowedPath(user.role, pathname)) {
      router.replace('/dashboard');
    }
  }, [isLoading, user, pathname, router]);

  if (isLoading) {
    return (
      <div
        className={`relative flex min-h-screen items-center justify-center ${pathname === '/setup' ? '' : 'bg-app'}`}
      >
        <p className="text-sm font-medium text-muted">Cargando panel...</p>
      </div>
    );
  }

  if (!isAuthenticated) return null;
  if (!user) return null;
  if (!isRoleAllowedPath(user.role, pathname)) return null;
  if (pathname === '/setup') return <main>{children}</main>;
  if (user.role === 'TENANT_ADMIN' && !tenant && !setupEscape)
    return (
      <main className="p-8">
        <p>
          {accessError ? 'No pudimos comprobar tu configuración.' : 'Recuperando tu configuración…'}
        </p>
        {accessError && (
          <button className="underline" onClick={() => void refresh()}>
            Reintentar
          </button>
        )}
      </main>
    );
  if (setupRequired && !setupEscape) return null;
  if (setupRequired)
    return (
      <main className="min-h-screen bg-app p-4">
        <Link className="mb-4 inline-block underline" href="/setup">
          Volver a la configuración guiada
        </Link>
        <ProductAccessBanner />
        {children}
      </main>
    );

  const navItems = getDashboardNavItems(user.role);

  return (
    <div className="min-h-screen bg-app">
      <div className="mx-auto flex h-screen max-w-full overflow-hidden bg-shell shadow-theme-shell">
        <DashboardSidebar
          items={navItems}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        <div className="relative flex min-w-0 flex-1 flex-col p-3">
          <DashboardNavbar onMenuClick={() => setSidebarOpen(true)} />
          <main className="mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
            <ProductAccessBanner />
            {children}
          </main>
        </div>
      </div>
      <OnboardingGuidePanel />
    </div>
  );
}
