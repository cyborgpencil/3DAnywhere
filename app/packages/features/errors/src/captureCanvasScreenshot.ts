export type CanvasScreenshotResult = {
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
};

function findFirstCanvas(node: Element): HTMLCanvasElement | null {
  if (node instanceof HTMLCanvasElement) {
    return node;
  }
  for (const child of Array.from(node.children)) {
    const found = findFirstCanvas(child);
    if (found) {
      return found;
    }
  }
  return null;
}

function findElementByTestId(node: Element, targetTestId: string): Element | null {
  if (node.getAttribute('data-testid') === targetTestId) {
    return node;
  }
  for (const child of Array.from(node.children)) {
    const found = findElementByTestId(child, targetTestId);
    if (found) {
      return found;
    }
  }
  return null;
}

/**
 * Captures pixels strictly from the 3D `<canvas>` element — never DOM chrome, rails,
 * menus, or file names (ER1). Returns null when no non-empty canvas is available.
 */
export function captureCanvasOnlyPng(root?: Element | null): CanvasScreenshotResult | null {
  const scope = root ?? (typeof document !== 'undefined' ? document.body : null);
  if (!scope) {
    return null;
  }
  const viewportHost = findElementByTestId(scope, 'world-view-canvas');
  const shellHost = findElementByTestId(scope, 'app-shell');
  const canvas =
    (viewportHost ? findFirstCanvas(viewportHost) : null) ??
    (shellHost ? findFirstCanvas(shellHost) : null) ??
    findFirstCanvas(scope);
  if (
    !canvas ||
    typeof canvas.toDataURL !== 'function' ||
    canvas.width <= 0 ||
    canvas.height <= 0
  ) {
    return null;
  }
  try {
    if (typeof Event === 'function') {
      canvas.dispatchEvent(new Event('3da:prepare-capture'));
    }
    const dataUrl = canvas.toDataURL('image/png');
    if (!dataUrl.startsWith('data:image/png')) {
      return null;
    }
    return {
      dataUrl,
      width: canvas.width,
      height: canvas.height,
    };
  } catch {
    return null;
  }
}
