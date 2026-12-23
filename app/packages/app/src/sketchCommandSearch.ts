import { isFeatureEnabled } from '@3da/core';
import type { OpenMenuKind } from '@3da/ui';
import { COMMAND_CATALOG } from './commandCatalog';
import { MODE_REGISTRY, collectModeCommands } from './modes/registry';

export type CommandSearchContext = {
  readonly desktop: boolean;
  readonly hasSketch: boolean;
  readonly solidCount: number;
  readonly canBridge: boolean;
  readonly canBreakLink?: boolean | undefined;
};

const SKETCH_ONLY_COMMANDS = new Set([
  'tool.dimension',
  'sketch.construct',
  'sketch.changePlane',
  'tool.project',
  'tool.offset',
  'tool.trim',
  'tool.mirror',
  'tool.hatch',
  'tool.strokeOutline',
  'tool.combineRegions',
  'svg.export',
  'draw.toMesh',
]);

const SINGLE_BODY_COMMANDS = new Set([
  'tool.fillet',
  'tool.chamfer',
  'tool.hole',
  'tool.split',
  'tool.shell',
  'tool.draft',
  'tool.pattern',
  'tool.circPattern',
  'tool.mirrorBody',
  'tool.pushPull',
]);

function disabledReasonFor(id: string, ctx: CommandSearchContext): string | undefined {
  if (id === 'tool.boolean' && ctx.solidCount < 2) return 'Needs 2 solid bodies';
  if (SINGLE_BODY_COMMANDS.has(id) && ctx.solidCount < 1) return 'Select a body in Part mode';
  if (id === 'tool.bridge' && !ctx.canBridge) return 'Needs 2 nodes';
  if (!ctx.hasSketch && SKETCH_ONLY_COMMANDS.has(id)) return 'Open a sketch first';
  if (id === 'tool.break-link' && ctx.canBreakLink === false) return 'Select a linked projection';
  return undefined;
}

export function commandSearchFor(
  ui: {
    readonly setOpenMenu: (menu: OpenMenuKind) => void;
    readonly aux: {
      readonly runCommand: (id: string) => void;
      readonly recentIds?: readonly string[] | undefined;
    };
  },
  desktopOrCtx: boolean | CommandSearchContext,
) {
  const ctx: CommandSearchContext =
    typeof desktopOrCtx === 'boolean'
      ? {
          desktop: desktopOrCtx,
          hasSketch: true,
          solidCount: 2,
          canBridge: true,
          canBreakLink: true,
        }
      : desktopOrCtx;
  const drawEnabled = isFeatureEnabled('drawMode');
  const seen = new Set(COMMAND_CATALOG.map((cmd) => cmd.id));
  const dynamicModeCommands = collectModeCommands(MODE_REGISTRY).filter((cmd) => !seen.has(cmd.id));
  const combined =
    dynamicModeCommands.length > 0 ? [...COMMAND_CATALOG, ...dynamicModeCommands] : COMMAND_CATALOG;
  const catalog = drawEnabled
    ? combined
    : combined.filter(
        (command) =>
          command.id !== 'draw.layers' &&
          command.id !== 'draw.document' &&
          command.id !== 'draw.toMesh',
      );
  const visible = ctx.desktop
    ? catalog
    : catalog.filter((command) => !command.id.startsWith('svg.'));
  return {
    commands: visible.map((command) => {
      const reason = disabledReasonFor(command.id, ctx);
      return reason ? { ...command, disabled: true, disabledReason: reason } : command;
    }),
    recentIds: ui.aux.recentIds,
    onRun: (id: string) => {
      ui.setOpenMenu('none');
      ui.aux.runCommand(id);
    },
    onClose: () => {
      ui.setOpenMenu('none');
    },
  };
}
