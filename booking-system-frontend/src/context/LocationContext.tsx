'use client';
import { useAuth } from '@/context/AuthContext';
import { locationsService } from '@/modules/locations/services/locations.service';
import type { Location } from '@/types/location.types';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
type Value = {
  locations: Location[];
  selectedLocationId: string;
  selectedLocation: Location | null;
  setSelectedLocationId: (id: string) => void;
  refresh: () => Promise<void>;
  loading: boolean;
};
const Context = createContext<Value | undefined>(undefined);
export function LocationProvider({ children }: { children: React.ReactNode }) {
  const { token, user } = useAuth();
  const [locations, setLocations] = useState<Location[]>([]),
    [selectedLocationId, setSelected] = useState<string | null>(null),
    [loading, setLoading] = useState(false);
  const refresh = useCallback(async () => {
    if (!token || user?.role !== 'TENANT_ADMIN') {
      setLocations([]);
      return;
    }
    setLoading(true);
    try {
      const data = await locationsService.list(token);
      setLocations(data);
      setSelected((current) => {
        if (current === '') return '';
        if (current && data.some((location) => location.id === current && location.is_active)) {
          return current;
        }
        const primary = data.find((location) => location.is_primary && location.is_active);
        return primary?.id ?? data.find((location) => location.is_active)?.id ?? '';
      });
    } finally {
      setLoading(false);
    }
  }, [token, user?.role]);
  useEffect(() => void refresh(), [refresh]);
  const setSelectedLocationId = (id: string) => setSelected(id);
  const value = useMemo(
    () => ({
      locations,
      selectedLocationId: selectedLocationId ?? '',
      selectedLocation: locations.find((x) => x.id === selectedLocationId) ?? null,
      setSelectedLocationId,
      refresh,
      loading,
    }),
    [locations, selectedLocationId, loading, refresh],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useLocation() {
  const value = useContext(Context);
  if (!value) throw new Error('useLocation requiere LocationProvider');
  return value;
}
