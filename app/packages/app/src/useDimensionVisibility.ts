import { useCallback, useState } from 'react';

/** Session flag: show sketch dimensions when not actively editing a sketch. */
export function useDimensionVisibility(): {
  readonly showSketchDimensions: boolean;
  readonly onToggleShowSketchDimensions: () => void;
} {
  const [showSketchDimensions, setShowSketchDimensions] = useState(false);
  const onToggleShowSketchDimensions = useCallback(() => {
    setShowSketchDimensions((prev) => !prev);
  }, []);
  return { showSketchDimensions, onToggleShowSketchDimensions };
}
