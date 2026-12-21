'use client';
import SearchableSelect from './SearchableSelect';
import options from './currency-options.json';
import type { SelectOption } from './SelectField';
export const currencyOptions = options;

/** Permite encontrar la moneda por código, por nombre o por símbolo. */
export function currencySearchText(option: SelectOption): string {
  return `${option.value} ${option.label} ${option.initials ?? ''}`;
}

export default function CurrencySelect({
  value,
  onChange,
  exclude = [],
  label = 'Moneda',
}: {
  value: string;
  onChange: (value: string) => void;
  exclude?: string[];
  label?: string;
}) {
  return (
    <SearchableSelect
      ariaLabel={label}
      selectedLabel={value}
      contentClassName="max-w-[calc(100vw-2rem)]"
      value={value}
      onValueChange={onChange}
      options={options.filter((o) => o.value === value || !exclude.includes(o.value))}
      placeholder="Selecciona una moneda"
      searchPlaceholder="Busca por código o nombre de la moneda"
      emptyMessage="No encontramos esa moneda. Prueba con el código, por ejemplo VES."
      getSearchText={currencySearchText}
    />
  );
}
