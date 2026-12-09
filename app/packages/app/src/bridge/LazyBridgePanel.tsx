import { lazy } from 'react';

export const LazyBridgePanel = lazy(async () => {
  const mod = await import('../../../features/bridge-tool/src/BridgePanel');
  return { default: mod.BridgePanel };
});
