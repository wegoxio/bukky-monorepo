'use client';
import SelectField from './SelectField';
import options from './timezone-options.json';
export default function TimezoneSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const zones = options.some((o) => o.value === value)
    ? options
    : [{ value, label: value.replaceAll('_', ' ') }, ...options];
  return (
    <SelectField
      showVisual={false}
      ariaLabel="Zona horaria"
      value={value}
      onValueChange={onChange}
      options={zones}
    />
  );
}
