import type { ProjectDocument } from '../document/types';
import { produceStatePatches, type Draft } from './immer';
import type { Command } from './types';

/** Creates an Immer-backed Command whose edits produce forward and inverse patches. */
export function createCommand(
  id: string,
  label: string,
  recipe: (draft: Draft<ProjectDocument>) => void,
): Command {
  return {
    id,
    label,
    apply(doc: ProjectDocument) {
      const [nextDoc, patches, inversePatches] = produceStatePatches(doc, recipe);
      return { nextDoc, patches, inversePatches };
    },
  };
}
