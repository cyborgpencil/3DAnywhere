import type { NodeId } from '../document/ids';
import { assertValidImageNode } from '../document/imageValidation';
import type { FolderNode, ImageNode, ImagePlacement, ProjectDocument } from '../document/types';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

export const IMAGES_FOLDER_NAME = 'Images';

export type UpdateImagePatch = {
  readonly name?: string | undefined;
  readonly visible?: boolean | undefined;
  readonly locked?: boolean | undefined;
  readonly opacity?: number | undefined;
  readonly mmPerPixel?: number | null | undefined;
  readonly placement?: ImagePlacement | undefined;
};

/** Returns the built-in Images folder node if present in the document. */
export function findImagesFolder(doc: ProjectDocument): FolderNode | undefined {
  for (const node of Object.values(doc.nodes)) {
    if (node.kind === 'folder' && node.role === 'images') {
      return node;
    }
  }
  const root = doc.nodes[doc.rootAssemblyId];
  if (root?.kind !== 'assembly') return undefined;
  for (const childId of root.childIds) {
    const child = doc.nodes[childId];
    if (child?.kind === 'folder' && child.name === IMAGES_FOLDER_NAME) {
      return child;
    }
  }
  return undefined;
}

function ensureImagesFolderDraft(
  draft: Draft<ProjectDocument>,
  folderId: NodeId,
): Draft<FolderNode> {
  const existing = findImagesFolder(draft);
  if (existing) {
    const node = draft.nodes[existing.id];
    if (node?.kind === 'folder') {
      return node;
    }
  }
  const root = draft.nodes[draft.rootAssemblyId];
  if (root?.kind !== 'assembly') {
    throw new Error('Root assembly node is missing.');
  }
  const folder: FolderNode = {
    id: folderId,
    kind: 'folder',
    role: 'images',
    name: IMAGES_FOLDER_NAME,
    parentId: root.id,
    visible: true,
    locked: false,
    childIds: [],
  };
  const drafted = castDraft(folder);
  draft.nodes[folderId] = drafted;
  root.childIds.push(folderId);
  return drafted;
}

/** Ensures the built-in Images folder exists and optionally sets its visibility or lock flags. */
export function ensureImagesFolderCommand(
  folderId: NodeId,
  flags?: { readonly visible?: boolean | undefined; readonly locked?: boolean | undefined },
): Command {
  return createCommand('image.ensureFolder', 'Update Images folder', (draft) => {
    const folder = ensureImagesFolderDraft(draft, folderId);
    if (flags?.visible !== undefined) folder.visible = flags.visible;
    if (flags?.locked !== undefined) folder.locked = flags.locked;
  });
}

/** Adds an ImageNode under the built-in Images folder (creating the folder if missing) in one undo step. */
export function addImageCommand(node: ImageNode, imagesFolderId: NodeId): Command {
  return createCommand('image.add', `Add image "${node.name}"`, (draft) => {
    if (draft.nodes[node.id]) {
      throw new Error(`Node "${node.id}" already exists.`);
    }
    const folder = ensureImagesFolderDraft(draft, imagesFolderId);
    const attached: ImageNode = { ...node, parentId: folder.id };
    assertValidImageNode(attached);
    draft.nodes[attached.id] = castDraft(attached);
    folder.childIds.push(attached.id);
  });
}

/** Updates fields on an existing ImageNode in one undo step. */
export function updateImageCommand(imageId: NodeId, patch: UpdateImagePatch): Command {
  return createCommand('image.update', 'Update image', (draft) => {
    const existing = draft.nodes[imageId];
    if (existing?.kind !== 'image') {
      throw new Error(`Image "${imageId}" does not exist.`);
    }
    const next: ImageNode = {
      ...(existing as ImageNode),
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.visible !== undefined ? { visible: patch.visible } : {}),
      ...(patch.locked !== undefined ? { locked: patch.locked } : {}),
      ...(patch.opacity !== undefined ? { opacity: patch.opacity } : {}),
      ...(patch.mmPerPixel !== undefined ? { mmPerPixel: patch.mmPerPixel } : {}),
      ...(patch.placement !== undefined ? { placement: patch.placement } : {}),
    };
    assertValidImageNode(next);
    draft.nodes[imageId] = castDraft(next);
  });
}

/** Removes an ImageNode from the document tree in one undo step. */
export function removeImageCommand(imageId: NodeId): Command {
  return createCommand('image.remove', 'Remove image', (draft) => {
    const existing = draft.nodes[imageId];
    if (existing?.kind !== 'image') {
      throw new Error(`Image "${imageId}" does not exist.`);
    }
    if (existing.parentId !== null) {
      const parent = draft.nodes[existing.parentId];
      if (
        parent?.kind === 'folder' ||
        parent?.kind === 'component' ||
        parent?.kind === 'assembly'
      ) {
        parent.childIds = parent.childIds.filter((id) => id !== imageId);
      }
    }
    Reflect.deleteProperty(draft.nodes, imageId);
  });
}
