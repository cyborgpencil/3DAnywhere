import {
  createDefaultWorkspace,
  getImageNodes,
  renameProjectCommand,
  type NodeId,
  type ProjectDocument,
} from '@3da/core';
import type { FileMenuProject } from '@3da/ui';
import type { AppRuntime } from '../runtime';
import { clearImageRegistry, getLiveImageAttachments } from '../images/imageRegistry';
import {
  clearScanRegistry,
  getLiveScanAttachments,
  reloadProjectScans,
} from '../scanMode/scanRegistry';
import {
  clearMeshRegistry,
  exportLiveMeshAttachments,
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

async function syncProjectImages(runtime: AppRuntime, doc: ProjectDocument): Promise<void> {
  if (getImageNodes(doc).length === 0) {
    clearImageRegistry();
    return;
  }
  const { reloadProjectImages } = await import('../images/imageTransfer');
  await reloadProjectImages(runtime.storage, doc);
}

/** Saves the open project's pending snapshot, workspace and thumbnail before another one opens. */
async function flushBoth(runtime: AppRuntime): Promise<void> {
  await runtime.launch.flushAutosave('manual');
  await runtime.workspace.flush();
  await saveOpenProjectThumbnail(runtime);
}

async function persistLiveAttachments(
  runtime: AppRuntime,
  targetDoc: ProjectDocument,
  sourceDoc: ProjectDocument,
): Promise<void> {
  const attachments = getImportedBodies();
  const imageAttachments = getLiveImageAttachments(sourceDoc);
  const scanAttachments = getLiveScanAttachments(sourceDoc);
  const meshAttachments = await exportLiveMeshAttachments(sourceDoc);
  setImportedBodies(attachments);
  for (const record of attachments) {
    await runtime.storage.writeAttachment(
      targetDoc.id,
      `${record.bodyId}.${record.format}`,
      record.sourceBytes,
    );
  }
  for (const [path, bytes] of Object.entries(imageAttachments)) {
    await runtime.storage.writeAttachment(targetDoc.id, path, bytes);
  }
  for (const [path, bytes] of Object.entries(scanAttachments)) {
    await runtime.storage.writeAttachment(targetDoc.id, path, bytes);
  }
  for (const [path, bytes] of Object.entries(meshAttachments)) {
    await runtime.storage.writeAttachment(targetDoc.id, path, bytes);
  }
  await syncProjectImages(runtime, targetDoc);
  await reloadProjectScans(runtime.storage, targetDoc);
  await reloadProjectMeshes(runtime.storage, targetDoc);
}

function normalizeProjectName(rawName: string): string {
  const trimmed = rawName.trim().slice(0, 80);
  if (!trimmed) {
    throw new Error('Enter a project name.');
  }
  return trimmed;
}

/** True when the project still has the default blank/untitled placeholder name. */
export function isUntitledProjectName(name: string): boolean {
  const stem = name
    .trim()
    .replace(/\.3da$/i, '')
    .trim()
    .toLowerCase();
  return stem === '' || stem === 'untitled';
}

/** True when `Save` can write directly without prompting for a project name. */
export async function canSaveOpenProjectDirectly(runtime: AppRuntime): Promise<boolean> {
  const doc = runtime.store.getDocument();
  if (isUntitledProjectName(doc.name)) {
    return false;
  }
  const projects = await runtime.storage.listProjects();
  return projects.some((entry) => entry.id === doc.id);
}

/** Lists stored projects ordered newest first for the Save As overwrite list. */
export async function listSavedProjectsForSaveAs(
  runtime: AppRuntime,
): Promise<readonly FileMenuProject[]> {
  const projects = await runtime.storage.listProjects();
  return [...projects]
    .sort((a, b) => (b.updatedAt ?? b.lastOpenedAt) - (a.updatedAt ?? a.lastOpenedAt))
    .map((entry) => ({ id: entry.id, name: entry.name }));
}

/** Saves the currently open project over its stored record in browser storage. */
export async function saveOpenProject(runtime: AppRuntime): Promise<void> {
  await runtime.launch.flushAutosave('manual');
  const doc = runtime.store.getDocument();
  await runtime.storage.saveProject(doc);
  await runtime.workspace.flush();
  await saveOpenProjectThumbnail(runtime);
  await runtime.storage.markOpened(doc.id);
}

/** Saves the open project under a new name (reusing the open id if untitled/unsaved). */
export async function saveOpenProjectAsNew(
  runtime: AppRuntime,
  rawName: string,
  options?: { readonly reuseCurrentIdIfUntitledOrUnsaved?: boolean | undefined },
): Promise<ProjectDocument> {
  const name = normalizeProjectName(rawName);
  const current = runtime.store.getDocument();
  const existing = await runtime.storage.listProjects();
  const isStored = existing.some((entry) => entry.id === current.id);
  if (
    options?.reuseCurrentIdIfUntitledOrUnsaved &&
    (isUntitledProjectName(current.name) || !isStored)
  ) {
    if (current.name !== name) {
      runtime.store.dispatch(renameProjectCommand(name));
    }
    await saveOpenProject(runtime);
    return runtime.store.getDocument();
  }
  const workspace = runtime.workspace.capture(current.id);
  await runtime.launch.cancelPendingAutosave?.();
  runtime.workspace.autosave.cancel();
  runtime.workspace.clearPending();
  const copy: ProjectDocument = {
    ...current,
    id: runtime.nextId(),
    name,
  };
  await runtime.storage.saveProject(copy);
  if (workspace) await runtime.storage.writeWorkspace(copy.id, workspace);
  await persistLiveAttachments(runtime, copy, current);
  runtime.store.replaceDocument(copy, 'Save project as');
  await saveOpenProjectThumbnail(runtime);
  await runtime.storage.markOpened(copy.id);
  return copy;
}

/**
 * Overwrites a stored project cleanly with the current in-memory document, wiping all prior
 * snapshots, stale recovery/workspace state, and foreign attachments of the target project.
 */
export async function saveOpenProjectOverwrite(
  runtime: AppRuntime,
  targetId: NodeId,
  targetName: string,
): Promise<ProjectDocument> {
  const name = normalizeProjectName(targetName);
  const current = runtime.store.getDocument();
  const workspace = runtime.workspace.capture(current.id);
  await runtime.launch.cancelPendingAutosave?.();
  runtime.workspace.autosave.cancel();
  runtime.workspace.clearPending();
  const overwritten: ProjectDocument = {
    ...current,
    id: targetId,
    name,
  };
  await runtime.storage.overwriteProject(overwritten, {
    clearAttachments: targetId !== current.id,
  });
  if (workspace) await runtime.storage.writeWorkspace(targetId, workspace);
  await persistLiveAttachments(runtime, overwritten, current);
  if (targetId !== current.id || current.name !== name) {
    runtime.store.replaceDocument(overwritten, 'Save project as');
  }
  runtime.launch.clearRecoveryForProject?.(targetId);
  await saveOpenProjectThumbnail(runtime);
  await runtime.storage.markOpened(targetId);
  return overwritten;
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
  await runtime.storage.saveProject(copy);
  if (workspace) await runtime.storage.writeWorkspace(copy.id, workspace);
  await persistLiveAttachments(runtime, copy, current);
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
  const snapshots = await runtime.storage.listSnapshots(projectId);
  const latestMeta = snapshots[snapshots.length - 1];
  const latestSnap =
    latestMeta && latestMeta.sequence > stored.acknowledgedSequence
      ? await runtime.storage.loadSnapshot(projectId, latestMeta.id)
      : null;
  const doc = latestSnap?.document ?? stored.document;
  const workspace = latestSnap?.workspace ?? (await runtime.storage.readWorkspace(projectId));
  runtime.workspace.requestRestore(
    doc.id,
    workspace ?? createDefaultWorkspace(doc.activeSketchId !== null ? 'sketch' : 'part'),
  );
  runtime.store.replaceDocument(doc, 'Open project');
  await reloadAttachments(runtime, doc);
  await syncProjectImages(runtime, doc);
  await reloadProjectScans(runtime.storage, doc);
  await reloadProjectMeshes(runtime.storage, doc);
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
  await syncProjectImages(runtime, snapshot.document);
  await reloadProjectScans(runtime.storage, snapshot.document);
  await reloadProjectMeshes(runtime.storage, snapshot.document);
}

async function reloadAttachments(runtime: AppRuntime, doc: ProjectDocument): Promise<void> {
  const names = await runtime.storage.listAttachments(doc.id);
  const meshNames = names.filter((name) => {
    const bodyId = name.split('.')[0] as NodeId;
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
    return (
      (ext === 'stl' || ext === '3mf' || ext === 'step' || ext === 'iges') &&
      doc.nodes[bodyId]?.kind === 'body'
    );
  });
  if (meshNames.length === 0) {
    setImportedBodies([]);
    return;
  }
  const mod = await requireFileTransfer();
  await mod.reloadMeshAttachments(runtime, doc, meshNames);
}
