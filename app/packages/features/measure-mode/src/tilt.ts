export type TiltStatus = 'unavailable' | 'level' | 'slight' | 'tilted';

export type TiltReading = {
  readonly tiltDeg: number | null;
  readonly status: TiltStatus;
  readonly message: string;
};

/**
 * Computes total off-level tilt in degrees from `DeviceOrientationEvent` (`beta`, `gamma`),
 * supporting both top-down (`~0 deg`) and flipped (`~180 deg`) device orientations.
 */
export function computeTiltFromOrientation(beta: number | null, gamma: number | null): TiltReading {
  if (beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) {
    return {
      tiltDeg: null,
      status: 'unavailable',
      message: 'Tilt sensor unavailable — hold camera square to the part.',
    };
  }
  const bRad = (beta * Math.PI) / 180;
  const gRad = (gamma * Math.PI) / 180;
  // Normal of the screen relative to gravity vector (z-axis): |cos(beta)*cos(gamma)|.
  const nz = Math.min(1, Math.abs(Math.cos(bRad) * Math.cos(gRad)));
  const tiltDeg = (Math.acos(nz) * 180) / Math.PI;
  if (tiltDeg <= 3) {
    return { tiltDeg, status: 'level', message: `Level (${tiltDeg.toFixed(1)} deg)` };
  }
  if (tiltDeg <= 8) {
    return { tiltDeg, status: 'slight', message: `Slight tilt (${tiltDeg.toFixed(1)} deg)` };
  }
  return {
    tiltDeg,
    status: 'tilted',
    message: `Tilted ${tiltDeg.toFixed(1)} deg — hold camera square to the part`,
  };
}
