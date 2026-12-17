import { useEffect, useState } from 'react';
import { computeTiltFromOrientation, type TiltReading } from './tilt';

type OrientationConstructor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

/** Subscribes to `DeviceOrientationEvent` while `enabled` is true for live level & tilt warnings. */
export function useDeviceTilt(enabled: boolean): {
  readonly reading: TiltReading;
  readonly needsPermission: boolean;
  readonly requestPermission: () => void;
} {
  const [reading, setReading] = useState<TiltReading>(() => computeTiltFromOrientation(null, null));
  const [granted, setGranted] = useState(false);

  const ctor =
    typeof DeviceOrientationEvent !== 'undefined'
      ? (DeviceOrientationEvent as OrientationConstructor)
      : null;
  const needsPermission = Boolean(ctor?.requestPermission) && !granted;

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;
    const onOrientation = (event: DeviceOrientationEvent): void => {
      setReading(computeTiltFromOrientation(event.beta, event.gamma));
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
    };
  }, [enabled, granted]);

  const requestPermission = (): void => {
    if (!ctor?.requestPermission) return;
    void ctor.requestPermission().then((res) => {
      if (res === 'granted') setGranted(true);
    });
  };

  return { reading, needsPermission, requestPermission };
}
