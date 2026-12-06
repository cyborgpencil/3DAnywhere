import { useEffect, useRef } from 'react';
import type { ToolLeaveState } from '@3da/core';

export type OpenMenuKind =
  | 'none'
  | 'snap'
  | 'show'
  | 'settings'
  | 'files'
  | 'features'
  | 'new-sketch'
  | 'change-plane'
  | 'canvas-context'
  | 'command-search'
  | 'shortcut-help';

export type BackUiState = {
  readonly leaveAppPromptOpen: boolean;
  readonly leaveToolPromptOpen: boolean;
  readonly blockedMovePromptOpen?: boolean | undefined;
  readonly numberPadOpen: boolean;
  readonly openMenu: OpenMenuKind;
  readonly activeToolId: string | null;
  readonly canLeave: ToolLeaveState;
};

export type BackAction =
  | 'allow-browser-exit'
  | 'close-leave-app-prompt'
  | 'close-leave-tool-prompt'
  | 'close-blocked-move-prompt'
  | 'close-numpad'
  | 'close-menu'
  | 'prompt-leave-tool'
  | 'leave-tool'
  | 'prompt-leave-app'
  | 'noop';

/**
 * Resolves the Android back gesture / browser Back button order per design/DESIGN.md §14:
 * 1) close an open popup/menu/panel (number pad, snap/show/settings/files/features/new-sketch/context menu, leave-tool/blocked-move prompt)
 * 2) leave the active tool (with Apply / Discard when unapplied work exists)
 * 3) ask before leaving the app (and never trap a second back press once that prompt is open)
 */
export function resolveBackAction(state: BackUiState): BackAction {
  if (state.leaveAppPromptOpen) {
    return 'allow-browser-exit';
  }
  if (state.leaveToolPromptOpen) {
    return 'close-leave-tool-prompt';
  }
  if (state.blockedMovePromptOpen) {
    return 'close-blocked-move-prompt';
  }
  if (state.numberPadOpen) {
    return 'close-numpad';
  }
  if (state.openMenu !== 'none') {
    return 'close-menu';
  }
  if (state.activeToolId !== null) {
    return state.canLeave === 'needs-apply-or-discard' ? 'prompt-leave-tool' : 'leave-tool';
  }
  return 'prompt-leave-app';
}

/**
 * Resolves the hardware keyboard Escape order per design/DESIGN.md §4/§14:
 * closes open panels/menus, else leaves active tool (with Apply/Discard if needed), never quits app.
 */
export function resolveEscapeAction(state: BackUiState): BackAction {
  if (state.leaveAppPromptOpen) {
    return 'close-leave-app-prompt';
  }
  if (state.leaveToolPromptOpen) {
    return 'close-leave-tool-prompt';
  }
  if (state.blockedMovePromptOpen) {
    return 'close-blocked-move-prompt';
  }
  if (state.numberPadOpen) {
    return 'close-numpad';
  }
  if (state.openMenu !== 'none') {
    return 'close-menu';
  }
  if (state.activeToolId !== null) {
    return state.canLeave === 'needs-apply-or-discard' ? 'prompt-leave-tool' : 'leave-tool';
  }
  return 'noop';
}

const BACK_GUARD_KEY = 'threeDaBackGuard';

function hasBackGuardState(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as Readonly<Record<string, unknown>>)[BACK_GUARD_KEY] === true
  );
}

export type UseBackNavigationOptions = {
  readonly getState: () => BackUiState;
  readonly onAction: (action: BackAction) => void;
};

export type BackNavigationControls = {
  readonly confirmLeaveApp: () => void;
  readonly cancelLeaveApp: () => void;
};

/** Installs a single history-state sentinel so browser/Android Back walks the app back stack. */
export function useBackNavigation(options: UseBackNavigationOptions): BackNavigationControls {
  const getStateRef = useRef(options.getState);
  const onActionRef = useRef(options.onAction);
  const allowingExitRef = useRef(false);
  const guardPushedRef = useRef(false);

  useEffect(() => {
    getStateRef.current = options.getState;
    onActionRef.current = options.onAction;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.history === 'undefined') {
      return undefined;
    }
    const pushGuard = (): void => {
      if (!hasBackGuardState(window.history.state)) {
        window.history.pushState({ [BACK_GUARD_KEY]: true }, '');
      }
      guardPushedRef.current = true;
    };
    pushGuard();

    const onPopState = (): void => {
      if (allowingExitRef.current) {
        return;
      }
      const action = resolveBackAction(getStateRef.current());
      onActionRef.current(action);
      if (action === 'allow-browser-exit') {
        allowingExitRef.current = true;
        window.history.back();
        return;
      }
      if (action !== 'prompt-leave-app') {
        window.history.pushState({ [BACK_GUARD_KEY]: true }, '');
      } else {
        guardPushedRef.current = false;
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  return {
    confirmLeaveApp: () => {
      allowingExitRef.current = true;
      if (typeof window !== 'undefined') {
        window.history.back();
      }
    },
    cancelLeaveApp: () => {
      allowingExitRef.current = false;
      if (
        typeof window !== 'undefined' &&
        !guardPushedRef.current &&
        !hasBackGuardState(window.history.state)
      ) {
        window.history.pushState({ [BACK_GUARD_KEY]: true }, '');
        guardPushedRef.current = true;
      }
    },
  };
}
