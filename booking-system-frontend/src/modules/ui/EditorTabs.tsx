'use client';
import { useId } from 'react';
export default function EditorTabs({
  value,
  onChange,
  items,
}: {
  value: string;
  onChange: (value: string) => void;
  items: { value: string; label: string }[];
}) {
  const id = useId();
  return (
    <div role="tablist" aria-label="Secciones del editor" className="editor-tabs">
      {items.map((item, index) => (
        <button
          key={item.value}
          id={`${id}-${item.value}`}
          type="button"
          role="tab"
          aria-selected={value === item.value}
          tabIndex={value === item.value ? 0 : -1}
          onClick={() => onChange(item.value)}
          onKeyDown={(e) => {
            const next =
              e.key === 'ArrowRight'
                ? (index + 1) % items.length
                : e.key === 'ArrowLeft'
                  ? (index + items.length - 1) % items.length
                  : e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? items.length - 1
                      : -1;
            if (next >= 0) {
              e.preventDefault();
              onChange(items[next].value);
              document.getElementById(`${id}-${items[next].value}`)?.focus();
            }
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
