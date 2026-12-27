import { Mesh, ShaderMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { buildHeatmapOverlayMesh, heatmapFingerprint } from './retainedHeatmap';

const TRI_POS = new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0]);
const TRI_IDX = new Uint32Array([0, 1, 2]);

describe('retainedHeatmap zebra shader & fingerprint', () => {
  it('builds a WebGL ShaderMaterial overlay when zebraShader is configured', () => {
    const grp = buildHeatmapOverlayMesh({
      positions: TRI_POS,
      indices: TRI_IDX,
      zebraShader: { stripeCount: 16, angleDeg: 45 },
    });
    expect(grp).not.toBeNull();
    const mesh = grp?.children.find((c): c is Mesh => c instanceof Mesh);
    expect(mesh?.name).toBe('scan-zebra-overlay');
    expect(mesh?.material).toBeInstanceOf(ShaderMaterial);
    const mat = mesh?.material as ShaderMaterial;
    expect(mat.uniforms.uStripeCount?.value).toBe(16);
    expect(mat.uniforms.uAngleRad?.value).toBeCloseTo(Math.PI / 4, 5);
  });

  it('invalidates heatmapFingerprint when zebraShader parameters change', () => {
    const fp1 = heatmapFingerprint({
      positions: TRI_POS,
      indices: TRI_IDX,
      zebraShader: { stripeCount: 10, angleDeg: 0 },
    });
    const fp2 = heatmapFingerprint({
      positions: TRI_POS,
      indices: TRI_IDX,
      zebraShader: { stripeCount: 20, angleDeg: 90 },
    });
    expect(fp1).not.toBe('');
    expect(fp1).not.toBe(fp2);
  });
});
