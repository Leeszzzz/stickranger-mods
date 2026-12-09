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

    // The indices above are *constant names* in the source (e.g. `Le`), not
    // numbers. Resolve them to their live values, which is what array indexing
    // actually needs. Without this the gate silently reads undefined and
    // reports a cap of 0.
    ['monsterLevelIdx', 'monsterGroupIdx'].forEach(function (key) {
      if (!g[key]) return;
      var v = win[g[key]];
      g[key] = (typeof v === 'number') ? v : null;
    });
    // Off-by-one group marker: when the group index is unavailable, start at
    // index 0 which is the monster level in every SR build seen here.
    if (g.monsterLevelIdx == null) g.monsterLevelIdx = 0;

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
   *   item[i]  item id        (0 = empty)
   *   sub1[i]  sub-slot 1 id  (gems/cards)  -- also the bag "grade" field
   *   sub2[i]  sub-slot 2 id
   *
   * 4..7 are the four characters, 16..40 the 25 bag slots.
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
    for (var s = 16; s <= 40; s++) {
      out.bag.push({ id: Number(ids[s]) || 0, grade: g1 ? (Number(g1[s]) || 0) : 0 });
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
      var bits = w[g.stageBits], on = w[g.unlockedBit];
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

  function expRange(l) {
    var floor, ceil;
    if (l < 98) {
      floor = 0;
      for (var i = 1; i < l; i++) floor += 1000 * i;
      ceil = floor + 1000 * l;
    } else {
      floor = 4753000;
      ceil = 9999999;
    }
    return { floor: floor, ceil: ceil };
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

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

    // level (clamped to the progress gate)
    var l1 = st.level, l2 = st.level2;
    if (patch.level != null) {
      l1 = clamp(Math.round(patch.level), 1, 99);
      var cap = maxUnlockedMonsterLevel(ad);
      if (cap != null) {
        var allowed = Math.min(99, cap + 12);
        if (l1 > allowed) {
          warnings.push('等级 ' + l1 + ' 超出关卡进度上限 ' + allowed + '（已通关最高怪 Lv' + cap + ' + 12），已钳制');
          l1 = allowed;
        }
      }
    }

    // stats / skill points, bounded 0..196
    ['vit', 'str', 'dex', 'mag'].forEach(function (k) {
      if (!patch[k]) return;
      st[k] = st[k].map(function (v, i) {
        return patch[k][i] != null ? clamp(Math.round(patch[k][i]), 0, 196) : v;
      });
    });
    if (patch.skill) {
      st.skill = st.skill.map(function (v, i) {
        return patch.skill[i] != null ? clamp(Math.round(patch.skill[i]), 0, 196) : v;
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
        if (add > 0) st.skill[i] = clamp(st.skill[i] + add, 0, 196);
        if (i < extra && add > 0 && st.skill[i] >= 196) {
          // Character is saturated; the remainder would be lost otherwise.
          warnings.push('角色 ' + (i + 1) + ' 技能点已达 196 上限，部分点数无法分配');
        }
      }
      // Anything still short (a saturated character) goes to whoever has room.
      var short = budget - totalPoints(st);
      for (var i2 = 0; i2 < 4 && short > 0; i2++) {
        var room = 196 - st.skill[i2];
        var take = Math.min(room, short);
        st.skill[i2] += take;
        short -= take;
      }
      if (short > 0) warnings.push('还剩 ' + short + ' 点无法分配（技能点已达 196 上限）');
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
    var r = expRange(l1);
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
   * Equipment (slots 4..7) is deliberately off limits here: its main slot is
   * checked against the character's class every frame, so a wrong guess freezes
   * the game. The bag has no such constraint.
   *
   * @param {Array<{id:number, grade?:number}>} entries
   * @param {{replace?:boolean}} opts  replace=true clears the bag first
   * @returns {{ok:boolean, placed:number, skipped:number, warnings:string[]}}
   */
  function addItems(ad, entries, opts) {
    var w = ad.win, f = ad.fields;
    var warnings = [];
    if (!f.item || !w[f.item]) return { ok: false, placed: 0, skipped: entries.length, warnings: ['该模组没有背包字段'] };

    var ids = w[f.item];
    var g1 = f.sub1 ? w[f.sub1] : null;
    var gradeArr = g1 || w[f.itemLevel];

    if (opts && opts.replace) {
      for (var z = BAG_FIRST; z <= BAG_LAST; z++) {
        ids[z] = 0;
        if (gradeArr) gradeArr[z] = 0;
      }
    }

    // Find the first free slot, then fill forward.
    var slot = BAG_FIRST;
    var placed = 0, skipped = 0;
    for (var i = 0; i < entries.length; i++) {
      while (slot <= BAG_LAST && ids[slot]) slot++;
      if (slot > BAG_LAST) { skipped += entries.length - i; break; }
      var e = entries[i];
      ids[slot] = e.id;
      if (gradeArr && e.grade != null) gradeArr[slot] = e.grade;
      placed++;
      slot++;
    }
    if (skipped) warnings.push('背包已满，' + skipped + ' 件未放入');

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

  // A null render buffer means the anti-cheat pass already rejected state.
  function isFrozen(ad) {
    return ad.win.D === null || ad.win.E === null;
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
    isFrozen: isFrozen,
    maxUnlockedMonsterLevel: maxUnlockedMonsterLevel,
    totalPoints: totalPoints,
    budgetFor: budgetFor,
    expRange: expRange,
  };
})(window);
