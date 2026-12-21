'use client';
import { X } from 'lucide-react';
import SearchableSelect from './SearchableSelect';
import options from './currency-options.json';
import { currencySearchText } from './CurrencySelect';
export default function CurrencyMultiSelect({
  value,
  onChange,
}: {
  value: string[];
  onChange: (value: string[]) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {value.map((code) => (
          <span
            key={code}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface-soft px-3 py-2 text-sm"
          >
            <span className="text-muted">{options.find((o) => o.value === code)?.initials}</span>
            <strong>{code}</strong>
            <button
              type="button"
              disabled={value.length <= 1}
              aria-label={'Quitar ' + code}
              className="rounded p-1 disabled:opacity-30"
              onClick={() => onChange(value.filter((v) => v !== code))}
            >
              <X size={14} />
            </button>
          </span>
        ))}
      </div>
      <SearchableSelect
        ariaLabel="Añadir moneda"
        value=""
        disabled={value.length >= 12}
        onValueChange={(code) => onChange([...value, code])}
        placeholder="Añadir moneda"
        searchPlaceholder="Busca por código o nombre de la moneda"
        emptyMessage="No encontramos esa moneda. Prueba con el código, por ejemplo VES."
        options={options.filter((o) => !value.includes(o.value))}
        getSearchText={currencySearchText}
        showVisual={false}
      />
      <p className="text-xs text-muted">
        Conserva al menos una moneda. Los precios se definen en cada servicio.
      </p>
    </div>
  );
}
