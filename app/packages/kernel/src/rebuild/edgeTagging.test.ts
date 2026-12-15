import { describe, expect, it } from 'vitest';
import { computeTangentChains, type EdgeTangentSample } from './edgeTagging';

describe('edgeTagging O(E) computeTangentChains', () => {
  it('groups G1 tangent-continuous segments across arbitrary orientation and preserves corners', () => {
    const samples: EdgeTangentSample[] = [
      {
        edgeId: 1,
        start: { x: 0, y: 0, z: 0 },
        end: { x: 10, y: 0, z: 0 },
        startTan: { x: 1, y: 0, z: 0 },
        endTan: { x: 1, y: 0, z: 0 },
      },
      {
        edgeId: 2,
        start: { x: 20, y: 0, z: 0 },
        end: { x: 10, y: 0, z: 0 },
        startTan: { x: -1, y: 0, z: 0 },
        endTan: { x: -1, y: 0, z: 0 },
      },
      {
        edgeId: 3,
        start: { x: 20, y: 0, z: 0 },
        end: { x: 20, y: 10, z: 0 },
        startTan: { x: 0, y: 1, z: 0 },
        endTan: { x: 0, y: 1, z: 0 },
      },
    ];
    const chains = computeTangentChains(samples);
    expect(chains.get(1)).toEqual([2]);
    expect(chains.get(2)).toEqual([1]);
    expect(chains.get(3)).toBeUndefined();
  });

  it('handles 5,000 edges in O(E) time (< 350 ms)', () => {
    const samples: EdgeTangentSample[] = [];
    for (let ring = 0; ring < 100; ring += 1) {
      for (let i = 0; i < 50; i += 1) {
        const a0 = (2 * Math.PI * i) / 50;
        const a1 = (2 * Math.PI * (i + 1)) / 50;
        const z = ring * 5;
        samples.push({
          edgeId: ring * 50 + i + 1,
          start: { x: Math.cos(a0) * 100, y: Math.sin(a0) * 100, z },
          end: { x: Math.cos(a1) * 100, y: Math.sin(a1) * 100, z },
          startTan: { x: -Math.sin(a0), y: Math.cos(a0), z: 0 },
          endTan: { x: -Math.sin(a1), y: Math.cos(a1), z: 0 },
        });
      }
    }
    const t0 = performance.now();
    const chains = computeTangentChains(samples);
    const dt = performance.now() - t0;
    expect(dt).toBeLessThan(350);
    expect(chains.get(1)?.length).toBe(49);
  });
});
