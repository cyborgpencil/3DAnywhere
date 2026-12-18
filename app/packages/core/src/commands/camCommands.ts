import type { NodeId } from '../document/ids';
import type {
  CamOperation,
  CamProjectData,
  CamSetupRecord,
  CamStockSetup,
  CamTool,
} from '../document/camTypes';
import { createCommand } from './createCommand';
import { castDraft, type Draft } from './immer';
import type { Command } from './types';

function ensureCam(draft: Draft<{ cam?: CamProjectData | undefined }>): Draft<CamProjectData> {
  draft.cam ??= {
    setup: {
      mode: 'bbox-margin',
      marginXyMm: 2,
      marginZTopMm: 1,
      marginZBottomMm: 0,
      wcsOrigin: 'stock-top-center',
      wcsCode: 'G54',
      machine: 'carvera-air',
      safeZMm: 5,
    },
    tools: [],
    operations: [],
  };
  return draft.cam;
}

export function setCamSetupCommand(setup: CamStockSetup): Command {
  return createCommand('cam.setSetup', 'Update CAM Setup', (draft) => {
    const cam = ensureCam(draft);
    cam.setup = castDraft(setup);
  });
}

export function setCamSavedSetupsCommand(args: {
  readonly setup: CamStockSetup;
  readonly setups: readonly CamSetupRecord[];
  readonly activeSetupId: NodeId;
  readonly operations?: readonly CamOperation[] | undefined;
}): Command {
  return createCommand('cam.setSavedSetups', 'Update CAM Saved Setups', (draft) => {
    const cam = ensureCam(draft);
    cam.setup = castDraft(args.setup);
    cam.setups = castDraft([...args.setups]);
    cam.activeSetupId = args.activeSetupId;
    if (args.operations !== undefined) {
      cam.operations = castDraft([...args.operations]);
    }
  });
}

export function upsertCamToolCommand(tool: CamTool): Command {
  return createCommand('cam.upsertTool', `Save tool ${tool.name}`, (draft) => {
    const cam = ensureCam(draft);
    const idx = cam.tools.findIndex((t) => t.id === tool.id);
    if (idx >= 0) cam.tools[idx] = castDraft(tool);
    else cam.tools.push(castDraft(tool));
  });
}

export function upsertCamToolsBatchCommand(tools: readonly CamTool[]): Command {
  return createCommand('cam.upsertToolsBatch', 'Import CAM tools', (draft) => {
    const cam = ensureCam(draft);
    for (const tool of tools) {
      const idx = cam.tools.findIndex((t) => t.id === tool.id || t.toolNumber === tool.toolNumber);
      if (idx >= 0) cam.tools[idx] = castDraft(tool);
      else cam.tools.push(castDraft(tool));
    }
  });
}

export function toggleCamOperationSuppressedCommand(opId: NodeId): Command {
  return createCommand('cam.toggleOpSuppressed', 'Toggle CAM operation', (draft) => {
    const cam = ensureCam(draft);
    const idx = cam.operations.findIndex((o) => o.id === opId);
    const cur = idx >= 0 ? cam.operations[idx] : undefined;
    if (!cur) throw new Error(`CAM operation "${opId}" not found.`);
    cam.operations[idx] = castDraft({ ...cur, suppressed: !cur.suppressed });
  });
}

export function removeCamToolCommand(toolId: NodeId): Command {
  return createCommand('cam.removeTool', 'Remove CAM tool', (draft) => {
    const cam = ensureCam(draft);
    cam.tools = cam.tools.filter((t) => t.id !== toolId);
  });
}

export function addCamOperationCommand(op: CamOperation): Command {
  return createCommand('cam.addOperation', `Add ${op.name}`, (draft) => {
    const cam = ensureCam(draft);
    cam.operations.push(castDraft(op));
  });
}

export function updateCamOperationCommand(
  opId: NodeId,
  patch: Partial<Omit<CamOperation, 'id' | 'kind'>>,
): Command {
  return createCommand('cam.updateOperation', 'Update CAM operation', (draft) => {
    const cam = ensureCam(draft);
    const idx = cam.operations.findIndex((o) => o.id === opId);
    const cur = idx >= 0 ? cam.operations[idx] : undefined;
    if (!cur) throw new Error(`CAM operation "${opId}" not found.`);
    cam.operations[idx] = castDraft({ ...cur, ...patch, id: cur.id, kind: cur.kind });
  });
}

export function removeCamOperationCommand(opId: NodeId): Command {
  return createCommand('cam.removeOperation', 'Remove CAM operation', (draft) => {
    const cam = ensureCam(draft);
    cam.operations = cam.operations.filter((o) => o.id !== opId);
  });
}
