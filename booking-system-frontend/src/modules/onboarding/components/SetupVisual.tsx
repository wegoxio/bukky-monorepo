import layout from './onboarding-layout.module.css';
import styles from './setup.module.css';

export function SetupProgress({
  steps,
  current,
  busy = false,
  onSelect,
}: {
  steps: string[];
  current: number;
  busy?: boolean;
  onSelect?: (index: number) => void;
}) {
  const percent = Math.round((current / steps.length) * 100);
  return (
    <nav aria-label="Progreso de configuración">
      <div className={layout.progressMeta}>
        <span>
          Paso {current + 1} de {steps.length}
        </span>
        <span>{percent}% completado</span>
      </div>
      <div
        role="progressbar"
        aria-label="Configuración completada"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className={layout.progressTrack}
      >
        <div className={styles.progress} style={{ width: `${percent}%` }} />
      </div>
      <ol className={layout.steps}>
        {steps.map((step, index) => (
          <li key={step}>
            <button
              type="button"
              disabled={busy || index >= current || !onSelect || index === 0}
              onClick={() => onSelect?.(index)}
              aria-current={index === current ? 'step' : undefined}
              className={`${layout.stepButton} ${index < current ? layout.completed : ''}`}
            >
              <span className={layout.stepNumber}>{index < current ? '✓' : index + 1}</span>
              {step}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function SetupIllustration({
  kind = 'location',
}: {
  kind?: 'location' | 'hours' | 'service' | 'person' | 'ready' | 'account';
}) {
  return (
    <svg
      viewBox="0 0 180 140"
      aria-hidden="true"
      className="h-16 w-20 shrink-0 text-accent sm:h-20 sm:w-28"
    >
      <ellipse cx="90" cy="124" rx="68" ry="8" fill="currentColor" opacity=".1" />
      <circle cx="88" cy="65" r="53" fill="currentColor" opacity=".08" />
      {kind === 'location' ? (
        <g stroke="currentColor" strokeWidth="3" strokeLinejoin="round">
          <path d="M26 61h111v59H26z" fill="white" />
          <path d="M21 61l16-30h88l17 30z" fill="#f1e7ff" />
          <path
            d="M49 32v29m23-29v29m23-29v29m23-29v29M47 120V83h30v37m20-36h23v18H97z"
            fill="none"
          />
          <path d="M157 39c0 18-21 35-21 35s-21-17-21-35a21 21 0 1142 0z" fill="currentColor" />
          <circle cx="136" cy="39" r="7" fill="white" stroke="none" />
        </g>
      ) : kind === 'hours' ? (
        <g stroke="currentColor" strokeWidth="3" strokeLinecap="round">
          <rect x="30" y="29" width="102" height="88" rx="12" fill="white" />
          <path d="M30 54h102M53 20v20m55-20v20" />
          <path d="M50 72h13m12 0h13M50 91h13" />
          <circle cx="126" cy="90" r="28" fill="#f1e7ff" />
          <path d="M126 72v19l12 7" fill="none" />
        </g>
      ) : kind === 'person' || kind === 'account' ? (
        <g stroke="currentColor" strokeWidth="3">
          <rect x="37" y="23" width="106" height="98" rx="15" fill="white" />
          <circle cx="89" cy="57" r="17" fill="#f1e7ff" />
          <path d="M57 105c0-34 64-34 64 0" fill="#f1e7ff" />
          <circle cx="141" cy="100" r="21" fill="currentColor" />
          <path d="m131 100 7 7 13-15" fill="none" stroke="white" />
        </g>
      ) : (
        <g stroke="currentColor" strokeWidth="3" strokeLinecap="round">
          <rect x="39" y="25" width="98" height="98" rx="12" fill="white" />
          <path d="M59 49h57M59 65h39M59 81h23" />
          <circle cx="133" cy="97" r="27" fill="currentColor" />
          {kind === 'ready' ? (
            <path d="m119 97 10 10 19-22" stroke="white" fill="none" />
          ) : (
            <path d="M133 83v28m-14-14h28" stroke="white" />
          )}
        </g>
      )}
      <path d="m19 15 3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#f6cf45" />
    </svg>
  );
}

export function businessSetupSteps(mode: 'SOLO_PROVIDER' | 'TEAM') {
  return [
    'Tu sucursal',
    'Horario de apertura',
    ...(mode === 'TEAM' ? ['Quién atiende'] : []),
    'Tu primer servicio',
    'Métodos de pago',
    'Precios del servicio',
    'Tu disponibilidad',
    'Revisar y abrir',
  ];
}
