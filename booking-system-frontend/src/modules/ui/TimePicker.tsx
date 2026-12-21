'use client';
import * as Popover from '@radix-ui/react-popover';
import { Clock3 } from 'lucide-react';
import { useState } from 'react';
export const isTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export default function TimePicker({
  value,
  onChange,
  label,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div className="time-control">
        <input
          aria-label={label}
          aria-invalid={!disabled && !isTime(value)}
          disabled={disabled}
          value={value}
          inputMode="numeric"
          placeholder="HH:mm"
          maxLength={5}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => {
            if (/^\d{1,2}:\d{2}$/.test(value)) onChange(value.padStart(5, '0'));
          }}
        />
        <Popover.Trigger asChild>
          <button type="button" disabled={disabled} aria-label={`Elegir ${label}`}>
            <Clock3 size={17} />
          </button>
        </Popover.Trigger>
      </div>
      <Popover.Portal
        container={
          typeof document !== 'undefined'
            ? (document.querySelector<HTMLDialogElement>('dialog[open]') ?? undefined)
            : undefined
        }
      >
        <Popover.Content sideOffset={6} className="time-options" aria-label={label}>
          {Array.from(
            { length: 48 },
            (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
          ).map((time) => (
            <button
              type="button"
              key={time}
              aria-pressed={value === time}
              onClick={() => {
                onChange(time);
                setOpen(false);
              }}
            >
              {time}
            </button>
          ))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
