'use client';

import { Building2, ChevronDown, Menu } from 'lucide-react';
import { useLocation } from '@/context/LocationContext';
import { useAuth } from '@/context/AuthContext';

export default function DashboardNavbar({ onMenuClick }: { onMenuClick: () => void }) {
  const { user } = useAuth();
  const { locations, selectedLocationId, setSelectedLocationId, loading } = useLocation();
  return (
    <header className="flex min-h-10 items-center justify-between gap-3">
      <button
        type="button"
        aria-label="Abrir navegación lateral"
        onClick={onMenuClick}
        className="grid h-9 w-9 place-items-center rounded-xl border border-icon-button-border bg-icon-button text-icon-button-text transition-colors hover:bg-icon-button-hover lg:hidden"
      >
        <Menu className="h-4 w-4" />
      </button>
      {user?.role === 'TENANT_ADMIN' && locations.length > 1 ? (
        <label className="relative ml-auto flex items-center rounded-2xl border border-border bg-surface px-3 shadow-sm transition focus-within:border-accent">
          <Building2 className="h-4 w-4 text-accent" />
          <select
            aria-label="Filtrar operación por sucursal"
            disabled={loading}
            value={selectedLocationId}
            onChange={(event) => setSelectedLocationId(event.target.value)}
            className="h-10 min-w-52 appearance-none bg-transparent px-3 pr-7 text-sm font-medium text-fg outline-none"
          >
            <option value="">Todas las sucursales</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
                {location.is_primary ? ' · Principal' : ''}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-muted" />
        </label>
      ) : null}
    </header>
  );
}
