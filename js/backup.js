// Saving, loading and backups, in the same format as ANAV-OLD (scripts/src/18-persistence-and-undo.js, 20-export-and-backups.js).
// A backup is { kind: 'finance-calculators-backup', createdAt, data: { version: 1, values: {...}, ...more } }.
// Keys this version does not show yet (index, budget, position, notes, scenarios, ...) are kept as they came, so nothing is lost.

export const STORAGE_KEY = 'mirvach.finance.calculators.v1';
const BACKUP_KIND = 'finance-calculators-backup';
const SITE_FORMAT = 'anav-site-backup';

// Read the saved state from the browser. Returns null when there is none or it is not a version 1 state.
export function loadSaved(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return isValidData(data) ? data : null;
  } catch (_) {
    return null;
  }
}

export function saveSaved(data, storage = globalThis.localStorage) {
  try { storage?.setItem(STORAGE_KEY, JSON.stringify(data)); return true; } catch (_) { return false; }
}

export function isValidData(data) {
  return !!data && data.version === 1 && !!data.values && typeof data.values === 'object' && !Array.isArray(data.values);
}

// The whole state as one object: the values per calculator, plus everything else kept from earlier saves.
export function buildData(values, preserved = {}) {
  return { ...preserved, version: 1, values };
}

// The text of a backup file.
export function backupText(data, now = new Date()) {
  return JSON.stringify({ kind: BACKUP_KIND, createdAt: now.toISOString(), data }, null, 2);
}

// Checks a backup file (the calculators' file or a whole-site file) and returns its data, or throws a Hebrew message.
export function parseBackup(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch (_) { throw new Error('הקובץ אינו JSON תקין'); }
  if (parsed?.format === SITE_FORMAT) parsed = parsed.calculators || {};
  if (parsed?.kind !== BACKUP_KIND || !isValidData(parsed.data)) throw new Error('זה אינו קובץ גיבוי נתמך');
  return parsed.data;
}

// Clamps each value to its field's range, as the old restore does. Unknown fields are kept as they are.
export function clampValues(values, fieldsByCalc) {
  const out = {};
  for (const [key, inputs] of Object.entries(values)) {
    const fields = fieldsByCalc[key];
    if (!fields || !inputs || typeof inputs !== 'object') { out[key] = inputs; continue; }
    out[key] = {};
    for (const [name, , min, max, , fallback] of fields) {
      const v = Number(inputs[name]);
      out[key][name] = Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
    }
  }
  return out;
}
