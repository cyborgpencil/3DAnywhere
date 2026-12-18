import type { LeftRailPartAction } from '@3da/ui';

export type MeshToolId =
  'add' | 'extrude' | 'subdivide' | 'merge' | 'delete' | 'boolean' | 'relief';

export type MeshModeRailState = {
  readonly activeTool: MeshToolId | null;
  readonly meshCount: number;
  readonly selectedFaceCount: number;
  readonly selectedVertexCount: number;
  readonly selectedEdgeCount: number;
  readonly hasActiveMesh: boolean;
};

export type MeshModeRailHandlers = MeshModeRailState & {
  readonly onOpenAdd: () => void;
  readonly onOpenExtrude: () => void;
  readonly onOpenSubdivide: () => void;
  readonly onOpenMerge: () => void;
  readonly onDeleteSelected: () => void;
  readonly onOpenBoolean: () => void;
  readonly onOpenRelief?: () => void;
};

function meshAction(
  id: string,
  testId: string,
  label: string,
  tooltipLabel: string,
  icon: LeftRailPartAction['icon'],
  shortcut: string | undefined,
  enabled: boolean,
  active: boolean,
  disabledReason: string,
  onTap: () => void,
): LeftRailPartAction {
  return {
    id,
    testId,
    label,
    tooltipLabel,
    icon,
    ...(shortcut ? { shortcut } : {}),
    enabled,
    active,
    disabledReason,
    onTap,
  };
}

function buildSecondaryMeshRailActions(
  h: MeshModeRailHandlers,
  hasAnySub: boolean,
): readonly LeftRailPartAction[] {
  return [
    meshAction(
      'mesh.delete',
      'rail-mesh-delete',
      'Delete',
      'Delete selected mesh elements',
      'trash',
      'X',
      h.hasActiveMesh && (hasAnySub || h.meshCount > 0),
      false,
      'Select vertices, edges, faces, or a mesh body first',
      h.onDeleteSelected,
    ),
    meshAction(
      'mesh.boolean',
      'rail-mesh-boolean',
      'Bool',
      'Mesh Boolean (Union, Subtract, Intersect)',
      'boolean',
      undefined,
      h.meshCount >= 2,
      h.activeTool === 'boolean',
      'Add at least 2 mesh bodies for Boolean',
      h.onOpenBoolean,
    ),
    meshAction(
      'mesh.relief',
      'rail-mesh-relief',
      'Relief',
      'Create 3D relief mesh from color image depth map',
      'shell',
      undefined,
      true,
      h.activeTool === 'relief',
      '',
      h.onOpenRelief ?? h.onOpenAdd,
    ),
  ];
}

/** Builds the Mesh Mode (Alt+3) left-rail actions in Blender order. */
export function buildMeshModeRailActions(h: MeshModeRailHandlers): readonly LeftRailPartAction[] {
  const hasAnySub = h.selectedFaceCount > 0 || h.selectedEdgeCount > 0 || h.selectedVertexCount > 0;
  return [
    meshAction(
      'mesh.add',
      'rail-mesh-add',
      'Add',
      'Add mesh primitive',
      'plus',
      'Shift+A',
      true,
      h.activeTool === 'add',
      '',
      h.onOpenAdd,
    ),
    meshAction(
      'mesh.extrude',
      'rail-mesh-extrude',
      'Extrude',
      'Extrude selected mesh faces',
      'extrude',
      'E',
      h.hasActiveMesh && h.selectedFaceCount > 0,
      h.activeTool === 'extrude',
      h.hasActiveMesh ? 'Select at least one mesh face first' : 'Add or convert a mesh first',
      h.onOpenExtrude,
    ),
    meshAction(
      'mesh.subdivide',
      'rail-mesh-subdivide',
      'Subdiv',
      'Subdivide mesh faces',
      'grid',
      undefined,
      h.hasActiveMesh,
      h.activeTool === 'subdivide',
      'Add or convert a mesh first',
      h.onOpenSubdivide,
    ),
    meshAction(
      'mesh.merge',
      'rail-mesh-merge',
      'Merge',
      'Merge mesh vertices',
      'constraint',
      'Alt+M',
      h.hasActiveMesh,
      h.activeTool === 'merge',
      'Add or convert a mesh first',
      h.onOpenMerge,
    ),
    ...buildSecondaryMeshRailActions(h, hasAnySub),
  ];
}
