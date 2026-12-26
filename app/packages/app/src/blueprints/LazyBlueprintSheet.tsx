import { lazy, Suspense, type ReactElement } from 'react';
import type { BlueprintSheetProps } from '../../../features/blueprints/src/BlueprintSheet';
import { loadBlueprintsFeature } from './blueprintsLoader';

const LazySheet = lazy(() =>
  loadBlueprintsFeature().then((mod) => ({ default: mod.BlueprintSheet })),
);

/** Lazy chunk wrapper: the Blueprints sheet is only fetched the first time it opens. */
export function LazyBlueprintSheet(props: BlueprintSheetProps): ReactElement {
  return (
    <Suspense fallback={null}>
      <LazySheet {...props} />
    </Suspense>
  );
}
