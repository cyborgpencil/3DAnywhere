import { describe, expect, it } from 'vitest';
import type { KernelEdgeInfo, KernelFaceInfo } from '../protocol/types';
import {
  assignSplitRoleSuffixes,
  baseRoleName,
  buildTopoSignatureForEdge,
  buildTopoSignatureForFace,
  classifyBrokenRef,
  computeDagFeaturePrevHash,
  normalizePointInBox,
  resolveTopoEdge,
  resolveTopoFace,
} from './topoNaming';

describe('topoNaming', () => {
  it('normalizes centroids within bounding boxes and safely handles zero-span axes', () => {
    expect(
      normalizePointInBox(
        { x: 10, y: 15, z: 5 },
        { min: { x: 0, y: 0, z: 5 }, max: { x: 40, y: 30, z: 5 } },
      ),
    ).toEqual({ x: 0.25, y: 0.5, z: 0.5 });
    expect(baseRoleName('side:e1#12')).toBe('side:e1');
  });

  it('disambiguates coplanar split faces with deterministic centroid-ordered #0/#1 suffixes', () => {
    const unsplit: KernelFaceInfo[] = [
      {
        faceId: 1,
        sourceFeatureId: 'ex-1',
        role: 'cap:end',
        planar: true,
        geomType: 'plane',
        normalizedCentroid: { x: 0.5, y: 0.5, z: 1 },
      },
    ];
    expect(assignSplitRoleSuffixes(unsplit)[0]?.role).toBe('cap:end');

    const split: KernelFaceInfo[] = [
      {
        faceId: 10,
        sourceFeatureId: 'ex-1',
        role: 'side:s1',
        planar: true,
        geomType: 'plane',
        normalizedCentroid: { x: 0.8, y: 0.5, z: 0.5 },
      },
      {
        faceId: 11,
        sourceFeatureId: 'ex-1',
        role: 'side:s1',
        planar: true,
        geomType: 'plane',
        normalizedCentroid: { x: 0.2, y: 0.5, z: 0.5 },
      },
    ];
    const suffixed = assignSplitRoleSuffixes(split);
    expect(suffixed.find((f) => f.faceId === 11)?.role).toBe('side:s1#0');
    expect(suffixed.find((f) => f.faceId === 11)?.splitIndex).toBe(0);
    expect(suffixed.find((f) => f.faceId === 10)?.role).toBe('side:s1#1');
    expect(suffixed.find((f) => f.faceId === 10)?.splitIndex).toBe(1);

    const splitFace10 = suffixed.find((f) => f.faceId === 10);
    expect(splitFace10).toBeDefined();
    if (!splitFace10) return;
    const topo1 = buildTopoSignatureForFace(splitFace10);
    expect(
      resolveTopoFace({ featureId: 'ex-1', role: 'side:s1', topo: topo1 }, suffixed)?.faceId,
    ).toBe(10);
  });

  it('falls back to normalized geometric-topological signatures on face and edge re-indexing', () => {
    const face: KernelFaceInfo = {
      faceId: 99,
      sourceFeatureId: 'cut-new',
      role: 'wall:new',
      planar: true,
      geomType: 'plane',
      plane: {
        originMm: { x: 30, y: 22.5, z: 35 },
        normal: { x: 0, y: 0, z: 1 },
        xAxis: { x: 1, y: 0, z: 0 },
      },
      normalizedCentroid: { x: 0.52, y: 0.5, z: 1 },
    };
    const matchedFace = resolveTopoFace(
      {
        featureId: 'ex-old',
        role: 'cap:end',
        topo: {
          version: 1,
          geomType: 'plane',
          normal: { x: 0, y: 0, z: 1 },
          normalizedCentroid: { x: 0.5, y: 0.5, z: 1 },
        },
      },
      [face],
    );
    expect(matchedFace?.faceId).toBe(99);

    const edges: KernelEdgeInfo[] = [
      {
        edgeId: 201,
        featureId: 'ex-1',
        roleA: 'cap:end#1',
        roleB: 'side:s1#0',
        normalizedCentroid: { x: 0.5, y: 0, z: 1 },
        tangent: { x: 1, y: 0, z: 0 },
      },
      {
        edgeId: 202,
        featureId: 'ex-1',
        roleA: 'cap:end#0',
        roleB: 'side:s3',
        normalizedCentroid: { x: 0.5, y: 1, z: 1 },
        tangent: { x: 1, y: 0, z: 0 },
      },
    ];
    const sig = buildTopoSignatureForEdge({
      edgeId: 10,
      featureId: 'ex-1',
      roleA: 'cap:end',
      roleB: 'side:s1',
      normalizedCentroid: { x: 0.5, y: 0, z: 1 },
      tangent: { x: 1, y: 0, z: 0 },
    });
    expect(
      resolveTopoEdge({ featureId: 'ex-1', roleA: 'cap:end', roleB: 'side:s1', topo: sig }, edges)
        ?.edgeId,
    ).toBe(201);
  });

  it('scopes DAG cache hashes strictly to parent keys', () => {
    const keys = new Map<string, string>([
      ['ex-1', 'ex-1:hashA'],
      ['ex-2', 'ex-2:hashB'],
    ]);
    expect(computeDagFeaturePrevHash('ex-2', { 'ex-1': [], 'ex-2': [] }, keys, 'seq')).toBe(
      'dag:root',
    );
    expect(computeDagFeaturePrevHash('hol-1', { 'hol-1': ['cut-1', 'ex-1'] }, keys, 'seq')).toBe(
      'dag:cut-1=missing|ex-1=ex-1:hashA',
    );
  });

  it('classifies kernel not-found/invalid-input errors into structured brokenRef kinds', () => {
    expect(classifyBrokenRef({ code: 'not-found', message: 'Edge missing on Ex1' })?.kind).toBe(
      'edge',
    );
    expect(
      classifyBrokenRef({ code: 'not-found', message: 'Target face plane was deleted' })?.kind,
    ).toBe('face');
    expect(
      classifyBrokenRef({ code: 'invalid-input', message: 'Profile sk-1 not found' })?.kind,
    ).toBe('sketch');
    expect(classifyBrokenRef({ code: 'not-found', message: 'Target body missing' })?.kind).toBe(
      'body',
    );
    expect(classifyBrokenRef({ code: 'cancelled', message: 'Face missing' })).toBeUndefined();
  });
});
