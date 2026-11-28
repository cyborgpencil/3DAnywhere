import type { ReactElement, ReactNode, Ref } from 'react';
import './tokens.css';
import './shell.css';
import { UpdatePrompt, type UpdatePromptProps } from './UpdatePrompt';

export type AppShellProps = {
  readonly updatePrompt?: UpdatePromptProps;
  readonly canvasRef?: Ref<HTMLDivElement>;
  readonly children?: ReactNode;
};

/** Full-screen graphite canvas shell shared by inner-screen and desktop layouts. */
export function AppShell({ updatePrompt, canvasRef, children }: AppShellProps): ReactElement {
  return (
    <main className="app-shell" data-testid="app-shell">
      <div
        ref={canvasRef}
        className="app-shell__canvas"
        data-testid="app-canvas"
        role="application"
        aria-label="3DAnywhere canvas"
      />
      {children}
      {updatePrompt ? <UpdatePrompt {...updatePrompt} /> : null}
    </main>
  );
}
