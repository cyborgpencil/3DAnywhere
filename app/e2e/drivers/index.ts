import type { Page, TestInfo } from '@playwright/test';
import type { CameraState, ProjectDocument, ToolLeaveState, Vec2Mm } from '@3da/core';
import { createMouseDriver } from './mouse';
import { createPenDriver } from './pen';
import { createTouchDriver } from './touch';
import type { InputDriver, InputKind } from './types';

export type { CanvasOffset, InputDriver, InputKind, ScreenPoint } from './types';

export type HarnessSnapshot = {
  readonly camera: CameraState;
  readonly tool: {
    readonly activeToolId: string | null;
    readonly activeToolLabel: string | null;
    readonly canLeave: ToolLeaveState;
  };
  readonly counts: {
    readonly toolEventCount: number;
    readonly viewGestureCount: number;
    readonly lastHoverMm: Vec2Mm | null;
  };
};

export type HarnessClient = {
  readonly reset: (options?: {
    readonly deterministicIds?: boolean;
    readonly withActiveSketch?: boolean;
  }) => Promise<void>;
  readonly activateTool: (toolId: string) => Promise<void>;
  readonly deactivateTool: (force?: 'apply' | 'discard') => Promise<void>;
  readonly applyTool: () => Promise<void>;
  readonly cancelTool: () => Promise<void>;
  readonly undo: () => Promise<void>;
  readonly redo: () => Promise<void>;
  readonly readDocument: () => Promise<ProjectDocument>;
  readonly readHarnessState: () => Promise<HarnessSnapshot>;
};

/** Selects the matching input driver (mouse, touch, or pen) for the active Playwright project. */
export async function createInputDriver(page: Page, testInfo: TestInfo): Promise<InputDriver> {
  const meta = testInfo.project.metadata as { readonly inputKind?: InputKind } | undefined;
  const kind = meta?.inputKind ?? 'mouse';
  if (kind === 'touch') {
    return createTouchDriver(page);
  }
  if (kind === 'pen') {
    return createPenDriver(page);
  }
  return createMouseDriver(page);
}

/** Provides typed access to the dev/test-only document state hook without window globals. */
export function createHarnessClient(page: Page): HarnessClient {
  const sendCommand = async (detail: Record<string, unknown>): Promise<void> => {
    await page.evaluate((payload) => {
      window.dispatchEvent(new CustomEvent('3da:test-command', { detail: payload }));
    }, detail);
  };

  return {
    reset: (options) => sendCommand({ type: 'reset', ...options }),
    activateTool: (toolId) => sendCommand({ type: 'activateTool', toolId }),
    deactivateTool: (force) => sendCommand({ type: 'deactivateTool', ...(force ? { force } : {}) }),
    applyTool: () => sendCommand({ type: 'applyTool' }),
    cancelTool: () => sendCommand({ type: 'cancelTool' }),
    undo: () => sendCommand({ type: 'undo' }),
    redo: () => sendCommand({ type: 'redo' }),
    readDocument: async () => {
      const text = await page.getByTestId('test-document-state').textContent();
      return JSON.parse(text ?? '{}') as ProjectDocument;
    },
    readHarnessState: async () => {
      const text = await page.getByTestId('test-harness-state').textContent();
      return JSON.parse(text ?? '{}') as HarnessSnapshot;
    },
  };
}
