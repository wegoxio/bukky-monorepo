'use client';
import SelectField from './SelectField';
import { listCountryMapCenters } from '@/modules/locations/constants/country-centers';

export default function CountrySelect({
  value,
  onChange,
  ariaLabel = 'País',
}: {
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
}) {
  const options = listCountryMapCenters().map((country) => ({
    value: country.iso2,
    label: country.label,
  }));
  return (
    <SelectField
      showVisual={false}
      ariaLabel={ariaLabel}
      value={value}
      onValueChange={onChange}
      options={options}
    />
  );
}
