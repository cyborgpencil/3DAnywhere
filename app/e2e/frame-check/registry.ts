import type { Page } from '@playwright/test';
import type { HarnessClient, InputDriver } from '../drivers/index.ts';
import { runDesk01Scenario } from './scenarios/desktop.ts';
import { runOffset03Scenario, runOffset04Scenario } from './scenarios/offset.ts';

export type FrameScenarioContext = {
  readonly page: Page;
  readonly harness: HarnessClient;
  readonly driver: InputDriver;
};

export type FrameScenarioEntry = {
  readonly id: string;
  readonly aliases: readonly string[];
  readonly htmlRelPath: string;
  readonly is3d: boolean;
  readonly run: (ctx: FrameScenarioContext) => Promise<void>;
};

export const FRAME_SCENARIOS: readonly FrameScenarioEntry[] = [
  {
    id: 'desk-01-sketch-main',
    aliases: ['desk-01', 'desktop/mockups/desk-01-sketch-main.html'],
    htmlRelPath: 'desktop/mockups/desk-01-sketch-main.html',
    is3d: false,
    run: runDesk01Scenario,
  },
  {
    id: 'offset-03-linked-after-change',
    aliases: ['offset-03', 'offset-tool/mockups/offset-03-linked-after-change.html'],
    htmlRelPath: 'offset-tool/mockups/offset-03-linked-after-change.html',
    is3d: false,
    run: runOffset03Scenario,
  },
  {
    id: 'offset-04-fixed-copy-warning',
    aliases: ['offset-04', 'offset-tool/mockups/offset-04-fixed-copy-warning.html'],
    htmlRelPath: 'offset-tool/mockups/offset-04-fixed-copy-warning.html',
    is3d: false,
    run: runOffset04Scenario,
  },
];

/** Resolves a frame name, alias, or relative mockup HTML path to a registered scenario. */
export function resolveFrameScenario(query: string): FrameScenarioEntry | null {
  const normalized = query
    .trim()
    .replaceAll('\\', '/')
    .replace(/\.png$/i, '');
  for (const entry of FRAME_SCENARIOS) {
    if (entry.id === normalized || entry.aliases.includes(normalized)) {
      return entry;
    }
    if (`${entry.id}.html` === normalized) {
      return entry;
    }
  }
  return null;
}
