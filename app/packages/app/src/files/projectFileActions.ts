import {
  createDefaultWorkspace,
  renameProjectCommand,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { AppRuntime } from '../runtime';
import { clearImageRegistry, getLiveImageAttachments } from '../images/imageRegistry';
import { reloadProjectImages } from '../images/imageTransfer';
import {
  clearScanRegistry,
  getLiveScanAttachments,
  reloadProjectScans,
} from '../scanMode/scanRegistry';
import {
  clearMeshRegistry,
  getLiveMeshAttachments,
  reloadProjectMeshes,
} from '../meshMode/meshRegistry';
import { saveOpenProjectThumbnail } from '../projectScreen/projectThumbnails';
import { createInitialSketchDocument } from '../runtimeHelpers';
import { requireFileTransfer } from './fileTransferLoader';
import { getImportedBodies, setImportedBodies } from './importRegistry';

export type ShowToast = (text: string, tone?: 'success' | 'warn') => void;

function nextCopyName(name: string, existing: readonly string[]): string {
  const stem = name.replace(/ \(\d+\)$/, '');
  let index = 2;
  let candidate = `${stem} (${String(index)})`;
  while (existing.includes(candidate)) {
    index += 1;
    candidate = `${stem} (${String(index)})`;
  }
  return candidate;
}

/** Saves the open project's pending snapshot, workspace and thumbnail before another one opens. */
async function flushBoth(runtime: AppRuntime): Promise<void> {
  await runtime.launch.flushAutosave('manual');
  await runtime.workspace.flush();
  await saveOpenProjectThumbnail(runtime);
}

/**
 * A blank project matches first launch: Sketch mode with Sketch 1 on XY.
 * `createDocument` alone has no active sketch, and restore then opens Part.
 */
function createBlankProject(runtime: AppRuntime): ProjectDocument {
  return createInitialSketchDocument(runtime.nextId);
}

function openBlankProject(runtime: AppRuntime, next: ProjectDocument): void {
  runtime.workspace.requestRestore(next.id, createDefaultWorkspace('sketch'));
  runtime.store.replaceDocument(next, 'New project');
  setImportedBodies([]);
  clearImageRegistry();
  clearScanRegistry();
  clearMeshRegistry();
}

/** Starts a new empty project (optionally named) after flushing autosave for the previous one. */
export async function startNewProject(runtime: AppRuntime, name?: string): Promise<void> {
  await flushBoth(runtime);
  const blank = createBlankProject(runtime);
  const next: ProjectDocument = name === undefined ? blank : { ...blank, name };
  openBlankProject(runtime, next);
  await runtime.storage.saveProject(next);
}

export async function renameOpenProject(runtime: AppRuntime, name: string): Promise<void> {
  runtime.store.dispatch(renameProjectCommand(name));
  await runtime.storage.saveProject(runtime.store.getDocument());
}

export async function duplicateOpenProject(runtime: AppRuntime): Promise<void> {
  await flushBoth(runtime);
  const current = runtime.store.getDocument();
  const names = (await runtime.storage.listProjects()).map((entry) => entry.name);
  const copy: ProjectDocument = {
    ...current,
    id: runtime.nextId(),
    name: nextCopyName(current.name, names),
  };
  const workspace = runtime.workspace.capture(current.id);
  runtime.store.replaceDocument(copy, 'Duplicate project');
  const attachments = getImportedBodies();
  const imageAttachments = getLiveImageAttachments(current);
  const scanAttachments = getLiveScanAttachments(current);
  const meshAttachments = getLiveMeshAttachments(current);
  setImportedBodies(attachments);
  await runtime.storage.saveProject(copy);
  if (workspace) await runtime.storage.writeWorkspace(copy.id, workspace);
  for (const record of attachments) {
    await runtime.storage.writeAttachment(
      copy.id,
      `${record.bodyId}.${record.format}`,
      record.sourceBytes,
    );
  }
  for (const [path, bytes] of Object.entries(imageAttachments)) {
    await runtime.storage.writeAttachment(copy.id, path, bytes);
  }
  for (const [path, bytes] of Object.entries(scanAttachments)) {
    await runtime.storage.writeAttachment(copy.id, path, bytes);
  }
  for (const [path, bytes] of Object.entries(meshAttachments)) {
    await runtime.storage.writeAttachment(copy.id, path, bytes);
  }
  await reloadProjectImages(runtime.storage, copy);
  await reloadProjectScans(runtime.storage, copy);
  await reloadProjectMeshes(runtime.storage, copy);
}

export type DeleteProjectFromScreenResult = {
  readonly deletedActive: boolean;
  readonly switchedToId: NodeId | null;
  readonly empty: boolean;
};

async function loadStoredProjectIntoRuntime(runtime: AppRuntime, projectId: NodeId): Promise<void> {
  const stored = await runtime.storage.loadProject(projectId);
  if (!stored) {
    throw new Error('That project is no longer in storage.');
  }
  const workspace = await runtime.storage.readWorkspace(projectId);
  runtime.workspace.requestRestore(
    stored.document.id,
    workspace ??
      createDefaultWorkspace(stored.document.activeSketchId !== null ? 'sketch' : 'part'),
  );
  runtime.store.replaceDocument(stored.document, 'Open project');
  await reloadAttachments(runtime, stored.document);
  await reloadProjectImages(runtime.storage, stored.document);
  await reloadProjectScans(runtime.storage, stored.document);
  await reloadProjectMeshes(runtime.storage, stored.document);
  await runtime.storage.markOpened(projectId);
}

export async function deleteOpenProject(runtime: AppRuntime): Promise<void> {
  const id = runtime.store.getDocument().id;
  runtime.workspace.autosave.cancel();
  await runtime.storage.deleteProject(id);
  const next = createBlankProject(runtime);
  openBlankProject(runtime, next);
  await runtime.storage.saveProject(next);
}

/**
 * Permanently deletes a project from storage. When the deleted project was open, switches to the
 * next most recent saved project without flushing the deleted one, or opens an unsaved blank
 * Untitled Sketch project when no saved projects remain.
 */
export async function deleteProjectFromScreen(
  runtime: AppRuntime,
  projectId: NodeId,
): Promise<DeleteProjectFromScreenResult> {
  const wasCurrent = projectId === runtime.store.getDocument().id;
  if (wasCurrent) {
    runtime.workspace.autosave.cancel();
  }
  await runtime.storage.deleteProject(projectId);
  if (!wasCurrent) {
    return { deletedActive: false, switchedToId: null, empty: false };
  }
  const remaining = (await runtime.storage.listProjects())
    .filter((entry) => entry.id !== projectId)
    .sort((a, b) => (b.updatedAt ?? b.lastOpenedAt) - (a.updatedAt ?? a.lastOpenedAt));
  for (const entry of remaining) {
    try {
      await loadStoredProjectIntoRuntime(runtime, entry.id);
      return { deletedActive: true, switchedToId: entry.id, empty: false };
    } catch {
      // Skip unreadable entries and fall through to the next saved project or a blank one.
    }
  }
  const next = createBlankProject(runtime);
  openBlankProject(runtime, next);
  return { deletedActive: true, switchedToId: null, empty: true };
}

export async function openStoredProject(runtime: AppRuntime, projectId: NodeId): Promise<void> {
  await flushBoth(runtime);
  await loadStoredProjectIntoRuntime(runtime, projectId);
}

export async function restoreSnapshot(runtime: AppRuntime, snapshotId: string): Promise<void> {
  const projectId = runtime.store.getDocument().id;
  const snapshot = await runtime.storage.loadSnapshot(projectId, snapshotId);
  if (!snapshot) {
    throw new Error('That snapshot is no longer available.');
  }
  runtime.workspace.requestRestore(
    snapshot.document.id,
    snapshot.workspace ??
      createDefaultWorkspace(snapshot.document.activeSketchId !== null ? 'sketch' : 'part'),
  );
  runtime.store.replaceDocument(snapshot.document, 'Restore snapshot');
  await runtime.storage.saveProject(snapshot.document);
  await reloadAttachments(runtime, snapshot.document);
  await reloadProjectImages(runtime.storage, snapshot.document);
  await reloadProjectScans(runtime.storage, snapshot.document);
  await reloadProjectMeshes(runtime.storage, snapshot.document);
}

async function reloadAttachments(runtime: AppRuntime, doc: ProjectDocument): Promise<void> {
  const names = await runtime.storage.listAttachments(doc.id);
  const meshNames = names.filter((name) => {
    const bodyId = name.split('.')[0] as NodeId;
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
    return (ext === 'stl' || ext === '3mf') && doc.nodes[bodyId]?.kind === 'body';
  });
  if (meshNames.length === 0) {
    setImportedBodies([]);
    return;
  }
  const mod = await requireFileTransfer();
  await mod.reloadMeshAttachments(runtime, doc, meshNames);
}
