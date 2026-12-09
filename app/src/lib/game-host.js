/**
 * GameHost: owns one mod's iframe and the bridge attached to it.
 *
 * Responsibilities
 *  - load the mod's own HTML page into the frame
 *  - inject sr-bridge.js / sr-items.js into the game document once its globals
 *    exist
 *  - restore the autosave right after load, so the player never has to press Set
 *  - poll for state changes and persist them
 *
 * Why an iframe: the game is a classic script that owns `window` (globals named
 * `f`, `k`, `D`, `E`...). Loading it into the Vue document would collide with
 * the app and make swapping mods require a full reload. An iframe gives each
 * build a clean global scope and an honest document, and the parent can still
 * reach in because it is same-origin.
 */
import { modUrl, modDir } from '../mods.js';
import { loadSave, writeSave } from './autosave.js';

// Bridge sources, fetched once and cached. They must be evaluated inside the
// game document, so they are kept as text rather than imported as modules.
const _srcCache = new Map();
function bridgeSource(file) {
  if (!_srcCache.has(file)) {
    _srcCache.set(file, fetch(new URL(`../bridge/${file}`, import.meta.url)).then((r) => {
      if (!r.ok) throw new Error(`${file} fetch failed: ${r.status}`);
      return r.text();
    }));
  }
  return _srcCache.get(file);
}

// Inline shim injected into the game document ahead of the game's own scripts.

/**
 * Stage names for one mod, from the sidecar the build writes beside its entry
 * page (see tools/extract_stage_names.py). Missing sidecar is not an error --
 * the stage panel simply shows numbered rows.
 */
async function loadStageNames(mod) {
  try {
    const dir = modDir(mod);
    const res = await fetch(dir + 'sr-stages.json', { cache: 'force-cache' });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data.names) ? data.names : null;
  } catch (e) {
    return null;
  }
}

export class GameHost {
  /**
   * @param {HTMLIFrameElement} iframe
   * @param {object} mod  catalog entry
   * @param {{onStatus:Function, onState:Function, onSaved:Function}} hooks
   */
  constructor(iframe, mod, hooks = {}) {
    this.iframe = iframe;
    this.mod = mod;
    this.hooks = hooks;
    this.bridge = null;
    this.adapter = null;
    this.timer = null;
    this.lastSaved = null;
    this.destroyed = false;
  }

  get win() {
    try { return this.iframe.contentWindow; } catch (e) { return null; }
  }

  async start() {
    this.status('loading', '加载中…');
    await this.loadDocument();

    if (!(await this.waitForGame())) {
      this.status('bad', '游戏未就绪');
      return;
    }

    try {
      await this.attachBridge();
    } catch (e) {
      this.status('bad', '桥接失败：' + (e.message || e));
      return;
    }

    this.restoreAutosave();
    // Collapse the page to just its canvas before autosave polling starts, so
    // the game's pointer mapping is already correct for the session.
    this.applyGameChrome();
    this.startAutosave();
    this.status('ok', '就绪');
    this.pushState();
  }

  // --------------------------------------------------------------- loading

  /**
   * Load the mod into the frame.
   *
   * Rather than pointing the iframe at the mod's HTML, we fetch it and write it
   * into the frame ourselves. That gives us a same-origin document we can patch
   * *before* the game's scripts execute -- necessary for the audio shim, which
   * must be in place before the game calls play() during init.
   *
   * Relative URLs still resolve against the mod folder because we add a <base>.
   */
  /**
   * Load the mod into the frame.
   *
   * The iframe navigates to the mod's own HTML -- the path the game was written
   * for, and the only one that runs reliably. Every build in the catalog ships
   * its own HTML; there is no synthesised host page.
   */
  loadDocument() {
    const url = modUrl(this.mod);
    return new Promise((resolve) => {
      const done = () => resolve();
      // Safety net: a slow mod (60 MB of audio) should not block the UI forever.
      const timer = setTimeout(done, 15000);
      this.iframe.addEventListener('load', () => { clearTimeout(timer); done(); }, { once: true });
      this.iframe.src = url;
    });
  }

  // The game sets GameSave/GameLoad only after Init() finishes, and images load
  // asynchronously afterwards, so poll rather than trusting `load`.
  waitForGame(timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    return new Promise((resolve) => {
      const check = () => {
        if (this.destroyed) return resolve(false);
        const w = this.win;
        let ok = false;
        try {
          ok = !!(w && typeof w.GameSave === 'function' && typeof w.GameLoad === 'function' && w.document.getElementById('cv'));
        } catch (e) { ok = false; }
        if (ok) return resolve(true);
        if (Date.now() > deadline) return resolve(false);
        setTimeout(check, 120);
      };
      check();
    });
  }

