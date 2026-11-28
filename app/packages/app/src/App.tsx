import { useEffect, useSyncExternalStore, type ReactElement } from 'react';
import { AppShell } from '@3da/ui';
import type { PwaUpdateController } from './pwaUpdate';

export type AppProps = {
  readonly controller: PwaUpdateController;
};

/** Root React component wiring the UI shell to the PWA update controller. */
export function App({ controller }: AppProps): ReactElement {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);

  useEffect(() => {
    controller.start();
  }, [controller]);

  return (
    <AppShell
      updatePrompt={{
        visible: state.status === 'available' || state.status === 'applying',
        isApplying: state.status === 'applying',
        errorMessage: state.errorMessage,
        onAccept: () => {
          void controller.acceptUpdate();
        },
        onDismiss: () => {
          controller.dismissUpdate();
        },
      }}
    />
  );
}
