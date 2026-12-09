/*
 * SRBridge -- runtime adapter for Stick Ranger save data.
 *
 * This file is NOT imported as a module. It is read as text and injected into
 * the game iframe, because it must run inside the game document to reach the
 * game's globals.
 *
 * Every SR mod ships a differently-shaped save format (four incompatible
 * layouts across the builds in this repo), so nothing here hard-codes bit
 * offsets or variable names. Instead the adapter fingerprints the mod's own
 * encoder/decoder at runtime and reads field order straight out of the
 * encoder's source, which is self-describing by construction.
 *
 * Validated against all 19 playable builds: field mapping, gold writes, level
 * changes with point conservation, and no anti-cheat freeze.
 */
(function (global) {
  'use strict';

  var fnSrc = function (fn) {
    try { return Function.prototype.toString.call(fn); } catch (e) { return ''; }
  };

  // ---------------------------------------------------------------- locating

  // The encoder writes a 512-slot Int32Array; the decoder reads one and uses
  // charAt to map the save string. Fingerprinting behaviour survives both the
  // minified and beautified builds present in this repo.
  function locate(win) {
    var enc = null, dec = null, names;
    try { names = Object.getOwnPropertyNames(win); } catch (e) { return null; }
    for (var i = 0; i < names.length; i++) {
      var n = names[i], v;
      try { v = win[n]; } catch (e) { continue; }
      if (typeof v !== 'function') continue;
      var s = fnSrc(v);
      if (!s || s.length < 400 || s.length > 20000) continue;
      if (!/Int32Array\s*\(\s*512\s*\)/.test(s)) continue;
      if (/charAt/.test(s)) { if (!dec) dec = { name: n, fn: v, src: s }; }
      else if (/b\s*\+\+/.test(s) && /&\s*63|>>\s*6/.test(s)) { if (!enc) enc = { name: n, fn: v, src: s }; }
    }
    return enc && dec ? { enc: enc, dec: dec } : null;
  }

  // Field order is fixed across SR generations; only the identifiers drift.
  function mapFields(encSrc) {
    var f = {};
    var put = function (k, v) { if (v && !f[k]) f[k] = v; };
    var W = '\\s*', N = '([A-Za-z_$][\\w$]*)';
    var m;

    // user id
    m = encSrc.match(new RegExp('for' + W + '\\(\\s*c' + W + '=' + W + '0' + W + ';' + W + '8' + W + '>' + W + 'c' + W + ';' + W + 'c\\+\\+' + W + '\\)' + W + 'e\\[b\\+\\+\\]' + W + '=' + W + N + '\\[c\\]'));
    put('userId', m && m[1]);

    // stage (current level, slot 0 only)
    m = encSrc.match(new RegExp('e\\[b\\+\\+\\]' + W + '=' + W + N + W + '>>' + W + '6' + W + '&' + W + '63' + W + ',' + W + 'e\\[b\\+\\+\\]' + W + '=' + W + '[A-Za-z_$][\\w$]*' + W + '>>' + W + '0' + W + '&' + W + '63' + W + '\\)'));
    put('stage', m && m[1]);

    // team level
    m = encSrc.match(new RegExp('e\\[b\\+\\+\\]' + W + '=' + W + N + W + '\\[\\s*0\\s*\\]' + W + '>>' + W + '6' + W + '&' + W + '63'));
    put('level', m && m[1]);

    // skill points
    m = encSrc.match(new RegExp('for' + W + '\\(\\s*c' + W + '=' + W + '0' + W + ';' + W + '4' + W + '>' + W + 'c' + W + ';' + W + 'c\\+\\+' + W + '\\)' + W + 'e\\[b\\+\\+\\]' + W + '=' + W + N + '\\[c\\]' + W + '>>' + W + '6' + W + '&' + W + '63'));
    put('skill', m && m[1]);

    // exp / gold: 4- or 5-limb packing; a var also packed with >>24&63 is gold
    var hi18 = [], hi24 = [];
    var re18 = new RegExp('e\\[b\\+\\+\\]' + W + '=' + W + N + W + '>>' + W + '18' + W + '&' + W + '63', 'g');
    var re24 = new RegExp('e\\[b\\+\\+\\]' + W + '=' + W + N + W + '>>' + W + '24' + W + '&' + W + '63', 'g');
    var mm;
    while ((mm = re18.exec(encSrc))) hi18.push(mm[1]);
    while ((mm = re24.exec(encSrc))) hi24.push(mm[1]);
    var goldName = hi24[0];
    var uniq18 = hi18.filter(function (v, i, a) { return a.indexOf(v) === i; });
    if (goldName) {
      put('gold', goldName);
      put('exp', uniq18.filter(function (v) { return v !== goldName; })[0]);
    } else if (uniq18.length >= 2) {
      put('exp', uniq18[0]);
      put('gold', uniq18[1]);
    } else if (uniq18.length === 1) {
      put('exp', uniq18[0]);
    }

    // class, then the slot-0 HP block
    m = encSrc.match(new RegExp('for' + W + '\\(\\s*c' + W + '=' + W + '0' + W + ';' + W + '4' + W + '>' + W + 'c' + W + ';' + W + 'c\\+\\+' + W + '\\)' + W + 'e\\[b\\+\\+\\]' + W + '=' + W + N + '\\[c\\]' + W + '>>' + W + '0' + W + '&' + W + '63' + W + ';' + W + 'if' + W + '\\(\\s*0' + W + '==' + W + 'a' + W + '\\)'));
    put('class', m && m[1]);

    // current HP
    m = encSrc.match(new RegExp('e\\[b\\+\\+\\]' + W + '=' + W + N + '\\[c\\]' + W + '>>' + W + '12' + W + '&' + W + '63'));
    put('hp', m && m[1]);

    // stats: VIT / STR / DEX / MAG, two limbs each
    m = encSrc.match(new RegExp(
      'for' + W + '\\(\\s*c' + W + '=' + W + '0' + W + ';' + W + '4' + W + '>' + W + 'c' + W + ';' + W + 'c\\+\\+' + W + '\\)' +
      W + 'e\\[b\\+\\+\\]' + W + '=' + W + N + '\\[c\\]' + W + '>>' + W + '6' + W + '&' + W + '63' +
      W + ',' + W + 'e\\[b\\+\\+\\]' + W + '=' + W + '[A-Za-z_$][\\w$]*\\[c\\]' + W + '>>' + W + '0' + W + '&' + W + '63' +
      W + ',' + W + 'e\\[b\\+\\+\\]' + W + '=' + W + N + '\\[c\\]' + W + '>>' + W + '6' + W + '&' + W + '63' +
      W + ',' + W + 'e\\[b\\+\\+\\]' + W + '=' + W + '[A-Za-z_$][\\w$]*\\[c\\]' + W + '>>' + W + '0' + W + '&' + W + '63' +
      W + ',' + W + 'e\\[b\\+\\+\\]' + W + '=' + W + N + '\\[c\\]' + W + '>>' + W + '6' + W + '&' + W + '63' +
      W + ',' + W + 'e\\[b\\+\\+\\]' + W + '=' + W + '[A-Za-z_$][\\w$]*\\[c\\]' + W + '>>' + W + '0' + W + '&' + W + '63' +
      W + ',' + W + 'e\\[b\\+\\+\\]' + W + '=' + W + N + '\\[c\\]' + W + '>>' + W + '6' + W + '&' + W + '63'));
    if (m) { put('vit', m[1]); put('str', m[2]); put('dex', m[3]); put('mag', m[4]); }

    // equipment / inventory triple: item id, sub-slot 1, sub-slot 2
    m = encSrc.match(new RegExp(
      'for' + W + '\\(\\s*c' + W + '=' + W + N + W + ';' + W + 'c' + W + '<' + W + '[A-Za-z_$][\\w$]*' + W + '\\+' + W + '4' + W + ';' + W + 'c\\+\\+' + W + '\\)' +
      W + 'e\\[b\\+\\+\\]' + W + '=' + W + N + '\\[c\\]' + W + '>>' + W + '6' + W + '&' + W + '63' + W + ',' +
      W + 'e\\[b\\+\\+\\]' + W + '=' + W + '[A-Za-z_$][\\w$]*\\[c\\]' + W + '>>' + W + '0' + W + '&' + W + '63' + W + ',' +
      W + 'e\\[b\\+\\+\\]' + W + '=' + W + N + '\\[c\\]' + W + '>>' + W + '6' + W + '&' + W + '63' + W + ',' +
      W + 'e\\[b\\+\\+\\]' + W + '=' + W + '[A-Za-z_$][\\w$]*\\[c\\]' + W + '>>' + W + '0' + W + '&' + W + '63' + W + ',' +
      W + 'e\\[b\\+\\+\\]' + W + '=' + W + N + '\\[c\\]' + W + '>>' + W + '6' + W + '&' + W + '63'));
    if (m) { put('equipStart', m[1]); put('item', m[2]); put('sub1', m[3]); put('sub2', m[4]); }

    return f;
  }

  // The anti-cheat pass tells us exactly which globals gate the level cap.
  function mapGuards(win) {
    var guard = null, names;
    try { names = Object.getOwnPropertyNames(win); } catch (e) { return {}; }
    for (var i = 0; i < names.length; i++) {
      var v;
      try { v = win[names[i]]; } catch (e) { continue; }
      if (typeof v !== 'function') continue;
      var s = fnSrc(v);
      if (!s) continue;
      // point conservation is unique to this function
      if (/8\s*\*\s*\([A-Za-z_$][\w$]*\s*\[\s*0\s*\]\s*-\s*1\s*\)/.test(s) && /\+\s*8\s*\*/.test(s)) {
        guard = { name: names[i], src: s };
        break;
      }
    }
    if (!guard) return {};
    var W = '\\s*', N = '([A-Za-z_$][\\w$]*)', g = {}, m;

    m = guard.src.match(new RegExp('for' + W + '\\(\\s*a' + W + '=' + W + 'c' + W + '=' + W + '0' + W + ';' + W + 'a' + W + '<' + W + N + W + ';' + W + 'a\\+\\+' + W + '\\)' + W + 'if' + W + '\\(\\s*0' + W + '!=\\s*\\(' + N + W + '\\[a\\]' + W + '&' + W + N + W + '\\)'));
    if (m) { g.stageCount = m[1]; g.stageBits = m[2]; g.unlockedBit = m[3]; }

    m = guard.src.match(new RegExp('for' + W + '\\(\\s*d' + W + '=' + W + N + W + '\\[a' + W + '\\+' + W + '1\\s*\\]' + W + '-' + W + '[A-Za-z_$][\\w$]*' + W + '\\[a\\]'));
    if (m) g.stageOffsets = m[1];

    m = guard.src.match(new RegExp('c' + W + '<' + W + N + W + '\\[' + N + W + '\\[a\\]' + W + '\\+' + W + 'b\\]' + W + '\\[' + N + '\\]'));
    if (m) { g.monsters = m[1]; g.monsterLevelIdx = m[3]; }

    m = guard.src.match(new RegExp('1' + W + '==' + W + N + W + '\\[' + N + W + '\\[a\\]' + W + '\\+' + W + 'b\\]' + W + '\\[' + N + '\\]'));
    if (m) g.monsterGroupIdx = m[3];

    // The guard's rejection signal: it nulls the render buffer, and that
    // variable's name drifts per build (`D`, `E`, `F`...). Reading it out of
    // the guard body is the only reliable way to detect a frozen game -- a
    // hard-coded name reported "not frozen" on every build that used another.
    m = guard.src.match(new RegExp('\\(\\s*' + N + W + '=' + W + 'null\\s*\\)'));
    if (m) g.renderBuf = m[1];

    // Numeric limits. These are NOT the same across mods: Ivan's allows level
    // 151 and stats to 300, Cavern 141/280, RHC 500/500, ZX 99/196. Assuming one
    // set is what froze Ivan's Mod when the level was maxed after unlocking
    // everything -- the guard rejected the save and nulled the render buffer.
    // Every one of them is a literal in the guard body, so read them from there.
    //
    // Level: `151 < Kb[0]` style; stats: `0 > Nb[a] && 300 < Nb[a]`.
    m = guard.src.match(new RegExp('(\\d+)' + W + '<' + W + N + W + '\\[\\s*0\\s*\\]'));
    g.maxLevel = m ? Number(m[1]) : 99;

    m = guard.src.match(new RegExp('0' + W + '>' + W + N + W + '\\[a\\]' + W + '&&' + W + '(\\d+)' + W + '<' + W + N + W + '\\[a\\]'));
    g.maxStat = m ? Number(m[2]) : 196;

    // Experience band switch: `151 > Kb[0]) { b = 0; for (a = 1; a < Kb[0]; ...`
    m = guard.src.match(new RegExp('(\\d+)' + W + '>' + W + N + W + '\\[\\s*0\\s*\\]' + W + '\\)' + W + '\\{' + W + '[A-Za-z_$][\\w$]*' + W + '=' + W + '0' + W + ';' + W + 'for'));
    g.expSwitchLevel = m ? Number(m[1]) : null;

    // The far band's floor/ceiling, as literals just before that switch.
    m = guard.src.match(new RegExp('(\\d+(?:\\.\\d+)?E\\d+|[0-9]+)' + W + ';' + W + '[A-Za-z_$][\\w$]*' + W + '=' + W + '(\\d+(?:\\.\\d+)?E\\d+|[0-9]+)' + W + ';' + W + 'if' + W + '\\(' + W + '\\d+' + W + '>'));
    if (m) {
      g.farExpFloor = Number(m[1]);
      g.farExpCeil = Number(m[2]);
    }

    // The indices above are *constant names* in the source (e.g. `Le`), not
    // numbers. Resolve them to their live values, which is what array indexing
    // actually needs. Without this the gate silently reads undefined and
    // reports a cap of 0.
    ['monsterLevelIdx', 'monsterGroupIdx', 'unlockedBit'].forEach(function (key) {
      if (!g[key]) return;
      var v = win[g[key]];
      g[key] = (typeof v === 'number') ? v : null;
    });
    // Off-by-one group marker: when the group index is unavailable, start at
    // index 0 which is the monster level in every SR build seen here.
    if (g.monsterLevelIdx == null) g.monsterLevelIdx = 0;

    // Stage-bit values. The guard yields the unlocked bit by name; the other
    // two are the remaining small powers of two that appear alongside it in the
    // game's own flag declarations (`xe=1,we=2,Zf=4`), so discover them by
    // value rather than by guessing identifiers.
    g.unlockedBit = (typeof g.unlockedBit === 'number' && g.unlockedBit) ? g.unlockedBit : 1;
    var flags = [];
    try {
      Object.getOwnPropertyNames(win).forEach(function (n) {
        if (n.length > 4) return;                  // `xe`, `we`, `Zf`-style names
        var v;
        try { v = win[n]; } catch (e) { return; }
        if (typeof v === 'number' && (v === 1 || v === 2 || v === 4 || v === 8)) flags.push(v);
      });
    } catch (e) { /* ignore */ }
    // `cleared` is the bit the guard never names but every build sets on a win.
    g.clearedBit = g.unlockedBit === 1 ? 2 : 1;
    g.purchasableBit = 4;
    if (flags.indexOf(4) < 0) g.purchasableBit = null;

    return g;
  }

  // ------------------------------------------------------------------ attach

  function attach(win) {
    if (!win) return { ok: false, reason: 'no window' };
    if (typeof win.GameSave !== 'function' || typeof win.GameLoad !== 'function') {
      return { ok: false, reason: 'game not ready (GameSave/GameLoad missing)' };
    }
    var found = locate(win);
    if (!found) return { ok: false, reason: 'save encoder/decoder not found' };

    var fields = mapFields(found.enc.src);
    var required = ['level', 'gold', 'exp', 'skill', 'vit', 'str', 'dex', 'mag'];
    var missing = required.filter(function (k) { return !(k in fields); });
    if (missing.length) return { ok: false, reason: 'unmapped fields: ' + missing.join(',') };

    return {
      ok: true,
      win: win,
      fields: fields,
      guards: mapGuards(win),
      encName: found.enc.name,
      decName: found.dec.name,
      encode: function (slot) { return found.enc.fn.call(win, slot || 0); },
      decode: function (str, slot) { return found.dec.fn.call(win, str, slot || 0); },
    };
  }

  // ------------------------------------------------------------------- state

  // GameSave() returns a string cached at shop/level transitions, useless for
  // autosave. Encoding directly reflects the live globals.
  function freshSave(ad) {
    try {
      var s = ad.encode(0);
      return typeof s === 'string' && s.length > 20 ? s : null;
    } catch (e) { return null; }
  }

  function readState(ad) {
    var w = ad.win, f = ad.fields;
    var arr = function (name, n) {
      var v = w[name];
      if (!Array.isArray(v) && !(v && typeof v.length === 'number')) return new Array(n).fill(0);
      var out = [];
      for (var i = 0; i < n; i++) out.push(Number(v[i]) || 0);
      return out;
    };
    var lv = w[f.level];
    return {
      level: (lv && typeof lv === 'object') ? (Number(lv[0]) || 0) : (Number(lv) || 0),
      level2: (lv && typeof lv === 'object') ? (Number(lv[1]) || 0) : 0,
      gold: Number(w[f.gold]) || 0,
      exp: Number(w[f.exp]) || 0,
      skill: arr(f.skill, 8),
      vit: arr(f.vit, 8),
      str: arr(f.str, 8),
      dex: arr(f.dex, 8),
      mag: arr(f.mag, 8),
      cls: f.class ? arr(f.class, 8) : new Array(8).fill(0),
      hp: f.hp ? arr(f.hp, 8) : new Array(8).fill(0),
      stage: Number(w[f.stage]) || 0,
      // Equipment slots 4..7 (main, sub1, sub2 per character) and the bag.
      items: f.item ? readItems(ad) : null,
    };
  }

  /**
   * Read equipment + inventory.
   *
   * The game keeps three parallel arrays over one index space:
   *   item[i]  main item id   (0 = empty)
   *   sub1[i]  gem slot 1 id  (kind 9 only -- the guard enforces this)
   *   sub2[i]  gem slot 2 id
   *
   * 4..7 are the four characters, 16..40 the 25 bag slots. A bag cell has no
   * "grade" of its own: the number shown on it is a column of the item table,
   * so the catalog is the only source for it.
   */
  function readItems(ad) {
    var w = ad.win, f = ad.fields;
    var ids = w[f.item];
    if (!ids) return null;
    var g1 = f.sub1 ? w[f.sub1] : null;
    var g2 = f.sub2 ? w[f.sub2] : null;

    var out = { equip: [], bag: [] };
    for (var c = 0; c < 4; c++) {
      var i = 4 + c;
      out.equip.push({
        main: Number(ids[i]) || 0,
        sub1: g1 ? (Number(g1[i]) || 0) : 0,
        sub2: g2 ? (Number(g2[i]) || 0) : 0,
      });
    }
    for (var s = BAG_FIRST; s <= BAG_LAST; s++) {
      out.bag.push({ id: Number(ids[s]) || 0 });
    }
    return out;
  }

  // Point conservation: sum of all skill points plus every stat, over eight
  // slots, must equal 8*(L1-1) + 8*(L2-1). An equality check every frame, so a
  // write that ignores it freezes the game.
  function totalPoints(s) {
    var sum = 0;
    ['skill', 'vit', 'str', 'dex', 'mag'].forEach(function (k) {
      s[k].forEach(function (v) { sum += v; });
    });
    return sum;
  }

  function budgetFor(l1, l2) {
    return 8 * (l1 - 1) + 8 * ((l2 || 1) - 1);
  }

  // Highest monster level among unlocked stages; a team level more than 12
  // above it is rejected.
  function maxUnlockedMonsterLevel(ad) {
    var g = ad.guards || {}, w = ad.win;
    try {
      var bits = w[g.stageBits];
      // The unlock bit is a resolved *value* (1), not a global name.
      var on = (typeof g.unlockedBit === 'number' && g.unlockedBit) ? g.unlockedBit : 1;
      var cnt = w[g.stageCount], off = w[g.stageOffsets], mons = w[g.monsters];
      if (!bits || !cnt || !off || !mons) return null;
      var li = g.monsterLevelIdx || 0, gi = g.monsterGroupIdx;
      var best = 0;
      for (var a = 0; a < cnt; a++) {
        if (0 === (bits[a] & on)) continue;
        var n = off[a + 1] - off[a];
        for (var b = 0; b < n; b++) {
          var lvl = mons[off[a] + b][li];
          if (best < lvl) best = lvl;
          if (gi != null && mons[off[a] + b][gi] === 1) b++;   // skip group tail
        }
      }
      return best;
    } catch (e) { return null; }
  }

  // ---------------------------------------------------------------- mutation

  /**
   * Experience band for a level, mirroring the guard exactly:
   *
   *   if (SWITCH > level) { floor = Σ(1000*i for i=1..level-1); ceil = floor + 1000*level }
   *   else                { floor = FAR_FLOOR;                      ceil = FAR_CEIL }
   *
   * SWITCH / FAR_FLOOR / FAR_CEIL are per-mod: Ivan's switches at 151, Cavern at
   * 141, ZX at 98. A hard-coded set put the floor below the guard's for the
   * higher levels and the save was rejected on the spot -- the freeze seen at
   * level 99. The values come from mapGuards.
   */
  function expRange(ad, l) {
    var g = (ad && ad.guards) || {};
    var sw = g.expSwitchLevel || 99;
    if (l < sw) {
      var floor = 0;
      for (var i = 1; i < l; i++) floor += 1000 * i;
      return { floor: floor, ceil: floor + 1000 * l };
    }
    return {
      floor: g.farExpFloor != null ? g.farExpFloor : 9870000,
      ceil: g.farExpCeil != null ? g.farExpCeil : 9999999,
    };
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /**
   * The numeric limits this build's guard enforces.
   *
   * Everything the inspector needs to bound its own inputs comes from here
   * rather than from constants, because they differ per mod (level 99 / 141 /
   * 151 / 500, stats 196 / 280 / 300 / 500).
   */
  function limitsOf(ad) {
    var g = (ad && ad.guards) || {};
    return {
      maxLevel: (typeof g.maxLevel === 'number' && g.maxLevel) ? g.maxLevel : 99,
      maxStat: (typeof g.maxStat === 'number' && g.maxStat) ? g.maxStat : 196,
      expSwitchLevel: g.expSwitchLevel != null ? g.expSwitchLevel : 99,
    };
  }

  /**
   * Apply a patch to live game state, keeping every invariant the anti-cheat
   * pass checks. Supported keys: level, gold, exp, skill[], vit[], str[], dex[],
   * mag[].
   * @returns {{ok:boolean, changes:string[], warnings:string[], state:object}}
   */
  function applyPatch(ad, patch) {
    var w = ad.win, f = ad.fields;
    var warnings = [], changes = [];
    var st = readState(ad);
    var before = JSON.parse(JSON.stringify(st));

    // Per-mod limits, read from the guard (see mapGuards).
    var g2 = ad.guards || {};
    var maxLevel = (typeof g2.maxLevel === 'number' && g2.maxLevel) ? g2.maxLevel : 99;
    var maxStat = (typeof g2.maxStat === 'number' && g2.maxStat) ? g2.maxStat : 196;

    // level (clamped to the progress gate)
    var l1 = st.level, l2 = st.level2;
    if (patch.level != null) {
      l1 = clamp(Math.round(patch.level), 1, maxLevel);
      var cap = maxUnlockedMonsterLevel(ad);
      if (cap != null) {
        var allowed = Math.min(maxLevel, cap + 12);
        if (l1 > allowed) l1 = allowed;
      }
    }

    // stats / skill points, bounded by this build's own cap
    ['vit', 'str', 'dex', 'mag'].forEach(function (k) {
      if (!patch[k]) return;
      st[k] = st[k].map(function (v, i) {
        return patch[k][i] != null ? clamp(Math.round(patch[k][i]), 0, maxStat) : v;
      });
    });
    if (patch.skill) {
      st.skill = st.skill.map(function (v, i) {
        return patch.skill[i] != null ? clamp(Math.round(patch.skill[i]), 0, maxStat) : v;
      });
    }

    // rebalance to satisfy conservation
    var budget = budgetFor(l1, l2);
    var sum = totalPoints(st);
    if (sum < budget) {
      // Raise: mirror the game's own level-up rule, which gives *each* of the
      // four characters 2 points per level. Filling character 1 to the cap
      // first (the previous behaviour) produced a legal but nonsensical state:
      // one character holding every unassigned point.
      var need = budget - sum;
      var per = Math.floor(need / 4);
      var extra = need % 4;
      for (var i = 0; i < 4; i++) {
        var add = per + (i < extra ? 1 : 0);
        if (add > 0) st.skill[i] = clamp(st.skill[i] + add, 0, maxStat);
      }
      // Anything still short (a saturated character) goes to whoever has room.
      var short = budget - totalPoints(st);
      for (var i2 = 0; i2 < 4 && short > 0; i2++) {
        var room = maxStat - st.skill[i2];
        var take = Math.min(room, short);
        st.skill[i2] += take;
        short -= take;
      }
      if (short > 0) warnings.push('还剩 ' + short + ' 点无法分配（技能点已达上限）');
    } else if (sum > budget) {
      var over = sum - budget;
      for (var j = 7; j >= 0 && over > 0; j--) {
        var t2 = Math.min(st.skill[j], over);
        st.skill[j] -= t2;
        over -= t2;
      }
      var order = [];
      ['vit', 'str', 'dex', 'mag'].forEach(function (k) {
        for (var k2 = 7; k2 >= 0; k2--) order.push([k, k2]);
      });
      order.sort(function (x, y) { return st[y[0]][y[1]] - st[x[0]][x[1]]; });
      for (var o = 0; o < order.length && over > 0; o++) {
        var kk = order[o][0], ii = order[o][1];
        var t3 = Math.min(st[kk][ii], over);
        st[kk][ii] -= t3;
        over -= t3;
      }
      if (over > 0) warnings.push('需回收 ' + over + ' 点但无可回收');
      else warnings.push('等级下调，已回收 ' + (sum - budget) + ' 点（优先扣未分配技能点）');
    }

    // exp must stay inside the level's band
    var r = expRange(ad, l1);
    var exp = patch.exp != null ? clamp(Math.round(patch.exp), 0, 9999999) : st.exp;
    if (exp < r.floor || exp > r.ceil) {
      var fixed = clamp(exp, r.floor, r.ceil);
      warnings.push('经验 ' + exp + ' 不在 Lv' + l1 + ' 区间 [' + r.floor + ', ' + r.ceil + ']，已修正为 ' + fixed);
      exp = fixed;
    }

    // write back
    if (w[f.level] && typeof w[f.level] === 'object') w[f.level][0] = l1;
    else w[f.level] = l1;
    w[f.gold] = clamp(patch.gold != null ? Math.round(patch.gold) : st.gold, 0, 9999999);
    w[f.exp] = exp;
    for (var q = 0; q < 8; q++) {
      w[f.skill][q] = st.skill[q];
      w[f.vit][q] = st.vit[q];
      w[f.str][q] = st.str[q];
      w[f.dex][q] = st.dex[q];
      w[f.mag][q] = st.mag[q];
    }

    var after = readState(ad);
    ['level', 'gold', 'exp'].forEach(function (k) {
      if (before[k] !== after[k]) changes.push(k + ': ' + before[k] + ' → ' + after[k]);
    });
    if (JSON.stringify(before.skill) !== JSON.stringify(after.skill)) changes.push('技能点已重算');

    var applied = applySave(ad, freshSave(ad));
    if (!applied.ok) warnings.push('存档回写失败：' + applied.reason);

    return { ok: applied.ok, changes: changes, warnings: warnings, state: after };
  }

  // Push a save into the running game: one call stages it, the empty string
  // performs the load. Mirrors the in-page Get/Set buttons.
  function applySave(ad, str) {
    if (!str) return { ok: false, reason: 'no save string' };
    try {
      ad.win.GameLoad(str);
      ad.win.GameLoad('');
      return { ok: true };
    } catch (e) {
      return { ok: false, reason: String(e) };
    }
  }

  // --------------------------------------------------------------------- items

  // Bag slots, inclusive. 4..7 are the four characters' equipment; 16..40 the
  // 25 carried slots.
  var BAG_FIRST = 16;
  var BAG_LAST = 40;

  /**
   * Write items into the bag.
   *
   * Only the bag is touched. Equipment (slots 4..7) is deliberately off limits:
   * the guard checks every character's main slot against its class each frame
   * (`x(slot, job) === cc[i]`), so a weapon in the wrong hands freezes the game
   * the moment it is worn -- and the player does that by dragging, inside the
   * game, where we cannot intercept it.
   *
   * Non-weapon items are safe in any bag slot. A weapon whose class nobody in
   * the party has is still placed (the player may recruit that class later),
   * but it is reported so the warning is visible rather than discovered by a
   * freeze.
   *
   * `sub1`/`sub2` are the *gem* slots (`Ac`/`Bc`), not an item "level": the
   * guard rejects a gem slot whose content is not kind 9, and equipping swaps
   * those slots onto the character. Writing an item's definition level there --
   * which an earlier version did -- froze the game on equip. The number shown on
   * a bag cell comes from the item *table* (`v[id][level]`), so no per-slot
   * storage is needed.
   *
   * @param {Array<{id:number, job?:number}>} entries
   * @param {{replace?:boolean}} opts  replace=true clears the bag first
   * @returns {{ok:boolean, placed:number, skipped:number, warnings:string[]}}
   */
  function addItems(ad, entries, opts) {
    var w = ad.win, f = ad.fields;
    var warnings = [];
    if (!f.item || !w[f.item]) return { ok: false, placed: 0, skipped: entries.length, warnings: ['该模组没有背包字段'] };

    var ids = w[f.item];
    // Cleared with the ids so no stale gem id survives in a reused slot.
    var others = ['sub1', 'sub2'].map(function (k) { return f[k] ? w[f[k]] : null; });

    if (opts && opts.replace) {
      for (var z = BAG_FIRST; z <= BAG_LAST; z++) {
        ids[z] = 0;
        others.forEach(function (arr) { if (arr) arr[z] = 0; });
      }
    }

    // Classes present in the party, for the weapon-fit check below.
    var classes = {};
    try {
      var cls = f.class ? w[f.class] : null;
      for (var c = 0; c < 4; c++) if (cls) classes[Number(cls[c]) || 0] = true;
    } catch (e) { /* class array unavailable */ }

    // Find the first free slot, then fill forward.
    var slot = BAG_FIRST;
    var placed = 0, skipped = 0, unfittable = [];
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      // Only real weapons carry a wearable class code. 0 is "effect" and 9 is
      // the accessories/gems sentinel -- neither is worn in the main slot, so
      // neither can freeze the game this way.
      var job = Number(e.job) || 0;
      if (job >= 1 && job !== 9 && !classes[job]) unfittable.push(job);

      while (slot <= BAG_LAST && ids[slot]) slot++;
      if (slot > BAG_LAST) { skipped += entries.length - i; break; }
      ids[slot] = e.id;
      placed++;
      slot++;
    }
    if (skipped) warnings.push('背包已满，' + skipped + ' 件未放入');
    if (unfittable.length) {
      var uniq = unfittable.filter(function (v, k, a) { return a.indexOf(v) === k; });
      warnings.push('队伍没有职业 ' + uniq.join('/') + ' 的角色，装备这些武器会卡死；可先换职业再装备');
    }

    var applied = applySave(ad, freshSave(ad));
    if (!applied.ok) warnings.push('存档回写失败：' + applied.reason);
    return { ok: applied.ok, placed: placed, skipped: skipped, warnings: warnings };
  }

  /** Total / used bag capacity, for the UI meter. */
  function bagUsage(ad) {
    var w = ad.win, f = ad.fields;
    if (!f.item || !w[f.item]) return { total: 0, used: 0 };
    var ids = w[f.item], used = 0;
    for (var i = BAG_FIRST; i <= BAG_LAST; i++) if (ids[i]) used++;
    return { total: BAG_LAST - BAG_FIRST + 1, used: used };
  }

  /** Empty the bag. */
  function clearBag(ad) {
    var w = ad.win, f = ad.fields;
    if (!f.item || !w[f.item]) return { ok: false };
    var ids = w[f.item], g1 = f.sub1 ? w[f.sub1] : null;
    for (var i = BAG_FIRST; i <= BAG_LAST; i++) {
      ids[i] = 0;
      if (g1) g1[i] = 0;
    }
    var applied = applySave(ad, freshSave(ad));
    return { ok: applied.ok };
  }

  // ------------------------------------------------------------ stage progress

  /**
   * Read the stage book.
   *
   * The game stores one bitfield byte per stage in `ve`:
   *   1 = unlocked (can be entered)
   *   2 = cleared   (boss beaten; this is what gates the level cap)
   *   4 = purchasable with gold
   *
   * The guard derives its level gate from `ve[a] & unlockedBit`, so touching
   * only these bits is exactly the operation the game itself performs on a
   * clear.
   *
   * Names and the map topology are not on `window` (they live in a closure), so
   * a build-time sidecar `sr-stages.json` beside the entry page supplies both.
   * Its `map` array is the game's own table: one `[x, y, type, nextA, nextB]`
   * per stage, where x/y are 8px canvas coordinates and nextA/nextB are the
   * stage indices that stage opens. That is what makes a bonus stage like
   * "Grassland 8" appear off "Grassland 3" rather than as a chapter of its own.
   *
   * @param {{names?:string[], map?:Array}} [sidecar]
   * @returns {{ok:boolean, stages:Array, map:Array|null, total:number}}
   */
  function readStages(ad, sidecar) {
    var g = ad.guards || {}, w = ad.win;
    if (!g.stageBits || !w[g.stageBits]) {
      return { ok: false, stages: [], map: null, total: 0 };
    }
    var names = sidecar && sidecar.names;
    var topo = sidecar && sidecar.map;
    var bits = w[g.stageBits];
    var count = g.stageCount && w[g.stageCount] ? w[g.stageCount] : bits.length;
    // The bit array is allocated larger than the book (200 slots vs 190 stages
    // in Cavern). The name table's length is the true stage count, and writing
    // past it makes the game's own encoder fail, so trust it when present.
    if (names && names.length && names.length < count) count = names.length;
    // unlockedBit / clearedBit are resolved to *values* (1 / 2), not names.
    var unlockedBit = (typeof g.unlockedBit === 'number' && g.unlockedBit) ? g.unlockedBit : 1;
    var clearedBit = (typeof g.clearedBit === 'number' && g.clearedBit) ? g.clearedBit : 2;

    // Highest monster level per stage, from the same tables the guard reads.
    var levels = stageBossLevels(w, g, count);

    var stages = [];
    for (var i = 0; i < count; i++) {
      var state = Number(bits[i]) || 0;
      var name = (names && names[i]) ? names[i] : ('关卡 ' + (i + 1));
      var row = (topo && topo[i]) ? topo[i] : null;
      stages.push({
        index: i,
        name: name,
        level: levels[i] || 0,
        state: state,
        unlocked: (state & unlockedBit) !== 0,
        cleared: (state & clearedBit) !== 0,
        // Map placement + the stages this one opens.
        x: row ? row[0] : 0,
        y: row ? row[1] : 0,
        type: row ? row[2] : 0,
        next: row ? [row[3], row[4]].filter(function (v) { return v > 0; }) : [],
      });
    }

    return {
      ok: true,
      total: count,
      stages: stages,
      map: topo ? stages : null,
      flags: {
        unlocked: unlockedBit,
        cleared: clearedBit,
        purchasable: g.purchasableBit || 4,
      },
    };
  }

  /** Highest monster level per stage; 0 where a table is unavailable. */
  function stageBossLevels(w, g, count) {
    var out = [];
    try {
      var mons = w[g.monsters], off = w[g.stageOffsets];
      var li = g.monsterLevelIdx || 0;
      if (!mons || !off) return out;
      for (var a = 0; a < count; a++) {
        var n = (off[a + 1] || 0) - (off[a] || 0);
        var best = 0;
        for (var b = 0; b < n; b++) {
          var row = mons[off[a] + b];
          if (!row) continue;
          var lv = Number(row[li]) || 0;
          if (lv > best) best = lv;
        }
        out.push(best);
      }
    } catch (e) { /* partial table */ }
    return out;
  }

  /**
   * Apply an explicit set of stages to mark cleared, and verify it loads.
   *
   * This is what the map panel uses: it computes the shortest path from the
   * player's furthest cleared stage to the target and passes just those
   * indices, so a branch sitting next to the path is left alone.
   *
   * Two invariants are enforced here rather than trusted from the caller:
   *   * bits only ever gain flags -- a stage already cleared is never reset, so
   *     the player cannot "un-progress" by picking an earlier target;
   *   * the result must actually load. Builds whose stage table is shorter than
   *     their stage count throw on a high cleared index, so indices are added
   *     one at a time (in order) and the first that fails stops the run.
   *
   * @param {number[]} indices stage indices to mark cleared
   * @param {{total?:number}} [opts]
   * @returns {{ok:boolean, changed:number, applied:number[], blocked:number|null,
   *            warnings:string[]}}
   */
  function applyStageSet(ad, indices, opts) {
    var g = ad.guards || {}, w = ad.win;
    if (!g.stageBits || !w[g.stageBits]) {
      return { ok: false, changed: 0, applied: [], blocked: null, warnings: ['该模组没有关卡位图字段'] };
    }
    var bits = w[g.stageBits];
    var count = g.stageCount && w[g.stageCount] ? w[g.stageCount] : bits.length;
    if (opts && opts.total && opts.total < count) count = opts.total;
    var unlockedBit = (typeof g.unlockedBit === 'number' && g.unlockedBit) ? g.unlockedBit : 1;
    var clearedBit = (typeof g.clearedBit === 'number' && g.clearedBit) ? g.clearedBit : 2;

    // Only indices that are inside the book and not already cleared.
    var want = [];
    var seen = {};
    (indices || []).forEach(function (v) {
      var i = Math.round(v);
      if (!(i >= 0 && i < count)) return;
      if (seen[i]) return;
      seen[i] = true;
      if (((Number(bits[i]) || 0) & clearedBit) === 0) want.push(i);
    });
    want.sort(function (a, b) { return a - b; });

    var warnings = [];
    var applied = [];
    var changed = 0;
    var blocked = null;

    for (var k = 0; k < want.length; k++) {
      var i = want[k];
      var before = Number(bits[i]) || 0;
      bits[i] = before | clearedBit | unlockedBit;   // cleared implies unlocked
      if (canLoad(ad)) {
        applied.push(i);
        if (bits[i] !== before) changed++;
      } else {
        // This build cannot represent that stage as cleared. Undo and stop:
        // every later index is at least as risky.
        bits[i] = before;
        blocked = i;
        warnings.push('第 ' + (i + 1) + ' 关起无法标记通关（该模组关卡表短于关卡数）');
        break;
      }
    }

    var res = applySave(ad, freshSave(ad));
    if (!res.ok) warnings.push('存档回写失败：' + res.reason);
    return { ok: res.ok, changed: changed, applied: applied, blocked: blocked, warnings: warnings };
  }

  /**
   * Mark a contiguous run of stages as reached.
   *
   * Kept for the coarse "advance to here" action; the map panel uses
   * applyStageSet so a branch beside the path is not swept in. Same guarantee as
   * there: flags only ever accumulate, and every write is verified.
   *
   * @param {{from:number, to:number, cleared?:boolean, total?:number}} range
   * @returns {{ok:boolean, changed:number, clearedTo:number, warnings:string[]}}
   */
  function unlockStages(ad, range) {
    var g = ad.guards || {}, w = ad.win;
    if (!g.stageBits || !w[g.stageBits]) {
      return { ok: false, changed: 0, clearedTo: -1, warnings: ['该模组没有关卡位图字段'] };
    }
    var bits = w[g.stageBits];
    var count = g.stageCount && w[g.stageCount] ? w[g.stageCount] : bits.length;
    if (range.total && range.total < count) count = range.total;
    var unlockedBit = (typeof g.unlockedBit === 'number' && g.unlockedBit) ? g.unlockedBit : 1;

    var from = Math.max(0, Math.round(range.from) || 0);
    var to = Math.min(count - 1, Math.round(range.to));
    if (!(to >= from)) return { ok: false, changed: 0, clearedTo: -1, warnings: ['关卡范围无效'] };

    if (range.cleared) {
      var idx = [];
      for (var j = from; j <= to; j++) idx.push(j);
      var r = applyStageSet(ad, idx, { total: count });
      var last = r.applied.length ? r.applied[r.applied.length - 1] : -1;
      return { ok: r.ok, changed: r.changed, clearedTo: last, warnings: r.warnings };
    }

    // Unlock-only: never lowers anything, and unlock bits are always safe.
    var changed = 0;
    for (var i = from; i <= to; i++) {
      var b0 = Number(bits[i]) || 0;
      if ((b0 | unlockedBit) !== b0) { bits[i] = b0 | unlockedBit; changed++; }
    }
    var applied = applySave(ad, freshSave(ad));
    var warnings = [];
    if (!applied.ok) warnings.push('存档回写失败：' + applied.reason);
    return { ok: applied.ok, changed: changed, clearedTo: -1, warnings: warnings };
  }

  /**
   * Would the game accept the current state if it loaded it now?
   *
   * The only honest test is the game's own loader. It is called with the live
   * save string and then immediately again with '' (the same two-call pattern
   * GameLoad needs), and the arrays are restored from a snapshot afterwards so
   * a failed probe leaves no trace.
   */
  function canLoad(ad) {
    var str = freshSave(ad);
    if (!str) return false;

    // Snapshot every array the loader writes, so a rejected load can be undone.
    var w = ad.win, f = ad.fields, g = ad.guards || {};
    var keys = [];
    ['skill', 'vit', 'str', 'dex', 'mag', 'hp', 'class', 'item', 'sub1', 'sub2', 'stage'].forEach(function (k) {
      var name = f[k];
      if (!name) return;
      var v = w[name];
      if (v && typeof v.length === 'number') keys.push([name, Array.prototype.slice.call(v)]);
      else keys.push([name, v]);
    });
    // The stage bit array is what the probe is actually exercising, so it must
    // be restorable -- a failed load may have half-written it.
    if (g.stageBits && w[g.stageBits]) {
      keys.push([g.stageBits, Array.prototype.slice.call(w[g.stageBits])]);
    }
    var levelSnap = Array.isArray(w[f.level]) ? w[f.level].slice() : w[f.level];
    var goldSnap = w[f.gold], expSnap = w[f.exp];

    var ok = true;
    try {
      w.GameLoad(str);
      w.GameLoad('');
    } catch (e) {
      ok = false;
    }

    if (!ok) {
      // Put everything back exactly as it was.
      keys.forEach(function (pair) {
        var name = pair[0], val = pair[1];
        if (Array.isArray(val)) {
          for (var i2 = 0; i2 < val.length; i2++) w[name][i2] = val[i2];
        } else {
          w[name] = val;
        }
      });
      if (Array.isArray(levelSnap)) levelSnap.forEach(function (v, i2) { w[f.level][i2] = v; });
      else w[f.level] = levelSnap;
      w[f.gold] = goldSnap;
      w[f.exp] = expSnap;
    }
    return ok;
  }

  // A null render buffer means the anti-cheat guard already rejected state.
  function isFrozen(ad) {
    var g = ad.guards || {};
    if (g.renderBuf) {
      try { return ad.win[g.renderBuf] === null; } catch (e) { /* fall through */ }
    }
    // Fallback: the two names seen across the builds collected here.
    return ad.win.D === null || ad.win.F === null;
  }

  /**
   * Reset every allocated stat on the four characters back into unspent skill
   * points.
   *
   * Conservation constrains only the *total*, so moving a point from a stat
   * into the skill pool is always legal: the sum is unchanged and every field
   * stays inside 0..196. The skill pool itself holds at most 196, so a
   * character carrying more than that (legal but unusual) spills the excess
   * into the other characters' pools rather than being dropped.
   *
   * @returns {{ok:boolean, moved:number, warnings:string[]}}
   */
  function respec(ad) {
    var st = readState(ad);
    var moved = 0;
    var warnings = [];

    // Only 0..3 are real characters; 4..7 are padding the engine keeps zeroed.
    for (var c = 0; c < 4; c++) {
      var freed = st.vit[c] + st.str[c] + st.dex[c] + st.mag[c];
      if (!freed) continue;
      st.vit[c] = 0; st.str[c] = 0; st.dex[c] = 0; st.mag[c] = 0;

      var take = Math.min(196 - st.skill[c], freed);
      st.skill[c] += take;
      moved += take;
      freed -= take;

      // Spill into any other character with room.
      for (var o = 0; freed > 0 && o < 4; o++) {
        if (o === c) continue;
        var t2 = Math.min(196 - st.skill[o], freed);
        st.skill[o] += t2;
        moved += t2;
        freed -= t2;
      }
      if (freed > 0) warnings.push('角色 ' + (c + 1) + ' 有 ' + freed + ' 点无法回到技能点池（四点全部已满）');
    }

    // Write back directly: the total is unchanged, so applyPatch's rebalancing
    // is not needed and would only fight this result.
    var w = ad.win, f = ad.fields;
    for (var q = 0; q < 8; q++) {
      w[f.skill][q] = st.skill[q];
      w[f.vit][q] = st.vit[q];
      w[f.str][q] = st.str[q];
      w[f.dex][q] = st.dex[q];
      w[f.mag][q] = st.mag[q];
    }
    var applied = applySave(ad, freshSave(ad));
    if (!applied.ok) warnings.push('存档回写失败：' + applied.reason);
    return { ok: applied.ok, moved: moved, warnings: warnings, state: readState(ad) };
  }

  global.SRBridge = {
    attach: attach,
    locate: locate,
    mapFields: mapFields,
    mapGuards: mapGuards,
    freshSave: freshSave,
    readState: readState,
    applyPatch: applyPatch,
    applySave: applySave,
    addItems: addItems,
    bagUsage: bagUsage,
    clearBag: clearBag,
    respec: respec,
    readStages: readStages,
    unlockStages: unlockStages,
    applyStageSet: applyStageSet,
    isFrozen: isFrozen,
    maxUnlockedMonsterLevel: maxUnlockedMonsterLevel,
    totalPoints: totalPoints,
    budgetFor: budgetFor,
    expRange: expRange,
    limitsOf: limitsOf,
  };
})(window);
