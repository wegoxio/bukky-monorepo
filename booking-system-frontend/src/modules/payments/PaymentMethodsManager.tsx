'use client';
import EditorTabs from '@/modules/ui/EditorTabs';
import Toggle from '@/modules/ui/Toggle';
import SelectField from '@/modules/ui/SelectField';
import { Wallet, Banknote, Landmark, Smartphone, ShieldCheck, CreditCard } from 'lucide-react';
import CurrencyMultiSelect from '@/modules/ui/CurrencyMultiSelect';
import PaymentVisual from './PaymentVisual';
import { useEffect, useState, useRef } from 'react';
import { apiFetch } from '@/modules/http/services/api';
import type { PaymentField, PaymentMethod, PaymentOption } from '@/types/payment.types';
const input = 'ui-input mt-1';
const button = 'ui-button';
function DataFields({
  value,
  onChange,
}: {
  value: PaymentField[];
  onChange: (v: PaymentField[]) => void;
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Datos visibles al cliente</p>
      {value.map((f, i) => (
        <div className="flex gap-2" key={i}>
          <input
            aria-label="Nombre del dato"
            className={input}
            placeholder="Banco, teléfono, titular…"
            value={f.label}
            maxLength={80}
            onChange={(e) =>
              onChange(value.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
            }
          />
          <input
            aria-label="Valor del dato"
            className={input}
            value={f.value}
            maxLength={500}
            onChange={(e) =>
              onChange(value.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))
            }
          />
          <button
            type="button"
            aria-label="Eliminar dato"
            onClick={() => onChange(value.filter((_, j) => i !== j))}
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        className={button}
        onClick={() => onChange([...value, { label: '', value: '' }])}
      >
        Añadir dato
      </button>
    </div>
  );
}
function Instructions({
  value,
  onChange,
}: {
  value: { instructions: string; conditions: string; image_url: string | null };
  onChange: (v: Partial<PaymentOption>) => void;
}) {
  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  async function upload(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setUploadError('');
    try {
      const body = new FormData();
      body.append('file', file);
      const result = await apiFetch<{ image_url: string }>('/payment-methods/image', {
        method: 'POST',
        body,
      });
      onChange(result);
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : 'No pudimos subir la imagen.');
    } finally {
      setUploading(false);
    }
  }
  return (
    <>
      <label className="block">
        Subir imagen
        <input
          type="file"
          className="mt-2 block w-full min-w-0 max-w-full text-sm"
          accept="image/png,image/jpeg,image/webp"
          disabled={uploading}
          onChange={(e) => void upload(e.target.files?.[0])}
        />
      </label>
      {uploading && <p>Subiendo imagen…</p>}
      {uploadError && <p role="alert">{uploadError}</p>}
      <label className="block">
        Imagen (URL)
        <input
          type="url"
          className={input}
          value={value.image_url ?? ''}
          onChange={(e) => onChange({ image_url: e.target.value || null })}
          placeholder="https://…"
        />
      </label>
      <label className="block">
        Instrucciones
        <textarea
          className={input}
          maxLength={2000}
          value={value.instructions}
          onChange={(e) => onChange({ instructions: e.target.value })}
        />
      </label>
      <label className="block">
        Condiciones
        <textarea
          className={input}
          maxLength={2000}
          value={value.conditions}
          onChange={(e) => onChange({ conditions: e.target.value })}
        />
      </label>
    </>
  );
}
export default function PaymentMethodsManager({
  onSaved,
  onEditingChange,
  initialMethod,
  onCancel,
  onDirtyChange,
  onBusyChange,
  cancelLabel = 'Cancelar',
}: {
  onDirtyChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  initialMethod?: PaymentMethod;
  onCancel?: () => void;
  onSaved?: () => void;
  onEditingChange?: (editing: boolean) => void;
  // En flujos por pasos (alta del negocio) el botón no cancela nada: solo
  // devuelve al listado de métodos, así que se rotula "Volver".
  cancelLabel?: string;
}) {
  const editor = useRef<HTMLDivElement>(null);
  const [optionIndex, setOptionIndex] = useState(0);
  const [section, setSection] = useState('general');
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [draft, setDraft] = useState<PaymentMethod | null>(
    initialMethod ? structuredClone(initialMethod) : null,
  );
  useEffect(() => {
    onEditingChange?.(!!draft);
    return () => onEditingChange?.(false);
  }, [draft, onEditingChange]);
  const editing = !!draft;
  useEffect(() => {
    if (editing) {
      editor.current?.scrollIntoView({ block: 'start' });
      editor.current?.focus({ preventScroll: true });
    }
  }, [editing]);
  const dirty = Boolean(
    draft &&
    JSON.stringify(draft) !==
      JSON.stringify(initialMethod ?? methods.find((m) => m.id === draft.id)),
  );
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);
  const load = () =>
    apiFetch<PaymentMethod[]>('/payment-methods')
      .then(setMethods)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void load();
  }, []);
  const patch = (p: Partial<PaymentMethod>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const newMethod = () =>
    setDraft({
      id: '',
      code: '',
      name: '',
      is_active: true,
      requires_confirmation: false,
      has_options: false,
      icon_name: 'Wallet',
      image_url: null,
      fields: [],
      options: [],
      instructions: '',
      conditions: '',
      currencies: ['USD'],
    });
  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch('/payment-methods' + (draft.id ? '/' + draft.id : ''), {
        method: draft.id ? 'PUT' : 'POST',
        body: JSON.stringify(draft),
      });
      if (initialMethod) {
        onSaved?.();
        return;
      }
      setDraft(null);
      await load();
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos guardar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section data-tour="payment-methods-workspace" className="space-y-6">
      {!draft && (
        <div className="flex items-center justify-between gap-4">
          <div>
            {!onEditingChange && <h1 className="text-2xl font-semibold">Métodos de pago</h1>}
            <p className="text-sm text-muted">
              Configura cómo te pagan tus clientes. Después, selecciona métodos y precios en cada
              servicio.
            </p>
          </div>
          <button
            type="button"
            className={button}
            onClick={() => {
              setSection('general');
              setOptionIndex(0);
              newMethod();
            }}
          >
            Crear método
          </button>
        </div>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-border-danger bg-surface-danger p-3 text-sm text-danger"
        >
          {error}
        </p>
      )}
      {!draft && (
        <div className="grid gap-3 md:grid-cols-2">
          {methods.map((m) => (
            <button
              type="button"
              key={m.id}
              onClick={() => {
                setSection('general');
                setOptionIndex(0);
                setDraft(structuredClone(m));
                setError('');
              }}
              className="rounded-2xl border bg-white p-5 text-left"
            >
              <PaymentVisual image_url={m.image_url} icon_name={m.icon_name} />
              <strong className="ml-3">{m.name}</strong>
              <p className="text-sm">
                {m.is_active ? 'Habilitado' : 'Deshabilitado'} · {m.currencies.join(', ')}
              </p>
              {m.has_options && (
                <p className="text-sm">
                  {m.options.filter((o) => o.is_active).length} opciones habilitadas
                </p>
              )}
            </button>
          ))}
        </div>
      )}
      {draft && (
        <div
          className="operational-view space-y-5"
          data-tour="payment-method-editor"
          ref={editor}
          tabIndex={-1}
        >
          {!initialMethod && (
            <h2 className="text-xl font-semibold">{draft.id ? 'Editar' : 'Crear'} método</h2>
          )}
          <EditorTabs
            value={section}
            onChange={setSection}
            items={[
              { value: 'general', label: 'General' },
              { value: 'instructions', label: 'Instrucciones e imagen' },
              { value: 'data', label: 'Datos para pagar' },
              { value: 'options', label: 'Opciones' },
            ]}
          />
          <div hidden={section !== 'general'} className="space-y-4">
            <label className="block">
              Nombre
              <input
                required
                maxLength={120}
                className={input}
                value={draft.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <div className="space-y-2">
              <p className="font-medium">Monedas admitidas</p>
              <CurrencyMultiSelect
                value={draft.currencies}
                onChange={(currencies) => patch({ currencies })}
              />
            </div>
            <label className="block">
              Icono
              <SelectField
                ariaLabel="Icono"
                value={draft.icon_name}
                onValueChange={(icon_name) => patch({ icon_name })}
                options={[
                  { value: 'Wallet', label: 'Billetera', icon: Wallet },
                  { value: 'Banknote', label: 'Efectivo', icon: Banknote },
                  { value: 'Landmark', label: 'Banco', icon: Landmark },
                  { value: 'Smartphone', label: 'Móvil', icon: Smartphone },
                  { value: 'ShieldCheck', label: 'Protección', icon: ShieldCheck },
                  { value: 'CreditCard', label: 'Tarjeta', icon: CreditCard },
                ]}
              />
            </label>

            <label className="block">
              <Toggle
                label="Habilitado para nuevas reservas"
                checked={draft.is_active}
                onChange={(value) => patch({ is_active: value })}
              />{' '}
              Habilitado para nuevas reservas
            </label>
            <p className="text-sm text-muted">
              Deshabilitarlo puede dejar servicios sin una forma de pago disponible. Las citas
              existentes conservan sus datos.
            </p>
            <label className="block">
              <Toggle
                label="Requiere confirmar la cita"
                checked={draft.requires_confirmation}
                onChange={(value) => patch({ requires_confirmation: value })}
              />{' '}
              Requiere confirmar la cita
            </label>
          </div>
          {section === 'instructions' && (
            <Instructions value={draft} onChange={(p) => patch(p as Partial<PaymentMethod>)} />
          )}
          {section === 'data' && (
            <DataFields value={draft.fields} onChange={(fields) => patch({ fields })} />
          )}
          <div hidden={section !== 'options'} className="space-y-4">
            <label className="block">
              <Toggle
                label="Tiene opciones"
                checked={draft.has_options}
                onChange={(value) => patch({ has_options: value })}
              />{' '}
              Tiene opciones (por ejemplo, aseguradoras)
            </label>
            {draft.has_options && (
              <div className="space-y-4">
                {draft.options.length > 0 && (
                  <label className="block">
                    Opción a configurar
                    <SelectField
                      ariaLabel="Opción a configurar"
                      value={String(optionIndex)}
                      onValueChange={(v) => setOptionIndex(Number(v))}
                      options={draft.options.map((o, i) => ({
                        value: String(i),
                        label: o.name || 'Nueva opción',
                      }))}
                    />
                  </label>
                )}
                {draft.options.map((o, i) => {
                  if (i !== optionIndex) return null;
                  const change = (p: Partial<PaymentOption>) =>
                    patch({ options: draft.options.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                  return (
                    <details
                      open
                      name="payment-option"
                      key={o.id ?? i}
                      className="rounded-2xl border p-4"
                    >
                      <summary>{o.name || 'Nueva opción'}</summary>
                      <div className="mt-3 space-y-3">
                        <label className="block">
                          Nombre
                          <input
                            className={input}
                            maxLength={120}
                            value={o.name}
                            onChange={(e) => change({ name: e.target.value })}
                          />
                        </label>
                        <label>
                          <Toggle
                            label="Opción habilitada"
                            checked={o.is_active}
                            onChange={(is_active) => change({ is_active })}
                          />{' '}
                          Habilitada
                        </label>
                        <Instructions value={o} onChange={change} />
                        <DataFields value={o.fields} onChange={(fields) => change({ fields })} />
                      </div>
                    </details>
                  );
                })}
                <button
                  type="button"
                  className={button}
                  disabled={draft.options.length >= 100}
                  onClick={() => {
                    setOptionIndex(draft.options.length);
                    return patch({
                      options: [
                        ...draft.options,
                        {
                          name: '',
                          is_active: true,
                          image_url: null,
                          instructions: '',
                          conditions: '',
                          fields: [],
                        },
                      ],
                    });
                  }}
                >
                  Añadir opción
                </button>
              </div>
            )}
          </div>
          <div className="editor-footer">
            <button
              type="button"
              className="ui-primary"
              disabled={busy || !draft.name.trim() || draft.currencies.some((c) => !c)}
              onClick={() => void save()}
            >
              {busy ? 'Guardando…' : 'Guardar método'}
            </button>
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() => {
                if (onCancel) onCancel();
                else if (!dirty || window.confirm('¿Descartar los cambios sin guardar?'))
                  setDraft(null);
              }}
            >
              {cancelLabel}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
