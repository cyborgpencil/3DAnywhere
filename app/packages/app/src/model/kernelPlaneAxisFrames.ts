import type { NodeId, ProjectDocument } from '@3da/core';
import type { KernelAxisFrame, KernelPlaneFrame } from '@3da/kernel';

/** Collects construction plane and axis frames referenced by kernel solid features. */
export function collectPlaneAndAxisFrames(doc: ProjectDocument): {
  readonly planes: Record<NodeId, KernelPlaneFrame>;
  readonly axes: Record<NodeId, KernelAxisFrame>;
} {
  const planes: Record<NodeId, KernelPlaneFrame> = {};
  const axes: Record<NodeId, KernelAxisFrame> = {};
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'plane') {
      planes[node.id] = {
        originMm: node.originMm,
        normal: node.normal,
        xAxis: node.xAxis,
      };
    } else if (node.kind === 'axis') {
      axes[node.id] = {
        originMm: node.originMm,
        direction: node.direction,
      };
    }
  }
  return { planes, axes };
}
