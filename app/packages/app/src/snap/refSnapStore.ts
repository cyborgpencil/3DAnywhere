import { useSyncExternalStore } from 'react';
import type { UniversalSnapMatch } from '../../../features/ref-center-snap/src/types';

let currentMatch: UniversalSnapMatch | null = null;
const listeners = new Set<() => void>();

export function getRefSnapMatch(): UniversalSnapMatch | null {
  return currentMatch;
}

export function setRefSnapMatch(next: UniversalSnapMatch | null): void {
  if (next === null && currentMatch === null) return;
  if (
    next &&
    currentMatch &&
    next.target.id === currentMatch.target.id &&
    Math.abs(next.screen.x - currentMatch.screen.x) < 0.5 &&
    Math.abs(next.screen.y - currentMatch.screen.y) < 0.5 &&
    next.unit === currentMatch.unit &&
    next.precision === currentMatch.precision
  ) {
    return;
  }
  currentMatch = next;
  for (const listener of [...listeners]) listener();
}

export function subscribeRefSnapMatch(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRefSnapMatch(): UniversalSnapMatch | null {
  return useSyncExternalStore(subscribeRefSnapMatch, getRefSnapMatch);
}
