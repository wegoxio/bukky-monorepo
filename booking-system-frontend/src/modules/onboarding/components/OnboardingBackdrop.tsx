'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { Component, type ReactNode } from 'react';
import styles from './onboarding-layout.module.css';

const AnimatedMesh = dynamic(() => import('./OnboardingMesh'), { ssr: false });

class MeshFallback extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Lives in the root layout so activation → setup and step changes keep one canvas. */
export default function OnboardingBackdrop() {
  const pathname = usePathname();
  if (pathname !== '/activate-account' && pathname !== '/setup') return null;
  return (
    <div className={styles.backdrop} aria-hidden="true" data-onboarding-backdrop>
      <MeshFallback>
        <AnimatedMesh />
      </MeshFallback>
    </div>
  );
}
