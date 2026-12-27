const LAY_FLAT_KEY = '3da-lay-flat-export';
const PRESERVE_ASSEMBLY_KEY = '3da-preserve-assembly-export';
const INCLUDE_SCANS_IN_SHARE_KEY = '3da-share-include-scans';
let memoryLayFlat = true;
let memoryPreserveAssembly = false;
let memoryIncludeScansInShare = false;

/** Reads whether STL/3MF exports automatically lay parts flat on Z = 0 (defaults to true). */
export function getLayFlatExportPref(): boolean {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      const raw = localStorage.getItem(LAY_FLAT_KEY);
      if (raw === '0' || raw === 'false') return false;
      if (raw === '1' || raw === 'true') return true;
    }
  } catch {
    // Fall back to in-memory preference when localStorage is unavailable.
  }
  return memoryLayFlat;
}

/** Persists the user's global Lay-flat 3D print export preference. */
export function setLayFlatExportPref(enabled: boolean): void {
  memoryLayFlat = enabled;
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(LAY_FLAT_KEY, enabled ? '1' : '0');
    }
  } catch {
    // Fall back to in-memory preference when localStorage is unavailable.
  }
}

/** Reads whether STL/3MF print exports keep multi-body assemblies grouped rigidly (defaults to false). */
export function getPreserveAssemblyExportPref(): boolean {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      const raw = localStorage.getItem(PRESERVE_ASSEMBLY_KEY);
      if (raw === '0' || raw === 'false') return false;
      if (raw === '1' || raw === 'true') return true;
    }
  } catch {
    // Fall back to in-memory preference when localStorage is unavailable.
  }
  return memoryPreserveAssembly;
}

/** Persists the user's Preserve assembly layout 3D print export preference. */
export function setPreserveAssemblyExportPref(enabled: boolean): void {
  memoryPreserveAssembly = enabled;
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(PRESERVE_ASSEMBLY_KEY, enabled ? '1' : '0');
    }
  } catch {
    // Fall back to in-memory preference when localStorage is unavailable.
  }
}

/** Reads whether shared `.3da` files include reference scans (defaults to false for privacy). */
export function getIncludeScansInSharePref(): boolean {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      const raw = localStorage.getItem(INCLUDE_SCANS_IN_SHARE_KEY);
      if (raw === '1' || raw === 'true') return true;
      if (raw === '0' || raw === 'false') return false;
    }
  } catch {
    // Fall back to in-memory preference when localStorage is unavailable.
  }
  return memoryIncludeScansInShare;
}

/** Persists whether shared `.3da` files include reference scans. */
export function setIncludeScansInSharePref(enabled: boolean): void {
  memoryIncludeScansInShare = enabled;
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(INCLUDE_SCANS_IN_SHARE_KEY, enabled ? '1' : '0');
    }
  } catch {
    // Fall back to in-memory preference when localStorage is unavailable.
  }
}
