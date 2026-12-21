'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { DynamicIcon, iconNames, type IconName } from 'lucide-react/dynamic';

const PAGE_SIZE = 96;
const aliases: Record<string, string> = {
  brain: 'psicologia terapia mente cerebro salud mental',
  'heart-pulse': 'salud medico medicina corazon consulta',
  stethoscope: 'salud medico consulta doctor',
  scissors: 'belleza corte cabello barberia peluqueria',
  briefcase: 'consultoria trabajo negocio profesional',
  dumbbell: 'entrenamiento ejercicio gimnasio deporte',
  'graduation-cap': 'educacion clase curso estudio',
  sparkles: 'general especial premium brillo',
  'flower-2': 'bienestar spa masaje flor',
  baby: 'pediatria niños bebe',
  tooth: 'odontologia dental dentista',
  paw: 'veterinaria mascota animal',
  wrench: 'reparacion mantenimiento tecnico',
  car: 'automovil vehiculo taller',
  camera: 'fotografia foto video',
};

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

type Props = { value: string; onChange: (value: string) => void };

export function ServiceIconPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const rootRef = useRef<HTMLDivElement>(null);
  const validValue = iconNames.includes(value as IconName) ? (value as IconName) : 'sparkles';

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const results = useMemo(() => {
    const needle = normalize(query);
    if (!needle) return iconNames;
    return iconNames.filter((name) =>
      normalize(`${name.replaceAll('-', ' ')} ${aliases[name] ?? ''}`).includes(needle),
    );
  }, [query]);

  return (
    <div ref={rootRef} className="relative space-y-1.5">
      <label className="text-sm font-medium text-fg-label">Icono del servicio</label>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-14 w-full items-center justify-between rounded-2xl border border-border bg-surface px-4 py-3 text-left transition hover:border-accent"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <DynamicIcon name={validValue} className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-fg">
              {validValue.replaceAll('-', ' ')}
            </span>
            <span className="block text-xs text-muted">Explora toda la biblioteca Lucide</span>
          </span>
        </span>
        <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open ? (
        <div className="absolute inset-x-0 top-full z-30 mt-2 rounded-[24px] border border-border-soft bg-surface p-3 shadow-theme-card">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setVisible(PAGE_SIZE);
              }}
              placeholder="Buscar: psicología, salud, cabello..."
              className="w-full rounded-2xl border border-border-soft bg-surface-soft py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-accent"
            />
          </label>
          <p className="px-1 pt-2 text-xs text-muted">{results.length} iconos encontrados</p>
          <div className="mt-2 grid max-h-72 grid-cols-6 gap-2 overflow-y-auto pr-1 sm:grid-cols-8">
            {results.slice(0, visible).map((name) => {
              const selected = name === validValue;
              return (
                <button
                  key={name}
                  type="button"
                  title={name.replaceAll('-', ' ')}
                  aria-label={`Usar icono ${name}`}
                  onClick={() => {
                    onChange(name);
                    setOpen(false);
                  }}
                  className={`relative grid aspect-square place-items-center rounded-xl border transition hover:-translate-y-0.5 hover:border-accent hover:text-accent ${selected ? 'border-accent bg-accent-soft text-accent' : 'border-border-soft bg-surface text-fg-secondary'}`}
                >
                  <DynamicIcon name={name} className="h-5 w-5" />
                  {selected ? <Check className="absolute right-1 top-1 h-3 w-3" /> : null}
                </button>
              );
            })}
          </div>
          {results.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              No encontramos iconos con esas palabras.
            </p>
          ) : null}
          {visible < results.length ? (
            <button
              type="button"
              onClick={() => setVisible((count) => count + PAGE_SIZE)}
              className="mt-3 w-full rounded-xl border border-border-soft py-2 text-sm font-medium text-accent hover:bg-accent-soft"
            >
              Mostrar más
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
