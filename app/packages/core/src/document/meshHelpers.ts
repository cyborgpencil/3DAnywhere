import { MESH_MAX_COUNT } from './meshTypes';
import type { BodyGeometryKind, MeshRef, MeshSourceKind } from './meshTypes';
import type { BodyNode, DocumentNode, ProjectDocument } from './types';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SOURCE_KINDS = new Set<MeshSourceKind>(['primitive', 'import', 'converted']);
const GEOMETRY_KINDS = new Set<BodyGeometryKind>(['brep', 'mesh']);

/** True for a body node whose geometry is an editable polygon mesh. */
export function isMeshBody(node: DocumentNode | undefined): node is BodyNode & {
  readonly geometry: 'mesh';
  readonly meshRef: MeshRef;
} {
  return node?.kind === 'body' && node.geometry === 'mesh' && node.meshRef !== undefined;
}

/** Every mesh body in the document, in node-map order. */
export function getMeshBodies(doc: ProjectDocument): readonly BodyNode[] {
  return Object.values(doc.nodes).filter((node): node is BodyNode => isMeshBody(node));
}

/** Path of the binary payload of a mesh inside a `.3da` archive. */
export function meshAttachmentPath(meshId: string): string {
  return `meshes/${meshId}.bin`;
}

/** Validates the optional mesh fields of a body; throws on corrupt or hostile values. */
export function assertValidBodyGeometry(node: BodyNode): void {
  if (node.geometry !== undefined && !GEOMETRY_KINDS.has(node.geometry)) {
    throw new Error('Body has an invalid geometry kind.');
  }
  if (node.sourceKind !== undefined && !SOURCE_KINDS.has(node.sourceKind)) {
    throw new Error('Mesh body has an invalid source kind.');
  }
  if (node.geometry !== 'mesh') {
    if (node.meshRef !== undefined) throw new Error('Only mesh bodies may carry a mesh reference.');
    return;
  }
  const ref: unknown = node.meshRef;
  if (typeof ref !== 'object' || ref === null) throw new Error('Mesh body has no mesh reference.');
  const { id, version } = ref as Record<string, unknown>;
  if (typeof id !== 'string' || id.length === 0 || id.length > 128 || FORBIDDEN_KEYS.has(id)) {
    throw new Error('Mesh body has an invalid mesh id.');
  }
  if (/[\\/]/.test(id) || id.includes('..')) throw new Error('Mesh body has an invalid mesh id.');
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
    throw new Error('Mesh body has an invalid mesh version.');
  }
}

/** Counts mesh bodies and throws when the project exceeds the mesh limit. */
export function assertMeshBodyCount(count: number): void {
  if (count > MESH_MAX_COUNT) {
    throw new Error(`Project exceeds the ${String(MESH_MAX_COUNT)}-mesh limit.`);
  }
}
