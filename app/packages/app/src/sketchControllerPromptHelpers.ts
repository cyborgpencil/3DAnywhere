import type { AppRuntime } from './runtime';
import { getActiveSketchFromDoc } from './sketchOverlayBuilders';
import type { ProjectDocument } from '@3da/core';
import type { SketchScreenProps } from '@3da/ui';
import { describeBlockedMove, type IdleNodeSnapshot } from '../../features/close-gap/src/index';
import type { PendingLeave } from './useSketchNumberPad';

export function buildLeaveToolPromptProps(
  runtime: AppRuntime,
  pendingLeave: PendingLeave,
  toolLabel: string,
  clearPending: () => void,
): SketchScreenProps['leaveToolPrompt'] {
  const finish = (force: 'apply' | 'discard') => {
    const next = pendingLeave;
    clearPending();
    if (next?.kind === 'activate') {
      runtime.toolManager.activate(next.toolId, { force });
    } else {
      runtime.toolManager.deactivate({ force });
    }
  };
  return {
    visible: pendingLeave !== null,
    toolLabel,
    onApplyAndLeave: () => {
      finish('apply');
    },
    onDiscardAndLeave: () => {
      finish('discard');
    },
    onKeepEditing: clearPending,
  };
}

export function buildBlockedMovePromptProps(
  doc: ProjectDocument,
  activeToolId: string | null,
  idleNode: IdleNodeSnapshot,
  runtime: AppRuntime,
  showShortcutBadges = false,
): SketchScreenProps['blockedMovePrompt'] {
  const pending = idleNode.pendingBlockedFix;
  if (!pending || activeToolId !== null || doc.activeSketchId !== pending.sketchId) {
    return undefined;
  }
  const sketch = getActiveSketchFromDoc(doc);
  const desc = describeBlockedMove(sketch, pending.blockerIds, doc.units);
  if (!desc.primaryBlockerId) return undefined;
  return {
    visible: true,
    promptPrefix: desc.promptPrefix,
    promptHighlight: desc.promptHighlight,
    promptSuffix: desc.promptSuffix,
    showShortcutBadges,
    onApplyFix: () => {
      runtime.idleNodeController.applyPendingBlockedFix();
    },
    onNotNow: () => {
      runtime.idleNodeController.dismissPendingBlockedFix();
    },
  };
}
