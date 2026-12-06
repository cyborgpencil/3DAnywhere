import {
  MAX_WORKSPACE_BYTES,
  createDefaultWorkspace,
  parseWorkspace,
  type NodeId,
  type ProjectWorkspace,
} from '@3da/core';
import type { ProjectAdminDeps } from './projectAdmin';
import type { StoredWorkspaceFile } from './types';

export function workspaceFilePath(projectId: NodeId): string {
  return `projects/${projectId}/workspace.json`;
}

/** Reads the live workspace file; a missing, oversized (>256 KB) or damaged file reads as null. */
export async function readProjectWorkspace(
  deps: Pick<ProjectAdminDeps, 'files'>,
  projectId: NodeId,
): Promise<ProjectWorkspace | null> {
  try {
    const raw = await deps.files.readText(workspaceFilePath(projectId));
    if (raw === null || new TextEncoder().encode(raw).byteLength > MAX_WORKSPACE_BYTES) return null;
    const parsed = JSON.parse(raw) as Partial<StoredWorkspaceFile>;
    return parseWorkspace(parsed.workspace);
  } catch {
    return null;
  }
}

/** Atomically writes the live workspace file (temp sibling, then replace), capped at 256 KB. */
export async function writeProjectWorkspace(
  deps: ProjectAdminDeps,
  projectId: NodeId,
  workspace: ProjectWorkspace,
): Promise<void> {
  await deps.runWrite(projectId, 'write-workspace', async () => {
    const savedAt = deps.now();
    let payload = JSON.stringify({ projectId, savedAt, workspace } satisfies StoredWorkspaceFile);
    if (new TextEncoder().encode(payload).byteLength > MAX_WORKSPACE_BYTES) {
      payload = JSON.stringify({
        projectId,
        savedAt,
        workspace: createDefaultWorkspace(workspace.mode),
      } satisfies StoredWorkspaceFile);
    }
    const targetPath = workspaceFilePath(projectId);
    const tempPath = `${targetPath}.tmp-${deps.nextNonce()}`;
    try {
      await deps.files.writeText(tempPath, payload);
      await deps.files.replace(tempPath, targetPath);
    } catch (error) {
      await deps.files.remove(tempPath).catch(() => undefined);
      throw error;
    }
  });
}
