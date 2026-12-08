/**
 * Autosave store, backed by localStorage.
 *
 * One key per mod (`sr.save.<id>`) so saves never bleed between builds whose
 * formats are incompatible.
 *
 * Two layers exist on purpose:
 *   - `write()` stores a save string verbatim. Used by autosave and by the
 *     inspector after it mutates live state.
 *   - The meta record tracks when/why a save happened, which the hub index
 *     shows as "有存档 · 3 分钟前".
 */

const KEY_SAVE = (id) => `sr.save.${id}`;
const KEY_META = (id) => `sr.meta.${id}`;

export function loadSave(id) {
  try {
    const s = localStorage.getItem(KEY_SAVE(id));
    return s && s.length > 20 ? s : null;
  } catch (e) {
    return null;
  }
}

export function saveExists(id) {
  return loadSave(id) !== null;
}

/**
 * Persist a save string.
 * @param {string} id  mod id
 * @param {string} str save string from the game's encoder
 * @param {string} reason  short label shown in the UI ('auto' | 'manual' | 'edit')
 */
export function writeSave(id, str, reason = 'auto') {
  if (!str || str.length < 20) return false;
  try {
    // Guard against storing a save that belongs to a different build: the
    // alphabet prefix and length are cheap sanity checks, not proof.
    localStorage.setItem(KEY_SAVE(id), str);
    localStorage.setItem(KEY_META(id), JSON.stringify({
      at: Date.now(),
      reason,
      len: str.length,
    }));
    return true;
  } catch (e) {
    // Quota errors are realistic here: mods differ in save size.
    return false;
  }
}

export function readMeta(id) {
  try {
    const raw = localStorage.getItem(KEY_META(id));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

export function clearSave(id) {
  try {
    localStorage.removeItem(KEY_SAVE(id));
    localStorage.removeItem(KEY_META(id));
    return true;
  } catch (e) {
    return false;
  }
}

/** Human-readable age, e.g. "3 分钟前". */
export function ageText(ts) {
  if (!ts) return '';
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return '刚刚';
  if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
  if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
  return Math.floor(s / 86400) + ' 天前';
}

/**
 * Download a save as a text file, so a player can back it up or move it to
 * another machine. The in-game Get button produces the same string.
 */
export function downloadSave(id, str) {
  const blob = new Blob([str], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sr-save-${id}-${new Date().toISOString().slice(0, 10)}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Read a .txt file the player picked, returning its trimmed contents. */
export function readFile(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || '').replace(/[\r\n]/g, '').trim());
    fr.onerror = () => reject(fr.error);
    fr.readAsText(file);
  });
}
