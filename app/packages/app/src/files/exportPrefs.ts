const LAY_FLAT_KEY = '3da-lay-flat-export';
const PRESERVE_ASSEMBLY_KEY = '3da-preserve-assembly-export';
let memoryLayFlat = true;
let memoryPreserveAssembly = false;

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
