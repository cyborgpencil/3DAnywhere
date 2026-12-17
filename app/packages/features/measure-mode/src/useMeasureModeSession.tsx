import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { FeatureHostContext } from '@3da/core';
import type { MeasureHostPorts } from './hostPorts';
import { createMeasureStore, withCalibrateStep, withTool, type MeasureStore } from './measureStore';
import { buildMeasureModeRailActions } from './measureTools';

/** Props the app wrapper passes to the lazy Measure chrome. */
export type MeasureChromeRenderProps = {
  readonly store: MeasureStore;
  readonly ports?: MeasureHostPorts | undefined;
  readonly onToast: (text: string, tone?: 'success' | 'warn') => void;
};

export type MeasureFeatureSessionDeps = {
  readonly host: FeatureHostContext;
  readonly ports?: MeasureHostPorts | undefined;
  readonly renderChrome: (props: MeasureChromeRenderProps) => ReactNode;
};

/**
 * Feature-owned Measure Mode (`Alt+9`) session hook. The state lives in one store that survives
 * mode switches (the photo and measurements stay until the app closes); only the chrome is lazy.
 */
export function useMeasureModeSession(deps: MeasureFeatureSessionDeps) {
  const { host, ports, renderChrome: renderChromeEl } = deps;
  const store = useMemo(() => createMeasureStore(), []);
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const [active, setActive] = useState(false);

  const exit = useCallback(() => {
    store.update((s) => (s.cameraOn ? { ...s, cameraOn: false } : s));
    setActive(false);
  }, [store]);

  const enter = useCallback(() => {
    setActive(true);
    return Promise.resolve();
  }, []);

  useEffect(
    () =>
      host.modeHost.registerSlot({
        id: 'measure-session',
        modeId: 'measure',
        isActive: () => active,
        cancel: exit,
      }),
    [active, exit, host.modeHost],
  );

  const railActions = useMemo(
    () =>
      buildMeasureModeRailActions({
        cameraOn: state.cameraOn,
        hasPhoto: state.photo !== null,
        calibrated: state.calibration !== null,
        step: state.step,
        tool: state.tool,
        onCamera: () => {
          store.update((s) => ({ ...s, cameraOn: !s.cameraOn }));
        },
        onOpenPhoto: () => {
          store.command('openPhoto');
        },
        onCalibrate: () => {
          store.update(withCalibrateStep);
        },
        onTool: (id) => {
          store.update((s) => withTool(s, id));
        },
      }),
    [state.cameraOn, state.photo, state.calibration, state.step, state.tool, store],
  );

  const toast = host.toast;
  const onToast = useCallback(
    (text: string, tone?: 'success' | 'warn') => {
      toast.show(text, tone);
    },
    [toast],
  );

  const renderChrome = useCallback(
    (): ReactNode => (active ? renderChromeEl({ store, ports, onToast }) : null),
    [active, onToast, ports, renderChromeEl, store],
  );

  return {
    active,
    activeTool: state.tool,
    railActions,
    enter,
    exit,
    renderChrome,
  };
}
