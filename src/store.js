// Saved state for this app: one JSON value under one versioned localStorage key.
//
// Why one key with the repo name: every app on <owner>.github.io shares one
// origin, so they share one localStorage. The name keeps apps apart, and the
// version lets a later shape migrate old data.
//
// If storage is blocked or full (private mode, quota), the app keeps working
// for the session with an in-memory copy.

export const STORAGE_KEY = 'orbit-outlaws:v1';

function browserStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/**
 * createStore(defaults, options) returns { load, save, clear, exportText, importText }.
 * - defaults: the full initial state. load() fills any missing field from it.
 * - options.key: the storage key (default STORAGE_KEY).
 * - options.storage: a Storage-like object (tests pass a fake).
 * - options.validate(saved): return the cleaned state, or throw to reject it.
 */
export function createStore(defaults, { key = STORAGE_KEY, storage = browserStorage(), validate = (s) => s } = {}) {
  const memory = new Map();

  function read() {
    try {
      const value = storage?.getItem(key);
      if (value !== null && value !== undefined) return value;
    } catch { /* storage blocked: use the session copy */ }
    return memory.has(key) ? memory.get(key) : null;
  }

  function write(text) {
    memory.set(key, text);
    try { storage?.setItem(key, text); return true; } catch { return false; }
  }

  function fresh() { return structuredClone(defaults); }

  function parse(text) {
    const saved = JSON.parse(text);
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Saved data is not an object');
    return validate({ ...fresh(), ...saved });
  }

  return {
    /** The saved state, or the defaults when nothing valid is saved. */
    load() {
      const text = read();
      if (text === null) return fresh();
      try { return parse(text); } catch { return fresh(); }
    },
    /** Saves the state. Returns false when only the session copy was kept. */
    save(state) { return write(JSON.stringify(state)); },
    clear() {
      memory.delete(key);
      try { storage?.removeItem(key); } catch { /* ignore */ }
    },
    /** The saved state as text, for an Export button. */
    exportText(state) { return JSON.stringify(state, null, 2); },
    /** Parses exported text and saves it. Throws with a plain message when the text is not valid. */
    importText(text) {
      let state;
      try { state = parse(text); } catch { throw new Error('That file is not a backup from this app.'); }
      write(JSON.stringify(state));
      return state;
    },
  };
}
