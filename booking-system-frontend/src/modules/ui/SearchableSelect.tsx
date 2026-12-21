'use client';

import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { OptionVisual, type SelectOption } from './SelectField';
import { filterByQuery } from './select-search';

export type SearchableSelectProps = {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  triggerClassName?: string;
  contentClassName?: string;
  disabled?: boolean;
  ariaLabel?: string;
  selectedLabel?: string;
  showVisual?: boolean;
  getSearchText?: (option: SelectOption) => string;
};

const defaultSearchText = (option: SelectOption) => `${option.value} ${option.label}`;

/**
 * Selector único con buscador. Sustituye al `SelectField` cuando el catálogo es
 * largo (monedas, zonas horarias) y el usuario necesita encontrar una entrada
 * concreta en lugar de recorrer la lista completa.
 *
 * Mantiene el papel de combobox en el disparador para no romper las consultas
 * por etiqueta y los lectores de pantalla, y coloca el portal dentro del
 * diálogo abierto cuando el selector se usa dentro de un `dialog` nativo.
 */
export default function SearchableSelect({
  value,
  onValueChange,
  options,
  placeholder = 'Seleccionar...',
  searchPlaceholder = 'Buscar...',
  emptyMessage = 'No hay resultados para esa búsqueda.',
  triggerClassName = '',
  contentClassName = '',
  disabled = false,
  ariaLabel,
  selectedLabel,
  showVisual = true,
  getSearchText = defaultSearchText,
}: SearchableSelectProps): React.ReactNode {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = `searchable-select-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
  const optionId = useCallback((index: number) => `${listboxId}-option-${index}`, [listboxId]);

  const filteredOptions = useMemo(
    () => filterByQuery(options, searchQuery, getSearchText),
    [options, searchQuery, getSearchText],
  );
  const selectedOption = options.find((option) => option.value === value) ?? null;
  const safeIndex = Math.min(activeIndex, Math.max(filteredOptions.length - 1, 0));

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      setActiveIndex(0);
      return;
    }
    const timeoutId = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timeoutId);
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [searchQuery]);

  useEffect(() => {
    if (!isOpen || !filteredOptions.length) return;
    const element = document.getElementById(optionId(safeIndex));
    element?.scrollIntoView({ block: 'nearest' });
  }, [safeIndex, isOpen, filteredOptions.length, optionId]);

  function select(option: SelectOption) {
    onValueChange(option.value);
    setIsOpen(false);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, filteredOptions.length - 1));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(Math.max(filteredOptions.length - 1, 0));
      return;
    }
    if (event.key === 'Enter') {
      // Evita que el alta guiada se envíe mientras el buscador está abierto.
      event.preventDefault();
      const option = filteredOptions[safeIndex];
      if (option) select(option);
    }
  }

  return (
    <Popover.Root open={isOpen} onOpenChange={setIsOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-controls={listboxId}
          aria-label={ariaLabel}
          aria-expanded={isOpen}
          disabled={disabled}
          className={`inline-flex h-10 w-full items-center justify-between rounded-xl border border-border bg-surface px-3 text-sm text-fg outline-none transition focus:border-accent disabled:opacity-60 ${triggerClassName}`.trim()}
        >
          <span className="flex min-w-0 items-center gap-2">
            {selectedOption && showVisual ? <OptionVisual option={selectedOption} /> : null}
            <span className={`truncate ${selectedOption ? 'text-fg' : 'text-fg-placeholder'}`}>
              {selectedLabel || selectedOption?.label || placeholder}
            </span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-fg-icon" />
        </button>
      </Popover.Trigger>

      {isOpen ? (
        <Popover.Portal
          container={
            typeof document !== 'undefined'
              ? (document.querySelector<HTMLDialogElement>('dialog[open]') ?? undefined)
              : undefined
          }
        >
          <Popover.Content
            side="bottom"
            align="start"
            sideOffset={6}
            collisionPadding={12}
            onOpenAutoFocus={(event) => event.preventDefault()}
            className={`z-[70] w-[var(--radix-popover-trigger-width)] min-w-[240px] max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface p-1 shadow-theme-card ${contentClassName}`.trim()}
          >
            <div className="mb-1 flex items-center gap-2 rounded-lg border border-border bg-surface-soft px-2">
              <Search className="h-4 w-4 shrink-0 text-fg-placeholder" />
              <input
                ref={inputRef}
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                aria-autocomplete="list"
                aria-controls={listboxId}
                aria-activedescendant={filteredOptions.length ? optionId(safeIndex) : undefined}
                className="h-10 w-full bg-transparent text-sm text-fg outline-none placeholder:text-fg-placeholder"
              />
            </div>

            <div
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              className="max-h-64 overflow-y-auto"
            >
              {filteredOptions.length === 0 ? (
                <p className="px-3 py-4 text-sm text-muted">{emptyMessage}</p>
              ) : (
                filteredOptions.map((option, index) => {
                  const isSelected = option.value === value;
                  return (
                    <button
                      key={option.value}
                      id={optionId(index)}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => select(option)}
                      className={`relative flex w-full cursor-pointer select-none items-center gap-2 rounded-lg py-2 pl-8 pr-3 text-left text-sm text-fg outline-none ${
                        index === safeIndex ? 'bg-accent-soft' : ''
                      }`}
                    >
                      <span className="absolute left-2 inline-flex h-4 w-4 items-center justify-center">
                        {isSelected ? <Check className="h-3.5 w-3.5 text-accent" /> : null}
                      </span>
                      {showVisual ? <OptionVisual option={option} /> : null}
                      <span className="min-w-0 truncate">{option.label}</span>
                    </button>
                  );
                })
              )}
            </div>
          </Popover.Content>
        </Popover.Portal>
      ) : null}
    </Popover.Root>
  );
}
