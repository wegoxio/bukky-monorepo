'use client';
import { useCallback, useState } from 'react';

export type GeolocationPosition = { latitude: number; longitude: number };

/**
 * Solicita la posición del dispositivo. El consumidor decide qué hacer con
 * ella y con el rechazo del permiso, para que el intento automático pueda
 * fallar en silencio.
 */
export function useGeolocation() {
  const [locating, setLocating] = useState(false);

  const request = useCallback(
    (onLocated: (position: GeolocationPosition) => void, onFailure?: () => void) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        onFailure?.();
        return;
      }
      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setLocating(false);
          onLocated({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          });
        },
        () => {
          setLocating(false);
          onFailure?.();
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
      );
    },
    [],
  );

  return { locating, request };
}
