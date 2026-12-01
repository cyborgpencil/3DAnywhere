import { describe, expect, it } from 'vitest';
import { resolveBackAction, resolveEscapeAction, type BackUiState } from './backController';

const BASE_IDLE: BackUiState = {
  leaveAppPromptOpen: false,
  leaveToolPromptOpen: false,
  numberPadOpen: false,
  openMenu: 'none',
  activeToolId: null,
  canLeave: 'ok',
};

describe('back and escape order controller', () => {
  it('follows Back order: overlays/menus -> active tool (with prompt) -> confirm leave app -> allow exit', () => {
    expect(
      resolveBackAction({
        ...BASE_IDLE,
        leaveToolPromptOpen: true,
        numberPadOpen: true,
        openMenu: 'snap',
        activeToolId: 'sketch.rect',
        canLeave: 'needs-apply-or-discard',
      }),
    ).toBe('close-leave-tool-prompt');

    expect(
      resolveBackAction({
        ...BASE_IDLE,
        numberPadOpen: true,
        openMenu: 'snap',
        activeToolId: 'sketch.rect',
      }),
    ).toBe('close-numpad');

    expect(
      resolveBackAction({
        ...BASE_IDLE,
        openMenu: 'settings',
        activeToolId: 'sketch.rect',
      }),
    ).toBe('close-menu');

    expect(
      resolveBackAction({
        ...BASE_IDLE,
        activeToolId: 'sketch.rect',
        canLeave: 'needs-apply-or-discard',
      }),
    ).toBe('prompt-leave-tool');

    expect(
      resolveBackAction({
        ...BASE_IDLE,
        activeToolId: 'sketch.rect',
        canLeave: 'ok',
      }),
    ).toBe('leave-tool');

    expect(resolveBackAction(BASE_IDLE)).toBe('prompt-leave-app');

    expect(resolveBackAction({ ...BASE_IDLE, leaveAppPromptOpen: true })).toBe(
      'allow-browser-exit',
    );
  });

  it('follows Escape order and never quits the app when idle', () => {
    expect(resolveEscapeAction(BASE_IDLE)).toBe('noop');
    expect(resolveEscapeAction({ ...BASE_IDLE, leaveAppPromptOpen: true })).toBe(
      'close-leave-app-prompt',
    );
    expect(
      resolveEscapeAction({
        ...BASE_IDLE,
        activeToolId: 'sketch.line',
        canLeave: 'needs-apply-or-discard',
      }),
    ).toBe('prompt-leave-tool');
    expect(resolveEscapeAction({ ...BASE_IDLE, openMenu: 'show' })).toBe('close-menu');
    expect(resolveEscapeAction({ ...BASE_IDLE, openMenu: 'features' })).toBe('close-menu');
    expect(resolveEscapeAction({ ...BASE_IDLE, openMenu: 'files' })).toBe('close-menu');
    expect(resolveEscapeAction({ ...BASE_IDLE, openMenu: 'canvas-context' })).toBe('close-menu');
    expect(resolveBackAction({ ...BASE_IDLE, openMenu: 'canvas-context' })).toBe('close-menu');
  });
});
