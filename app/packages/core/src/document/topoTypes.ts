import type { NodeId } from './ids';

export type TopoVec3 = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
};

export type TopoGeomKind = 'plane' | 'cylinder' | 'cone' | 'sphere' | 'torus' | 'other';

/**
 * Geometric-topological fallback fingerprint attached to `FacePlaneSource` and `EdgeRef` (Schema 15+).
 * Survives upstream face splitting and edge re-indexing when role names alone are ambiguous.
 */
export type TopoSignature = {
  readonly version: 1;
  readonly geomType?: TopoGeomKind | undefined;
  readonly normal?: TopoVec3 | undefined;
  readonly normalizedCentroid?: TopoVec3 | undefined;
  readonly adjacentRoles?: readonly string[] | undefined;
  readonly splitIndex?: number | undefined;
};

export type FacePlaneSource = {
  readonly kind: 'face';
  readonly featureId: NodeId;
  readonly role: string;
  readonly topo?: TopoSignature | undefined;
};

/** Stable reference to an edge shared by two role-tagged faces of the same Extrude or Cut. */
export type EdgeRef = {
  readonly featureId: NodeId;
  readonly roleA: string;
  readonly roleB: string;
  readonly topo?: TopoSignature | undefined;
};

/** The body edge a linked projected sketch entity follows (Project with Link, `mt-05`). */
export type ProjectedFrom = {
  readonly ref: EdgeRef;
  /** The edge is gone after a rebuild: the entity stays where it was as a fixed copy (amber). */
  readonly stale?: boolean | undefined;
};
