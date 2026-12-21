'use client';

import { MeshGradient } from '@paper-design/shaders-react';
import { useEffect, useRef, useState } from 'react';
import styles from './onboarding-layout.module.css';

const colors = ['#f5efff', '#d7c2f4', '#9759ef', '#ece1fa', '#fff8d6'];

export default function OnboardingMesh() {
  const host = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2');
    const supported = Boolean(context);
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    const update = () => setEnabled(supported && !preference.matches);
    const visibility = () => setVisible(!document.hidden);
    update();
    visibility();
    preference.addEventListener('change', update);
    document.addEventListener('visibilitychange', visibility);
    const element = host.current;
    const lost = () => setEnabled(false);
    element?.addEventListener('webglcontextlost', lost, true);
    return () => {
      preference.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', visibility);
      element?.removeEventListener('webglcontextlost', lost, true);
    };
  }, []);
  return (
    <div ref={host} className={styles.mesh}>
      {enabled && (
        <MeshGradient
          colors={colors}
          speed={visible ? 0.12 : 0}
          distortion={0.45}
          swirl={0.12}
          grainMixer={0}
          grainOverlay={0}
          minPixelRatio={1}
          maxPixelCount={700000}
          width="100%"
          height="100%"
        />
      )}
    </div>
  );
}
