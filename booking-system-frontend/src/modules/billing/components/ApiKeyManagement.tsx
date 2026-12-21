'use client';

import { useAuth } from '@/context/AuthContext';
import type { PlatformApiKey } from '@/types/billing.types';
import { Check, Clipboard, KeyRound, Plus, ShieldCheck, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { billingService } from '../services/billing.service';

export default function ApiKeyManagement() {
  const { token } = useAuth();
  const [items, setItems] = useState<PlatformApiKey[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState('');
  const [form, setForm] = useState({ name: 'Landing Bukky', note: '', origin: '', expires_at: '' });

  const load = useCallback(async () => {
    if (token) setItems(await billingService.listApiKeys(token));
  }, [token]);
  useEffect(() => void load(), [load]);

  async function create() {
    if (!token || form.note.trim().length < 5 || !form.name.trim()) return;
    setBusy(true);
    try {
      const key = await billingService.createApiKey(
        {
          name: form.name.trim(),
          note: form.note.trim(),
          allowed_origins: form.origin.trim() ? [form.origin.trim()] : undefined,
          expires_at: form.expires_at
            ? new Date(`${form.expires_at}T23:59:59.000Z`).toISOString()
            : undefined,
        },
        token,
      );
      setSecret(key.secret ?? '');
      setOpen(false);
      setForm({ name: 'Landing Bukky', note: '', origin: '', expires_at: '' });
      await load();
      toast.success('API key creada. Cópiala ahora; no volverá a mostrarse.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear la API key.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-[28px] border border-border bg-surface p-6 shadow-theme-row">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent-soft text-accent">
            <KeyRound />
          </span>
          <div>
            <h2 className="text-xl font-semibold">Acceso al catálogo por API</h2>
            <p className="mt-1 max-w-3xl text-sm text-muted">
              Claves server-to-server para publicar planes y precios sin exponer acceso
              administrativo.
            </p>
          </div>
        </div>
        <button
          onClick={() => setOpen((value) => !value)}
          className="inline-flex items-center gap-2 rounded-2xl bg-accent px-4 py-3 text-sm font-semibold text-accent-text"
        >
          <Plus className="h-4 w-4" /> Nueva API key
        </button>
      </div>

      {secret && (
        <div className="mt-5 rounded-2xl border border-warning/30 bg-warning/5 p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <strong>Guarda esta clave ahora</strong>
              <p className="mt-1 text-sm text-muted">
                Por seguridad, el valor completo se muestra una sola vez.
              </p>
            </div>
            <button aria-label="Cerrar" onClick={() => setSecret('')}>
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-4 flex gap-2 rounded-xl border border-border bg-surface p-3 font-mono text-sm">
            <code className="min-w-0 flex-1 break-all">{secret}</code>
            <button
              onClick={() =>
                void navigator.clipboard
                  .writeText(secret)
                  .then(() => toast.success('Clave copiada.'))
              }
              aria-label="Copiar clave"
            >
              <Clipboard className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {open && (
        <div className="mt-5 grid gap-4 rounded-2xl border border-border bg-surface-soft p-5 md:grid-cols-2">
          <label className="text-sm font-medium">
            Nombre
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mt-2 h-12 w-full rounded-xl border border-border bg-surface px-3 outline-none focus:border-accent"
            />
          </label>
          <label className="text-sm font-medium">
            Origen permitido (opcional)
            <input
              type="url"
              placeholder="https://bukky.wegox.io"
              value={form.origin}
              onChange={(e) => setForm({ ...form, origin: e.target.value })}
              className="mt-2 h-12 w-full rounded-xl border border-border bg-surface px-3 outline-none focus:border-accent"
            />
          </label>
          <label className="text-sm font-medium md:col-span-2">
            Nota de uso <span className="text-danger">*</span>
            <textarea
              required
              minLength={5}
              placeholder="Ej.: Consume únicamente el catálogo público desde la landing oficial."
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              className="mt-2 min-h-24 w-full resize-y rounded-xl border border-border bg-surface p-3 outline-none focus:border-accent"
            />
            <span className="mt-1 block text-xs text-muted">
              Obligatoria: debe explicar quién utiliza la clave y para qué.
            </span>
          </label>
          <label className="text-sm font-medium">
            Expira (opcional)
            <input
              type="date"
              value={form.expires_at}
              onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
              className="mt-2 h-12 w-full rounded-xl border border-border bg-surface px-3"
            />
          </label>
          <button
            disabled={busy || form.note.trim().length < 5}
            onClick={() => void create()}
            className="mt-auto h-12 rounded-xl bg-accent font-semibold text-accent-text disabled:opacity-50"
          >
            {busy ? 'Creando…' : 'Crear clave segura'}
          </button>
        </div>
      )}

      <div className="mt-5 grid gap-3">
        {items.map((key) => {
          const active =
            !key.revoked_at && (!key.expires_at || new Date(key.expires_at) > new Date());
          return (
            <article
              key={key.id}
              className="grid gap-4 rounded-2xl border border-border-soft bg-surface-soft p-4 lg:grid-cols-[1fr_auto] lg:items-center"
            >
              <div className="flex gap-3">
                <span className="mt-1 text-accent">
                  {active ? <ShieldCheck className="h-5 w-5" /> : <X className="h-5 w-5" />}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{key.name}</strong>
                    <code className="rounded bg-surface px-2 py-1 text-xs">
                      bky_live_{key.prefix}_…
                    </code>
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-semibold ${active ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'}`}
                    >
                      {active ? 'Activa' : 'Inactiva'}
                    </span>
                  </div>
                  <p className="mt-2 text-sm">{key.note}</p>
                  <p className="mt-2 text-xs text-muted">
                    Origen: {key.allowed_origins.join(', ') || 'sin restricción'} · Último uso:{' '}
                    {key.last_used_at ? new Date(key.last_used_at).toLocaleString() : 'nunca'} ·
                    Permiso: catalog:read
                  </p>
                </div>
              </div>
              {active && (
                <button
                  onClick={() =>
                    token &&
                    void billingService.revokeApiKey(key.id, token).then(() => {
                      toast.success('API key revocada.');
                      return load();
                    })
                  }
                  className="rounded-xl border border-danger/30 px-4 py-2 text-sm font-semibold text-danger"
                >
                  Revocar
                </button>
              )}
            </article>
          );
        })}
        {!items.length && (
          <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted">
            <Check className="mx-auto mb-3 h-6 w-6 text-accent" />
            No hay API keys creadas.
          </div>
        )}
      </div>
    </section>
  );
}