  async attachBridge() {
    const w = this.win;

    const [bridgeCode, itemsCode] = await Promise.all([
      bridgeSource('sr-bridge.js'),
      bridgeSource('sr-items.js'),
    ]);
    // eval inside the game document so the bridges land on the game's window
    w.eval(bridgeCode);
    w.eval(itemsCode);

    const ad = w.SRBridge.attach(w);
    if (!ad.ok) throw new Error(ad.reason);
    this.bridge = w.SRBridge;
    this.adapter = ad;

    // The item catalog is optional: if a build's table can't be located the
    // editor simply loses the inventory tab instead of failing outright.
    try {
      const cat = w.SRItems.attach(w);
      this.catalog = cat.ok ? cat : null;
    } catch (e) {
      this.catalog = null;
    }
  }

  // ------------------------------------------------------------ autosave

  restoreAutosave() {
    const saved = loadSave(this.mod.id);
    if (!saved) return;
    try {
      // GameLoad stages the string; the empty call actually performs the load.
      this.adapter.win.GameLoad(saved);
      this.adapter.win.GameLoad('');
      this.status('ok', '已载入存档');
    } catch (e) {
      this.status('warn', '存档载入失败，已忽略');
    }
    this.lastSaved = saved;
  }

  startAutosave(intervalMs = 4000) {
    this.stopAutosave();
    this.timer = setInterval(() => this.tick(), intervalMs);
  }

  stopAutosave() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  tick() {
    if (this.destroyed || !this.adapter) return;
    let str;
    try {
      str = this.bridge.freshSave(this.adapter);
    } catch (e) {
      return;
    }
    if (str && str !== this.lastSaved) {
      // Saves are rewritten by the encoder every call (fresh salts), so an
      // inequality alone does not mean real progress. Only persist when the
      // decoded state actually differs.
      if (this.stateChanged(str)) {
        if (writeSave(this.mod.id, str, 'auto')) {
          this.lastSaved = str;
          this.hooks.onSaved && this.hooks.onSaved(str);
        }
      } else {
        this.lastSaved = str;
      }
    }
    this.pushState();
  }

  /**
   * Fresh salt bytes make every encoded string unique, so compare the decoded
   * values instead. Cheap proxy: level / gold / exp / stage.
   */
  stateChanged(str) {
    const sig = (s) => {
      try {
        const w = this.adapter.win;
        return [w[this.adapter.fields.level] && w[this.adapter.fields.level][0],
                w[this.adapter.fields.gold],
                w[this.adapter.fields.exp],
                w[this.adapter.fields.stage]].join('|');
      } catch (e) { return String(Math.random()); }
    };
    const now = sig();
    const changed = this._sig !== now;
    this._sig = now;
    return changed;
  }

  pushState() {
    if (!this.adapter) return;
    try {
      const st = this.bridge.readState(this.adapter);
      st.cap = this.bridge.maxUnlockedMonsterLevel(this.adapter);
      st.budget = this.bridge.budgetFor(st.level, st.level2);
      st.total = this.bridge.totalPoints(st);
      st.frozen = this.bridge.isFrozen(this.adapter);
      // Per-build guard limits; the inspector bounds its inputs with these.
      st.limits = this.bridge.limitsOf(this.adapter);
      this.hooks.onState && this.hooks.onState(st);
    } catch (e) { /* transient during load */ }
  }

  /** Item catalog + sprite sheet metadata, once the bridge has attached. */
  getCatalog() {
    return this.catalog || null;
  }

  /** Bag capacity meter. */
  bagUsage() {
    if (!this.adapter) return { total: 0, used: 0 };
    return this.bridge.bagUsage(this.adapter);
  }

  /**
   * Put items into the bag. `entries` is [{id, grade}]; a single item is just a
   * one-element array, so single and batch import share this path.
   */
  addItems(entries, opts) {
    if (!this.adapter) return { ok: false, placed: 0, skipped: 0, warnings: ['未就绪'] };
    const res = this.bridge.addItems(this.adapter, entries, opts);
    if (res.ok) {
      const str = this.bridge.freshSave(this.adapter);
      if (str) {
        writeSave(this.mod.id, str, 'edit');
        this.lastSaved = str;
      }
      this.pushState();
    }
    return res;
  }

