'use client';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/modules/http/services/api';
import type { PaymentMethod, PaymentPrice, PaymentRate } from '@/types/payment.types';
import CurrencySelect from '@/modules/ui/CurrencySelect';
export default function ServicePaymentEditor({
  price,
  currency,
  prices,
  rates,
  onChange,
  setup = false,
}: {
  setup?: boolean;
  price: number;
  currency: string;
  prices?: PaymentPrice[] | null;
  rates?: PaymentRate[] | null;
  onChange: (prices: PaymentPrice[], rates: PaymentRate[]) => void;
}) {
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    apiFetch<PaymentMethod[]>('/payment-methods')
      .then(setMethods)
      .catch((e) => setError(e.message));
  }, [refresh]);
  const bases = prices?.length ? prices : [{ currency, price: String(price) }];
  const accepted =
    rates ??
    methods
      .filter((m) => m.code === 'CASH' && m.is_active && m.currencies.includes(currency))
      .map((m) => ({ method_id: m.id, option_id: null, currency, price: null }));
  const availableRate = (r: PaymentRate) =>
    methods.some(
      (m) =>
        m.id === r.method_id &&
        m.is_active &&
        m.currencies.includes(r.currency) &&
        (m.has_options ? m.options.some((o) => o.id === r.option_id && o.is_active) : !r.option_id),
    ) && bases.some((p) => p.currency === r.currency);
  const staleRates = accepted.filter((r) => !availableRate(r));
  const style = 'rounded-xl border bg-white p-2';
  return (
    <section
      data-tour="service-payment-pricing"
      className="space-y-4 rounded-2xl border border-border-soft p-4"
    >
      <h3 className="font-semibold">Precios y formas de pago</h3>
      <p className="text-sm text-gray-600">
        Define un importe por moneda y, si lo necesitas, un precio distinto para cada método u
        opción. No se convierte moneda automáticamente.
      </p>
      {error && <p role="alert">{error}</p>}
      {bases.map((p, i) => (
        <div key={i} className="flex flex-wrap gap-2">
          <div className="min-w-0 flex-1 basis-36">
            <CurrencySelect
              label="Moneda del precio base"
              value={p.currency}
              exclude={bases.map((x) => x.currency)}
              onChange={(value) =>
                onChange(
                  bases.map((x, j) => (j === i ? { ...x, currency: value } : x)),
                  accepted.filter((r) => r.currency !== p.currency),
                )
              }
            />
          </div>
          <input
            aria-label="Precio base"
            required
            type="number"
            min="0"
            max="99999999.99"
            step="0.01"
            className={style + ' w-32 max-w-full'}
            value={p.price}
            onChange={(e) =>
              onChange(
                bases.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)),
                accepted,
              )
            }
          />
          {i > 0 && (
            <button
              type="button"
              onClick={() =>
                onChange(
                  bases.filter((_, j) => j !== i),
                  accepted.filter((r) => r.currency !== p.currency),
                )
              }
            >
              Quitar moneda
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        className="text-accent"
        disabled={bases.some((p) => !p.currency) || bases.length >= 12}
        onClick={() => onChange([...bases, { currency: '', price: '0' }], accepted)}
      >
        Añadir moneda
      </button>
      <div className="space-y-3">
        {methods
          .filter((m) => m.is_active)
          .map((m) => (
            <details name="service-payment-method" key={m.id} className="rounded-xl bg-gray-50 p-3">
              <summary className="cursor-pointer font-semibold">
                {m.name} · {accepted.filter((r) => r.method_id === m.id).length} tarifas
                seleccionadas
              </summary>
              {m.has_options && (
                <label className="mt-3 block text-sm">
                  Opción de {m.name}
                  <select
                    className="mt-1 w-full rounded-xl border bg-white p-2"
                    value={selectedOptions[m.id] ?? m.options.find((o) => o.is_active)?.id ?? ''}
                    onChange={(e) =>
                      setSelectedOptions({ ...selectedOptions, [m.id]: e.target.value })
                    }
                  >
                    {m.options
                      .filter((o) => o.is_active)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {(m.has_options
                ? m.options.filter(
                    (o) =>
                      o.is_active &&
                      o.id ===
                        (selectedOptions[m.id] ?? m.options.find((option) => option.is_active)?.id),
                  )
                : [{ id: null, name: '' }]
              ).map((o) => (
                <div key={o.id ?? 'base'}>
                  {o.name && <p className="text-sm">{o.name}</p>}
                  {bases
                    .filter((p) => m.currencies.includes(p.currency))
                    .map((p) => {
                      const match = (r: PaymentRate) =>
                        r.method_id === m.id &&
                        r.option_id === (o.id ?? null) &&
                        r.currency === p.currency;
                      const rate = accepted.find(match);
                      const rest = accepted.filter((r) => !match(r));
                      return (
                        <div key={p.currency} className="my-2 flex flex-wrap items-center gap-3">
                          <label>
                            <input
                              type="checkbox"
                              checked={!!rate}
                              onChange={(e) =>
                                onChange(
                                  bases,
                                  e.target.checked
                                    ? [
                                        ...rest,
                                        {
                                          method_id: m.id,
                                          option_id: o.id ?? null,
                                          currency: p.currency,
                                          price: null,
                                        },
                                      ]
                                    : rest,
                                )
                              }
                            />{' '}
                            Admitir {p.currency}
                          </label>
                          {rate && (
                            <label className="text-sm">
                              Precio especial (opcional){' '}
                              <input
                                aria-label={`${m.name} ${o.name} ${p.currency}`}
                                className={style + ' w-32'}
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder={p.price}
                                value={rate.price ?? ''}
                                onChange={(e) =>
                                  onChange(bases, [
                                    ...rest,
                                    { ...rate, price: e.target.value || null },
                                  ])
                                }
                              />
                            </label>
                          )}
                        </div>
                      );
                    })}
                </div>
              ))}
            </details>
          ))}
      </div>
      {staleRates.length > 0 && (
        <button
          type="button"
          className="text-sm text-accent"
          onClick={() =>
            onChange(
              bases,
              accepted.filter(
                (r) =>
                  methods.some(
                    (m) =>
                      m.id === r.method_id &&
                      m.is_active &&
                      m.currencies.includes(r.currency) &&
                      (m.has_options
                        ? m.options.some((o) => o.id === r.option_id && o.is_active)
                        : !r.option_id),
                  ) && bases.some((p) => p.currency === r.currency),
              ),
            )
          }
        >
          Quitar {staleRates.length} selecciones que ya no están disponibles
        </button>
      )}
      {!setup && (
        <div className="flex flex-wrap gap-3 text-sm">
          <a
            href="/payment-methods"
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            Configurar métodos de pago (otra pestaña)
          </a>
          <button type="button" onClick={() => setRefresh((x) => x + 1)}>
            Actualizar métodos
          </button>
        </div>
      )}
    </section>
  );
}
