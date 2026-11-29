import { createCommand } from './createCommand';
import type { Command } from './types';

/** Renames the open project. The name is trimmed; empty names are rejected. */
export function renameProjectCommand(name: string): Command {
  const trimmed = name.trim();
  return createCommand('project.rename', 'Rename project', (draft) => {
    if (trimmed.length === 0) {
      throw new Error('Project name cannot be empty.');
    }
    draft.name = trimmed;
  });
}
