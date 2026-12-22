'use client';
import { createContext, useCallback, useContext, useEffect, useState, useRef } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import type { Tenant } from '@/types/tenant.types';
import { useAuth } from './AuthContext';
import { apiFetch } from '@/modules/http/services/api';

type Access = {
  mode: 'FULL' | 'LIMITED' | 'DISABLED';
  status: string;
  can_configure: boolean;
  can_create_bookings: boolean;
  can_manage_existing_bookings: boolean;
};
const Context = createContext<{
  access: Access | null;
  tenant: Tenant | null;
  error: boolean;
  ready: boolean;
  refresh: () => Promise<void>;
}>({
  access: null,
  tenant: null,
  error: false,
  ready: false,
  refresh: async () => {},
});
export const useProductAccess = () => useContext(Context);
export const useCanConfigure = () => {
  const { user } = useAuth();
  const { access } = useProductAccess();
  return user?.role !== 'TENANT_ADMIN' || Boolean(access?.can_configure);
};

export function ProductAccessProvider({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuth();
  const pathname = usePathname();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    if (!token || user?.role !== 'TENANT_ADMIN') {
      setAccess(null);
      setTenant(null);
      setReady(true);
      return;
    }
    try {
      const [result, tenantResult] = await Promise.all([
        apiFetch<Access>('/billing/me/access', { token, method: 'GET' }),
        apiFetch<Tenant>('/tenant/me', { token, method: 'GET' }),
      ]);
      if (request !== generation.current) return;
      setAccess(result);
      setTenant(tenantResult);
      setError(false);
    } catch {
      if (request !== generation.current) return;
      setAccess(null);
      setError(true);
    } finally {
      if (request === generation.current) setReady(true);
    }
  }, [token, user?.role]);
  useEffect(() => {
    void refresh();
    const focus = () => void refresh();
    window.addEventListener('focus', focus);
    const interval = window.setInterval(focus, 60_000);
    return () => {
      generation.current += 1;
      window.removeEventListener('focus', focus);
      window.clearInterval(interval);
    };
  }, [refresh, pathname]);
  return (
    <Context.Provider value={{ access, tenant, error, ready, refresh }}>
      {children}
    </Context.Provider>
  );
}

export function ProductAccessBanner() {
  const { user } = useAuth();
  const { access, error, refresh } = useProductAccess();
  return (
    <>
      {user?.role === 'TENANT_ADMIN' && (error || access?.mode === 'LIMITED') && (
        <div
          role="status"
          className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          {error
            ? 'No pudimos comprobar el estado del plan. Las modificaciones de configuración están temporalmente deshabilitadas.'
            : 'Modo limitado: puedes consultar tus datos, gestionar citas existentes y mantener la seguridad de tu cuenta. Para recibir reservas nuevas o cambiar la configuración, regulariza el plan.'}
          <Link href="/billing" className="ml-2 font-semibold underline">
            Plan y facturación
          </Link>
          {error && (
            <button type="button" className="ml-3 underline" onClick={() => void refresh()}>
              Reintentar
            </button>
          )}
        </div>
      )}
    </>
  );
}
