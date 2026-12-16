export type SvgSession = {
  readonly partMode: boolean;
  readonly selectedNodeId: string | null;
  readonly desktop: boolean;
};

export type SvgActions = {
  readonly importSvg: () => void;
  readonly exportSvg: () => void;
  readonly exportSvgForDocument?: ((docId: string) => void) | undefined;
  readonly dropSvg: (file: File) => void;
};

let session: SvgSession = { partMode: true, selectedNodeId: null, desktop: false };
let actions: SvgActions | null = null;
let hoverName: string | null = null;
const hoverListeners = new Set<() => void>();

export function syncSvgContext(next: SvgSession): void {
  session = next;
}

export function readSvgContext(): SvgSession {
  return session;
}

export function setSvgActions(next: SvgActions | null): void {
  actions = next;
}

/** Opens the Export SVG dialog pre-bound to a specific SvgDocumentNode (Draw Mode). */
export function openExportSvgForDocument(docId: string): boolean {
  if (!actions?.exportSvgForDocument) return false;
  actions.exportSvgForDocument(docId);
  return true;
}

/** Opens the Export SVG dialog across desktop and inner-screen views. */
export function openExportSvg(): boolean {
  if (!actions) return false;
  actions.exportSvg();
  return true;
}

/** Desktop-only. Returns false on the phone inner screen so the key is not swallowed. */
export function runSvgShortcut(action: 'svg.import' | 'svg.export'): boolean {
  if (!session.desktop || !actions) return false;
  if (action === 'svg.import') actions.importSvg();
  else actions.exportSvg();
  return true;
}

export function subscribeSvgHover(listener: () => void): () => void {
  hoverListeners.add(listener);
  return () => {
    hoverListeners.delete(listener);
  };
}

export function getSvgHover(): string | null {
  return hoverName;
}

function setHover(name: string | null): void {
  if (hoverName === name) return;
  hoverName = name;
  for (const listener of hoverListeners) listener();
}

function dragSvgName(dt: DataTransfer | null): string | null {
  if (!dt) return null;
  const file = dt.files[0];
  if (file) return file.name.toLowerCase().endsWith('.svg') ? file.name : null;
  for (const item of Array.from(dt.items)) {
    if (item.kind !== 'file') continue;
    if (item.type === 'image/png' || item.type === 'image/jpeg' || item.type === 'image/webp') {
      return null;
    }
    if (
      item.type === 'image/svg+xml' ||
      item.type === '' ||
      item.type === 'application/octet-stream'
    ) {
      return 'SVG';
    }
  }
  return null;
}

/** Listens for an .svg drop on the canvas. No-ops unless the desktop session is active. */
export function attachSvgCanvasDrop(element: HTMLElement): () => void {
  let depth = 0;
  const allow = (event: DragEvent): string | null => {
    if (!session.desktop) return null;
    const name = dragSvgName(event.dataTransfer);
    if (!name) return null;
    event.preventDefault();
    return name;
  };
  const onEnter = (event: DragEvent): void => {
    const name = allow(event);
    if (!name) return;
    depth += 1;
    setHover(name);
  };
  const onOver = (event: DragEvent): void => {
    allow(event);
  };
  const onLeave = (): void => {
    depth = Math.max(0, depth - 1);
    if (depth === 0) setHover(null);
  };
  const onDrop = (event: DragEvent): void => {
    if (!session.desktop) return;
    event.preventDefault();
    depth = 0;
    setHover(null);
    const file = event.dataTransfer?.files[0];
    if (file) actions?.dropSvg(file);
  };
  element.addEventListener('dragenter', onEnter);
  element.addEventListener('dragover', onOver);
  element.addEventListener('dragleave', onLeave);
  element.addEventListener('drop', onDrop);
  return () => {
    element.removeEventListener('dragenter', onEnter);
    element.removeEventListener('dragover', onOver);
    element.removeEventListener('dragleave', onLeave);
    element.removeEventListener('drop', onDrop);
    depth = 0;
    setHover(null);
  };
}
