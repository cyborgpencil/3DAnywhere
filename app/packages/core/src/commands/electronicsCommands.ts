import type { ElectronicsProjectData } from '../document/electronicsTypes';
import { assertValidElectronicsData } from '../document/electronicsValidation';
import { createCommand } from './createCommand';
import { castDraft } from './immer';
import type { Command } from './types';

/** Replaces the document's unified `electronics` model in one undoable command. */
export function setElectronicsDataCommand(
  next: ElectronicsProjectData,
  label = 'Edit electronics',
): Command {
  assertValidElectronicsData(next);
  return createCommand('electronics.setData', label, (draft) => {
    draft.electronics = castDraft(next);
  });
}
