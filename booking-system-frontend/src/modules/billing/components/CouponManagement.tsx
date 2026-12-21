'use client';

import { useAuth } from '@/context/AuthContext';
import type { BillingCoupon } from '@/types/billing.types';
import { BadgePercent, Plus, Tag } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { billingService } from '../services/billing.service';

export default function CouponManagement() {
  const { token } = useAuth();
  const [items, setItems] = useState<BillingCoupon[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    code: '',
    name: '',
    discount_type: 'PERCENT',
    discount_value: 10,
    valid_until: '',
    max_redemptions: '',
  });

  const load = useCallback(async () => {
    if (token) setItems(await billingService.listCoupons(token));
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    if (!token || !form.code.trim() || !form.name.trim()) return;
    setBusy(true);
    try {
      await billingService.createCoupon(
        {
          code: form.code.trim().toUpperCase(),
          name: form.name.trim(),
          discount_type: form.discount_type,
          discount_value:
            form.discount_type === 'FIXED'
              ? Math.round(form.discount_value * 100)
              : form.discount_value,
          valid_until: form.valid_until
            ? new Date(`${form.valid_until}T23:59:59.000Z`).toISOString()
            : undefined,
          max_redemptions: form.max_redemptions ? Number(form.max_redemptions) : undefined,
        },
        token,
      );
      toast.success('Promoción creada.');
      setOpen(false);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo crear la promoción.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-[28px] border border-border bg-surface p-6 shadow-theme-row">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent-soft text-accent">
            <BadgePercent />
          </span>
          <div>
            <h2 className="text-xl font-semibold">Cupones y promociones</h2>
            <p className="mt-1 text-sm text-muted">
              Descuentos controlados, vigencia y límite de usos con snapshot por factura.
            </p>
          </div>
        </div>
        <button
          onClick={() => setOpen((value) => !value)}
          className="inline-flex items-center gap-2 rounded-2xl bg-accent px-4 py-3 text-sm font-semibold text-accent-text"
        >
          <Plus className="h-4 w-4" />
          Nueva promoción
        </button>
      </div>
      {open && (
        <div className="mt-5 grid gap-4 rounded-2xl border border-border bg-surface-soft p-5 md:grid-cols-2 lg:grid-cols-5">
          <input
            aria-label="Código"
            placeholder="CÓDIGO"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
            className="h-12 rounded-xl border border-border bg-surface px-3 uppercase outline-none focus:border-accent"
          />
          <input
            aria-label="Nombre"
            placeholder="Nombre de campaña"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="h-12 rounded-xl border border-border bg-surface px-3 outline-none focus:border-accent"
          />
          <select
            aria-label="Tipo de descuento"
            value={form.discount_type}
            onChange={(e) => setForm({ ...form, discount_type: e.target.value })}
            className="h-12 rounded-xl border border-border bg-surface px-3"
          >
            <option value="PERCENT">Porcentaje</option>
            <option value="FIXED">Monto USD</option>
          </select>
          <input
            aria-label="Valor"
            type="number"
            min="1"
            value={form.discount_value}
            onChange={(e) => setForm({ ...form, discount_value: Number(e.target.value) })}
            className="h-12 rounded-xl border border-border bg-surface px-3"
          />
          <button
            disabled={busy}
            onClick={() => void submit()}
            className="h-12 rounded-xl bg-accent font-semibold text-accent-text disabled:opacity-50"
          >
            {busy ? 'Guardando…' : 'Crear cupón'}
          </button>
          <label className="text-sm text-muted">
            Válido hasta
            <input
              type="date"
              value={form.valid_until}
              onChange={(e) => setForm({ ...form, valid_until: e.target.value })}
              className="mt-1 h-11 w-full rounded-xl border border-border bg-surface px-3 text-fg"
            />
          </label>
          <label className="text-sm text-muted">
            Usos máximos
            <input
              type="number"
              min="1"
              value={form.max_redemptions}
              onChange={(e) => setForm({ ...form, max_redemptions: e.target.value })}
              className="mt-1 h-11 w-full rounded-xl border border-border bg-surface px-3 text-fg"
            />
          </label>
        </div>
      )}
      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {items.map((coupon) => (
          <article
            key={coupon.id}
            className="flex items-center justify-between gap-3 rounded-2xl border border-border-soft bg-surface-soft p-4"
          >
            <div className="flex gap-3">
              <Tag className="mt-1 h-5 w-5 text-accent" />
              <div>
                <strong>{coupon.code}</strong>
                <p className="text-sm text-muted">
                  {coupon.name} ·{' '}
                  {coupon.discount_type === 'PERCENT'
                    ? `${coupon.discount_value}%`
                    : `$${(coupon.discount_value / 100).toFixed(2)}`}
                </p>
                <p className="text-xs text-muted">
                  {coupon.redemption_count}
                  {coupon.max_redemptions ? ` / ${coupon.max_redemptions}` : ''} usos
                </p>
              </div>
            </div>
            <button
              onClick={() =>
                token &&
                void billingService
                  .updateCoupon(coupon.id, { is_active: !coupon.is_active }, token)
                  .then(load)
              }
              className={`rounded-full px-3 py-1 text-xs font-semibold ${coupon.is_active ? 'bg-success/10 text-success' : 'bg-surface text-muted'}`}
            >
              {coupon.is_active ? 'Activo' : 'Inactivo'}
            </button>
          </article>
        ))}
        {!items.length && <p className="text-sm text-muted">Aún no hay promociones creadas.</p>}
      </div>
    </section>
  );
}
