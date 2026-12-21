import { Camera, Upload, X } from 'lucide-react';
import { Avatar as EmployeeAvatar } from '@/modules/employees/components/components/Avatar';
import PhoneField from '@/modules/ui/PhoneField';
import { useProductAccess } from '@/context/ProductAccessContext';
import { ChangeEvent, useEffect, useRef, useState } from 'react';

type EmployeeEditModalContentProps = {
  form: {
    name: string;
    email: string;
    phone_country_iso2: string;
    phone_national_number: string;
    phone_legacy: string;
    avatar_url: string | null;
    avatar_file: File | null;
    is_active: boolean;
  };
  isEditing: boolean;
  onNameChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onPhoneCountryChange: (value: string) => void;
  onPhoneNationalNumberChange: (value: string) => void;
  onClearPhone: () => void;
  onAvatarFileChange: (file: File | null) => void;
  onIsActiveChange: (value: boolean) => void;
};

export default function EmployeeEditModalContent({
  form,
  isEditing,
  onNameChange,
  onEmailChange,
  onPhoneCountryChange,
  onPhoneNationalNumberChange,
  onClearPhone,
  onAvatarFileChange,
  onIsActiveChange,
}: EmployeeEditModalContentProps): React.ReactNode {
  const { tenant } = useProductAccess();
  const individual = tenant?.operating_model === 'SOLO_PROVIDER';
  const [localAvatarPreviewUrl, setLocalAvatarPreviewUrl] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!form.avatar_file) {
      setLocalAvatarPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(form.avatar_file);
    setLocalAvatarPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [form.avatar_file]);

  const handleAvatarInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onAvatarFileChange(file);
  };

  const clearAvatar = () => {
    onAvatarFileChange(null);
    if (avatarInputRef.current) avatarInputRef.current.value = '';
  };

  return (
    <div className="space-y-5">
      <section className="flex flex-col gap-4 rounded-[24px] border border-border bg-surface-soft p-4 sm:flex-row sm:items-center">
        <EmployeeAvatar
          name={form.name || 'Nuevo empleado'}
          imageUrl={localAvatarPreviewUrl ?? form.avatar_url}
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-fg-strong">
            {form.name.trim() || 'Nuevo miembro del equipo'}
          </p>
          <p className="mt-1 text-xs text-muted">
            La fotografía es opcional; si no agregas una, usaremos sus iniciales.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border-strong bg-surface px-3 py-2.5 text-xs font-semibold text-fg transition hover:border-accent hover:text-accent">
            <Upload className="h-4 w-4" />
            {form.avatar_file ? 'Cambiar foto' : 'Subir foto'}
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleAvatarInputChange}
              className="hidden"
            />
          </label>
          {form.avatar_file ? (
            <button
              type="button"
              onClick={clearAvatar}
              aria-label="Quitar foto seleccionada"
              className="grid h-10 w-10 place-items-center rounded-xl border border-border-strong bg-surface text-muted transition hover:text-danger"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </section>

      <section className="rounded-[24px] border border-border bg-surface-panel p-5">
        <div className="mb-4 flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-accent-soft text-accent">
            <Camera className="h-4 w-4" />
          </span>
          <div>
            <h3 className="font-semibold text-fg-strong">Información del profesional</h3>
            <p className="text-xs text-muted">Datos básicos para identificarlo y contactarlo.</p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label htmlFor="employee-name" className="space-y-1.5 text-sm font-medium text-fg-label">
            <span>Nombre completo</span>
            <input
              id="employee-name"
              value={form.name}
              onChange={(event) => onNameChange(event.target.value)}
              className="h-12 w-full rounded-2xl border border-border bg-surface px-4 text-sm outline-none transition focus:border-accent"
              placeholder="Ej: Ana López"
              required
              maxLength={120}
            />
          </label>

          <label htmlFor="employee-email" className="space-y-1.5 text-sm font-medium text-fg-label">
            <span>Correo electrónico para avisos de citas</span>
            <input
              id="employee-email"
              type="email"
              value={form.email}
              onChange={(event) => onEmailChange(event.target.value)}
              className="h-12 w-full rounded-2xl border border-border bg-surface px-4 text-sm outline-none transition focus:border-accent"
              placeholder="empleado@empresa.com"
              required
              maxLength={255}
            />
          </label>
        </div>

        <PhoneField
          idPrefix="employee-phone"
          label="Teléfono"
          countryIso2={form.phone_country_iso2}
          nationalNumber={form.phone_national_number}
          onCountryChange={onPhoneCountryChange}
          onNationalNumberChange={onPhoneNationalNumberChange}
          onClear={onClearPhone}
          helperText="Opcional. Selecciona el país e ingresa el número sin repetir el prefijo."
          legacyValue={form.phone_legacy}
          wrapperClassName="mt-4"
          selectTriggerClassName="border-border bg-surface"
          inputClassName="border-border bg-surface outline-none focus:border-accent"
        />
      </section>

      {isEditing ? (
        <label
          className={`flex cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 transition ${
            form.is_active ? 'border-accent bg-accent-soft' : 'border-border bg-surface'
          }`}
        >
          <span>
            <strong className="block text-sm text-fg-strong">Profesional activo</strong>
            <span className="mt-1 block text-xs text-muted">
              Puede recibir asignaciones y aparecer en la agenda del negocio.
            </span>
          </span>
          <input
            type="checkbox"
            checked={form.is_active}
            disabled={individual}
            onChange={(event) => onIsActiveChange(event.target.checked)}
            className="h-5 w-5 accent-[var(--accent)]"
          />
        </label>
      ) : null}
    </div>
  );
}
