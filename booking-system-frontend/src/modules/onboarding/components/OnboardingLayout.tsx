'use client';

import Image from 'next/image';
import type { ReactNode } from 'react';
import { SetupProgress } from './SetupVisual';
import styles from './onboarding-layout.module.css';

type Props = {
  children: ReactNode;
  steps: string[];
  current: number;
  businessName?: string;
  busy?: boolean;
  onSelect?: (index: number) => void;
  action?: ReactNode;
};

/** Shared presentation only: saving, validation and navigation belong to each flow. */
export default function OnboardingLayout({
  children,
  steps,
  current,
  businessName,
  busy,
  onSelect,
  action,
}: Props) {
  return (
    <div className={styles.layout} data-onboarding-layout>
      <a href="#onboarding-content" className={styles.skip}>
        Ir al formulario
      </a>
      <aside className={styles.brand} aria-label="Tu comienzo en Bukky">
        <div className={styles.brandContent}>
          <div className={styles.logo}>
            <Image
              src="/bukky-logo.svg"
              width={38}
              height={42}
              style={{ height: 'auto' }}
              alt=""
              priority
            />
            <span>Bukky</span>
          </div>
          <div className={styles.intro}>
            <h1>
              Tu negocio. <br />
              Tu tiempo. <br />
              Un buen comienzo.
            </h1>
            <p>Prepara tu espacio, conecta tus servicios y abre la puerta a tu primera reserva.</p>
          </div>
          <SetupProgress steps={steps} current={current} busy={busy} onSelect={onSelect} />
          <p className={styles.brandNote}>Cada paso nos acerca a tu primera cita.</p>
        </div>
      </aside>
      <section className={styles.formPanel} aria-label="Configuración de tu negocio">
        <div className={styles.formInner}>
          <header className={styles.topbar}>
            <span title={businessName}>{businessName || 'Bienvenido a Bukky'}</span>
            {action}
          </header>
          <div id="onboarding-content" tabIndex={-1} className={styles.content}>
            {children}
          </div>
          <footer className={styles.signature}>
            <span aria-hidden="true" /> Hecho para que tu día fluya.
          </footer>
        </div>
      </section>
    </div>
  );
}
