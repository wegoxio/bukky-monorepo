'use client';
import PaymentVisual from './PaymentVisual';
import type { PaymentSnapshot } from '@/types/payment.types';
import { paymentKey } from '@/types/payment.types';
export function PaymentDetails({
  value,
  preview = false,
}: {
  value: PaymentSnapshot | null | undefined;
  preview?: boolean;
}) {
  if (!value) return null;
  return (
    <div
      className="space-y-3 rounded-2xl border border-border-soft bg-surface p-5 text-sm"
      data-tour="payment-details"
    >
      <PaymentVisual image_url={value.image_url} icon_name={value.icon_name} />
      <p className="font-semibold">
        {value.method_name}
        {value.option_name ? ` · ${value.option_name}` : ''}
      </p>
      {value.fields.map((f, i) => (
        <p key={i} className="break-words">
          <strong>{f.label}: </strong>
          {f.value}
        </p>
      ))}
      {value.instructions && (
        <p className="whitespace-pre-line break-words">{value.instructions}</p>
      )}
      {value.conditions && (
        <p className="whitespace-pre-line">
          <strong>Condiciones: </strong>
          {value.conditions}
        </p>
      )}
      {preview && value.requires_confirmation && (
        <p>La cita quedará pendiente de confirmación por el negocio.</p>
      )}
      <p className="text-muted">Seleccionar esta forma de pago no realiza un cobro.</p>
    </div>
  );
}
export default function PaymentSelector({
  choices,
  value,
  onChange,
}: {
  choices: PaymentSnapshot[];
  value: PaymentSnapshot | null;
  onChange: (p: PaymentSnapshot | null) => void;
}) {
  const method = value?.method_id ?? '';
  const methods = choices.filter(
    (c, i) => choices.findIndex((x) => x.method_id === c.method_id) === i,
  );
  const options = choices
    .filter((c) => c.method_id === method)
    .filter((c, i, a) => a.findIndex((x) => x.option_id === c.option_id) === i);
  const currencies = choices.filter(
    (c) => c.method_id === method && c.option_id === value?.option_id,
  );
  const style = 'mt-1 w-full rounded-xl border border-gray-300 bg-white p-3';
  return (
    <section
      className="space-y-4 rounded-2xl border border-purple-200 p-4"
      data-tour="payment-selector"
    >
      <h3 className="font-semibold">Forma de pago</h3>
      {!choices.length ? (
        <p role="alert">Este servicio no tiene formas de pago disponibles. Contacta al negocio.</p>
      ) : (
        <>
          <label className="block text-sm">
            Método
            <select
              className={style}
              value={method}
              onChange={(e) =>
                onChange(choices.find((c) => c.method_id === e.target.value) ?? null)
              }
            >
              <option value="">Selecciona cómo pagar</option>
              {methods.map((m) => (
                <option key={m.method_id} value={m.method_id}>
                  {m.method_name}
                </option>
              ))}
            </select>
          </label>
          {options.some((o) => o.option_id) && (
            <label className="block text-sm">
              Opción admitida
              <select
                className={style}
                value={value?.option_id ?? ''}
                onChange={(e) =>
                  onChange(
                    choices.find((c) => c.method_id === method && c.option_id === e.target.value) ??
                      null,
                  )
                }
              >
                {options.map((o) => (
                  <option key={o.option_id} value={o.option_id ?? ''}>
                    {o.option_name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {value && (
            <label className="block text-sm">
              Moneda e importe del servicio
              <select
                className={style}
                value={paymentKey(value)}
                onChange={(e) =>
                  onChange(choices.find((c) => paymentKey(c) === e.target.value) ?? null)
                }
              >
                {currencies.map((c) => (
                  <option key={paymentKey(c)} value={paymentKey(c)}>
                    {c.currency} · {c.unit_price}
                  </option>
                ))}
              </select>
            </label>
          )}
          <PaymentDetails value={value} preview />
        </>
      )}
    </section>
  );
}
