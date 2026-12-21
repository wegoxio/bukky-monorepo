'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
export default function DetailDialog({
  title,
  children,
  onClose,
  wide = false,
  dirty = false,
  busy = false,
}: {
  wide?: boolean;
  dirty?: boolean;
  busy?: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const [confirmClose, setConfirmClose] = useState(false);
  const close = () => {
    if (busy) return;
    if (dirty) setConfirmClose(true);
    else onClose();
  };
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      className={`product-dialog ${wide ? 'product-dialog-wide' : ''}`}
      aria-label={title}
    >
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-border-soft bg-surface p-5">
        <h2 className="text-xl font-semibold">{title}</h2>
        <button
          type="button"
          aria-label="Cerrar"
          disabled={busy}
          className="rounded-xl border border-border p-2"
          onClick={close}
        >
          <X size={20} />
        </button>
      </header>
      <div className="product-dialog-body">
        {confirmClose && (
          <section role="alert" className="space-y-4 p-3">
            <h3 className="text-lg font-semibold">Tienes cambios sin guardar</h3>
            <p className="text-sm text-muted">
              Puedes volver al editor para guardarlos o descartarlos y cerrar.
            </p>
            <div className="flex flex-wrap gap-3">
              <button className="ui-primary" onClick={() => setConfirmClose(false)}>
                Seguir editando
              </button>
              <button className="ui-button" onClick={onClose}>
                Descartar cambios
              </button>
            </div>
          </section>
        )}
        <fieldset disabled={busy} hidden={confirmClose} className="min-w-0">
          {children}
        </fieldset>
      </div>
    </dialog>
  );
}