  clearBag() {
    if (!this.adapter) return { ok: false };
    const res = this.bridge.clearBag(this.adapter);
    if (res.ok) {
      const str = this.bridge.freshSave(this.adapter);
      if (str) { writeSave(this.mod.id, str, 'edit'); this.lastSaved = str; }
      this.pushState();
    }
    return res;
  }

  /** Move every allocated stat back into unspent skill points. */
  respec() {
    if (!this.adapter) return { ok: false, moved: 0, warnings: ['未就绪'] };
    const res = this.bridge.respec(this.adapter);
    if (res.ok) {
      const str = this.bridge.freshSave(this.adapter);
      if (str) { writeSave(this.mod.id, str, 'edit'); this.lastSaved = str; }
      this.pushState();
    }
    return res;
  }

  /** Stage book, for the unlock panel. */
  async stages() {
    if (!this.adapter) return { ok: false, stages: [], total: 0 };
    if (!this._stageNames) this._stageNames = await loadStageNames(this.mod);
    return this.bridge.readStages(this.adapter, this._stageNames);
  }

  /** Unlock / clear a range of stages. */
  unlockStages(range) {
    if (!this.adapter) return { ok: false, changed: 0, warnings: ['未就绪'] };
    const res = this.bridge.unlockStages(this.adapter, range);
    if (res.ok) {
      const str = this.bridge.freshSave(this.adapter);
      if (str) { writeSave(this.mod.id, str, 'edit'); this.lastSaved = str; }
      this.pushState();
    }
    return res;
  }

  // ------------------------------------------------------------- commands

  /** Snapshot the live state to storage on demand. */
  saveNow() {
    if (!this.adapter) return false;
    const str = this.bridge.freshSave(this.adapter);
    if (!str) return false;
    const ok = writeSave(this.mod.id, str, 'manual');
    if (ok) this.lastSaved = str;
    return ok;
  }

  /** Current save string without persisting. */
  currentSave() {
    return this.adapter ? this.bridge.freshSave(this.adapter) : null;
  }

  /** Load an externally supplied save string (from file or paste). */
  loadExternal(str) {
    if (!this.adapter) return { ok: false, reason: '未就绪' };
    try {
      this.adapter.win.GameLoad(str);
      this.adapter.win.GameLoad('');
      writeSave(this.mod.id, str, 'import');
      this.lastSaved = str;
      this.pushState();
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: String(e) };
    }
  }

  /** Apply an inspector patch; persists immediately on success. */
  patch(patch) {
    if (!this.adapter) return { ok: false, warnings: ['未就绪'] };
    const res = this.bridge.applyPatch(this.adapter, patch);
    if (res.ok) {
      const str = this.bridge.freshSave(this.adapter);
      if (str) {
        writeSave(this.mod.id, str, 'edit');
        this.lastSaved = str;
      }
      this.pushState();
    }
    return res;
  }

  /**
   * Strip the mod page down to just its canvas.
   *
   * Every SR build hard-codes a 512x384 canvas and stacks a Get/Set toolbar
   * above it. That toolbar is dead weight here (the launcher owns save/load),
   * and worse, it pushes the canvas off origin so the game's mouse mapping --
   * `getBoundingClientRect()` based, assuming canvas CSS size == 512x384 --
   * drifts.
   *
   * Pinning the canvas at (0,0) with its native size keeps the iframe's
   * internal coordinate space identical to the canvas, which is what makes
   * pointer input correct at any zoom. Scaling happens on the <iframe> element
   * in the parent, never inside the game document.
   */
  applyGameChrome() {
    try {
      const doc = this.win && this.win.document;
      if (!doc || !doc.head) return;
      const ID = 'sr-host-chrome';
      if (doc.getElementById(ID)) return;
      const el = doc.createElement('style');
      el.id = ID;
      el.textContent = `
        html, body {
          margin: 0 !important; padding: 0 !important;
          background: #000 !important; overflow: hidden !important;
          width: 512px !important; height: 384px !important;
        }
        body > *:not(canvas):not(script) { display: none !important; }
        canvas#cv {
          display: block !important;
          position: fixed !important;
          left: 0 !important; top: 0 !important;
          width: 512px !important; height: 384px !important;
          margin: 0 !important; padding: 0 !important;
        }
      `;
      doc.head.appendChild(el);
    } catch (e) { /* cross-document access can fail transiently */ }
  }

  status(kind, text) {
    this.hooks.onStatus && this.hooks.onStatus(kind, text);
  }

  destroy() {
    this.destroyed = true;
    this.stopAutosave();
    this.bridge = null;
    this.adapter = null;
  }
}
