import type { ReactElement } from 'react';
import './tokens.css';
import './shell.css';
import { UpdatePrompt, type UpdatePromptProps } from './UpdatePrompt';

export type AppShellProps = {
  readonly updatePrompt?: UpdatePromptProps;
};

/** Full-screen graphite canvas shell shared by inner-screen and desktop layouts. */
export function AppShell({ updatePrompt }: AppShellProps): ReactElement {
  return (
    <main className="app-shell" data-testid="app-shell">
      <div
        className="app-shell__canvas"
        data-testid="app-canvas"
        role="application"
        aria-label="3DAnywhere canvas"
      />
      {updatePrompt ? <UpdatePrompt {...updatePrompt} /> : null}
    </main>
  );
}
