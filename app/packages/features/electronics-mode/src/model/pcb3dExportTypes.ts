import type { NodeId, Vec3 } from '@3da/core';

/** Local contract mirroring `@3da/io`'s `ImportedMesh` so feature packages stay boundary-clean. */
export type ImportedMesh = {
  readonly positionsMm: Float32Array;
  readonly indices: Uint32Array;
  readonly triangleCount: number;
  readonly unitsAssumed: 'mm';
};

/** Local contract mirroring `@3da/kernel`'s `ExtrudeRequest` so feature packages stay boundary-clean. */
export type ExtrudeRequest = {
  readonly profile: {
    readonly id: NodeId;
    readonly closed: true;
    readonly boundsMm: {
      readonly minX: number;
      readonly minY: number;
      readonly maxX: number;
      readonly maxY: number;
    };
    readonly loopsMm: readonly {
      readonly pointsMm: readonly { readonly x: number; readonly y: number }[];
    }[];
    readonly planeOriginMm: Vec3;
    readonly planeNormal: Vec3;
    readonly planeXAxis: Vec3;
  };
  readonly distanceMm: number;
  readonly direction: 'positive';
};
