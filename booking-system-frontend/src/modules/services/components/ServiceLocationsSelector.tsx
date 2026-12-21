'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, MapPin } from 'lucide-react';
import type { Location } from '@/types/location.types';

type Props = { locations: Location[]; selectedIds: string[]; onToggle: (id: string) => void };

export function ServiceLocationsSelector({ locations, selectedIds, onToggle }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const selected = useMemo(
    () => locations.filter((item) => selectedIds.includes(item.id)),
    [locations, selectedIds],
  );
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) =>
      !ref.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={ref} className="relative space-y-1.5">
      <div className="flex justify-between gap-2">
        <label className="text-sm font-medium text-fg-label">Sucursales donde se ofrece</label>
        <span className="text-xs text-muted">{selected.length} seleccionadas</span>
      </div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-14 w-full items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3 text-left transition hover:border-accent"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent-soft text-accent">
            <Building2 className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">
              {selected.length
                ? selected.map((item) => item.name).join(', ')
                : 'Seleccionar sucursales'}
            </span>
            <span className="block text-xs text-muted">
              Define dónde podrá reservarse este servicio
            </span>
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? (
        <div className="absolute inset-x-0 top-full z-20 mt-2 max-h-72 space-y-2 overflow-y-auto rounded-[24px] border border-border-soft bg-surface p-3 shadow-theme-card">
          {locations.map((location) => {
            const checked = selectedIds.includes(location.id);
            return (
              <button
                key={location.id}
                type="button"
                onClick={() => onToggle(location.id)}
                className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition ${checked ? 'border-accent bg-accent-soft' : 'border-border-soft hover:border-accent'}`}
              >
                <MapPin className="h-4 w-4 shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-medium">
                    {location.name}
                    {location.is_primary ? (
                      <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] text-accent">
                        Principal
                      </span>
                    ) : null}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {location.address_line || 'Dirección pendiente'}
                  </span>
                </span>
                <span
                  className={`grid h-6 w-6 place-items-center rounded-full border ${checked ? 'border-accent bg-accent text-accent-text' : 'border-border-soft'}`}
                >
                  <Check className={`h-3.5 w-3.5 ${checked ? '' : 'opacity-0'}`} />
                </span>
              </button>
            );
          })}
          {locations.length === 0 ? (
            <p className="p-4 text-center text-sm text-muted">
              Crea una sucursal activa antes de publicar servicios.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
