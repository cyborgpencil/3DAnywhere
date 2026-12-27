import { describe, expect, it } from 'vitest';
import { createDocument } from '@3da/core';
import { buildPointCloudData } from './scanParsers';
import {
  buildPrimitiveConeCommands,
  buildPrimitiveSphereCommands,
  buildPrimitiveTorusCommands,
  fitPrimitiveCone,
  fitPrimitiveSphere,
  fitPrimitiveTorus,
} from './scanExtendedPrimitives';

function makeSphereCloud(cx: number, cy: number, cz: number, r: number) {
  const pos: number[] = [];
  for (let lat = 0; lat <= 10; lat += 1) {
    const phi = (lat / 10) * Math.PI;
    for (let lon = 0; lon < 16; lon += 1) {
      const th = (lon / 16) * Math.PI * 2;
      pos.push(
        cx + r * Math.sin(phi) * Math.cos(th),
        cy + r * Math.sin(phi) * Math.sin(th),
        cz + r * Math.cos(phi),
      );
    }
  }
  return buildPointCloudData(new Float32Array(pos));
}

function makeConeFrustumCloud(r0: number, r1: number, height: number) {
  const pos: number[] = [];
  for (let zStep = 0; zStep <= 8; zStep += 1) {
    const f = zStep / 8;
    const z = f * height;
    const r = r0 + (r1 - r0) * f;
    for (let i = 0; i < 20; i += 1) {
      const a = (i / 20) * Math.PI * 2;
      pos.push(r * Math.cos(a), r * Math.sin(a), z);
    }
  }
  return buildPointCloudData(new Float32Array(pos));
}

function makeTorusCloud(majorR: number, minorR: number) {
  const pos: number[] = [];
  for (let u = 0; u < 24; u += 1) {
    const th = (u / 24) * Math.PI * 2;
    for (let v = 0; v < 12; v += 1) {
      const ph = (v / 12) * Math.PI * 2;
      const rho = majorR + minorR * Math.cos(ph);
      pos.push(rho * Math.cos(th), rho * Math.sin(th), minorR * Math.sin(ph));
    }
  }
  return buildPointCloudData(new Float32Array(pos));
}

describe('scanExtendedPrimitives (F3.7)', () => {
  it('fits sphere, cone, and torus primitives accurately and emits native Parts commands', () => {
    const doc = createDocument();
    let seq = 1;
    const nextId = () => `ep-${String(seq++)}`;

    const sphere = fitPrimitiveSphere(makeSphereCloud(3, -2, 5, 10), undefined, {
      toleranceMm: 0.4,
    });
    expect(sphere.centerMm.x).toBeCloseTo(3, 1);
    expect(sphere.centerMm.y).toBeCloseTo(-2, 1);
    expect(sphere.centerMm.z).toBeCloseTo(5, 1);
    expect(sphere.radiusMm).toBeCloseTo(10, 1);
    expect(sphere.rmsErrorMm).toBeLessThan(0.1);
    expect(buildPrimitiveSphereCommands(doc, 'sc-1', sphere, nextId).nodeIds).toHaveLength(3);

    const cone = fitPrimitiveCone(makeConeFrustumCloud(4, 12, 16), undefined, { toleranceMm: 0.4 });
    expect(Math.abs(cone.axis.z)).toBeCloseTo(1, 1);
    expect(cone.halfAngleDeg).toBeCloseTo((Math.atan(0.5) * 180) / Math.PI, 0);
    expect(cone.rmsErrorMm).toBeLessThan(0.25);
    expect(buildPrimitiveConeCommands(doc, 'sc-1', cone, nextId).nodeIds).toHaveLength(2);

    const torus = fitPrimitiveTorus(makeTorusCloud(18, 4), undefined, { toleranceMm: 0.5 });
    expect(Math.abs(torus.axis.z)).toBeCloseTo(1, 1);
    expect(torus.majorRadiusMm).toBeCloseTo(18, 0);
    expect(torus.minorRadiusMm).toBeCloseTo(4, 0);
    expect(torus.rmsErrorMm).toBeLessThan(0.25);
    expect(buildPrimitiveTorusCommands(doc, 'sc-1', torus, nextId).nodeIds).toHaveLength(3);
  });
});
