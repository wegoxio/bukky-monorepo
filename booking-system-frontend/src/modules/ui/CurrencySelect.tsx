'use client';
import SelectField from './SelectField';
import options from './currency-options.json';
export const currencyOptions = options;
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
    <SelectField
      ariaLabel={label}
      selectedLabel={value}
      contentClassName="max-w-[calc(100vw-2rem)]"
      value={value}
      onValueChange={onChange}
      options={options.filter((o) => o.value === value || !exclude.includes(o.value))}
      placeholder="Selecciona una moneda"
    />
  );
}
