/*
 * SRItems -- item catalog read straight out of a running mod.
 *
 * This is injected into the game iframe (same as sr-bridge.js) because the item
 * table only exists as a live global. Every mod names it differently (`v`, `u`,
 * `t`...), and some are minified while others are beautified, so the table is
 * located by *shape* rather than by name:
 *
 *   entry[0] is a string  (display name)
 *   entry[4] is a number  (kind  -> sprite tile index)
 *   entry[5] is a number  (job   -> weapon class, 0/9 = non-weapon)
 *
 * Validated across every build in this repo; exactly one global matches.
 */
(function (global) {
  'use strict';

  // Field offsets inside an item tuple. Stable across SR generations; only the
  // contents vary, so these are documented once here rather than per mod.
  var F = {
    name: 0,
    grade: 1,
    price: 2,
    icon: 3,      // NOT the sprite index
    kind: 4,      // sprite tile index AND romantic category
    job: 5,       // 1..8 weapon classes, 9 = accessory, 0 = effect/consumable
    color: 6,     // 0xAARRGGBB
    type: 7,
    atMin: 12,
    atMax: 13,
    agiMin: 14,
    agiMax: 15,
    range: 16,
    dmgType: 34,
    mp: 36,
    text1: 10,
    text2: 11,
  };

  var DMG_TYPES = ['物理', '火', '冰', '雷', '毒', '冰结'];

  /**
   * Find the item table on the game window.
   * @returns {{name:string, table:Array}|null}
   */
  function locateTable(win) {
    var names;
    try { names = Object.getOwnPropertyNames(win); } catch (e) { return null; }
    for (var i = 0; i < names.length; i++) {
      var v;
      try { v = win[names[i]]; } catch (e) { continue; }
      if (!Array.isArray(v) || v.length < 50) continue;
      // Skip the 4x8 stat arrays etc. by sampling for the item tuple shape.
      var ok = 0, seen = 0;
      for (var j = 1; j < Math.min(v.length, 80); j++) {
        var e = v[j];
        if (!e) continue;
        seen++;
        if (Array.isArray(e) && typeof e[0] === 'string' &&
            typeof e[4] === 'number' && typeof e[5] === 'number') ok++;
      }
      if (seen && ok / seen > 0.9) return { name: names[i], table: v };
    }
    return null;
  }

  /** Normalise one raw tuple into a plain object. */
  function parseItem(id, e) {
    if (!e || typeof e[0] !== 'string') return null;
    var num = function (k) { return typeof e[k] === 'number' ? e[k] : 0; };
    return {
      id: id,
      name: e[F.name],
      grade: num(F.grade),
      price: num(F.price),
      kind: num(F.kind),
      job: num(F.job),
      color: num(F.color) >>> 0,
      type: num(F.type),
      atMin: num(F.atMin),
      atMax: num(F.atMax),
      agiMin: num(F.agiMin),
      agiMax: num(F.agiMax),
      range: num(F.range),
      dmgType: num(F.dmgType),
      mp: num(F.mp),
      text1: e[F.text1] || '',
      text2: e[F.text2] || '',
    };
  }

  /**
   * Effect-only entries: kind 0, job 0, price 0. These are engine parameters
   * (e.g. Fire Spirit's cloud), not items a player can own.
   */
  function isPhantom(it) {
    return it.kind === 0 && it.job === 0 && it.price === 0;
  }

  /**
   * Category, mirroring the official grouping.
   *
   * Three passes, in order:
   *   1. weapons        job>=1 with an attack range -- includes mod classes at 10+
   *   2. canonical kind the vanilla table's kind codes still work, and mods keep
   *                     using them for their own copies of those items
   *   3. type           mods that mint new kinds (Cavern uses 107/108 for its own
   *                     stones) still keep the vanilla `type` code, so it is the
   *                     fallback that reunites them with their family
   * Anything left is genuinely mod-specific → 模组物品.
   */
  function category(it) {
    if (isWeapon(it)) return '武器';

    var k = it.kind;
    if (k === 6) return '石头';
    if (k === 7) return '水晶';
    if (k === 8) return '宝石';
    if (k === 10) return '牌子';
    if (k === 39) return '符文';
    if (k === 40) return '魂';
    if (k === 63) return '皇冠';
    if (k === 9 || (k >= 46 && k <= 59) || k === 62) return '卡片';
    if (k === 0 || k === 12) return '消耗品';

    // Kind is a mod invention; the type code may still identify the family.
    var byType = CATEGORY_BY_TYPE[it.type];
    if (byType) return byType;

    return '模组物品';
  }

  /**
   * type → category, for mod items that use a novel kind.
   *
   * Derived from the vanilla table where kind and type agree: stones are type
   * 1..5, crystals 6..10, jewels 13..20/53/61, medals 33..36, charms 38..40,
   * souls 48, dusts 49, accumulators 50..52, and the effect cards 11..12 /
   * 21..32 / 37 / 42..47 / 54..62.
   *
   * Deliberately incomplete: only ranges that are unambiguous in the data are
   * mapped, so anything else stays in 模组物品 rather than being miscategorised.
   */
  var CATEGORY_BY_TYPE = (function () {
    var m = {};
    // Stones: type 1..5
    [1, 2, 3, 4, 5].forEach(function (t) { m[t] = '石头'; });
    // Crystals: type 6..10
    [6, 7, 8, 9, 10].forEach(function (t) { m[t] = '水晶'; });
    // Jewels: type 13..20, 53, 61
    [13, 14, 15, 16, 17, 18, 19, 20, 53, 61].forEach(function (t) { m[t] = '宝石'; });
    // Medals: 33..36, 64
    [33, 34, 35, 36, 64].forEach(function (t) { m[t] = '牌子'; });
    // Charms: 38..40
    [38, 39, 40].forEach(function (t) { m[t] = '符文'; });
    // Souls / spirits: 48, 41
    m[48] = '魂';
    m[41] = '魂';
    // Dusts and accumulators are mod-only concepts with no vanilla family; they
    // live in 模组物品 by design, but keep the codes documented here so the set
    // of "unknown" items stays meaningful: 49 = dust, 50..52 = accumulator.
    // Cards: self-cards and effect cards
    [11, 12, 21, 22, 23, 24, 25, 26, 27, 28, 29, 32, 37,
     42, 43, 44, 45, 46, 47, 54, 55, 56, 57, 58, 59, 60, 62].forEach(function (t) { m[t] = '卡片'; });
    // Crowns
    m[65] = '皇冠';
    m[67] = '皇冠';
    m[68] = '皇冠';
    return m;
  })();

  // '模组物品' is last: it is the catch-all for things a mod invented that do not
  // fit the canonical kinds (new accessories, dusts, accumulators...).
  var CATEGORY_ORDER = ['武器', '石头', '水晶', '宝石', '卡片', '牌子', '符文', '魂', '皇冠', '消耗品', '模组物品'];

  // Weapon class names. Mods add classes at job>=10, so this list only covers
  // the canonical eight; sr-items discovers extra jobs from the data itself.
  var JOB_NAMES = ['—', '拳套', '剑', '弓', '法术', '法杖', '枪械', '鞭', '环'];

  /**
   * Is this entry a weapon?
   *
   * Not just `job 1..8`: mods bolt new classes on at job 10+. What actually
   * separates a weapon from an accessory is that weapons carry an attack range
   * (atMin/atMax at 12/13) and an AGI window, while accessories describe a
   * percentage effect in text instead.
   *
   * Job 9 is the canonical "not a weapon" sentinel; job 0 is an engine effect.
   */
  function isWeapon(it) {
    if (it.job === 9 || it.job === 0) return false;
    if (it.atMax > 0 || it.atMin > 0) return true;
    // A few starter weapons have 0 AT but still set the AGI window.
    return it.agiMax > 0 && it.job >= 1;
  }

  /**
   * Name a weapon class.
   *
   * job 1..8 have canonical names. Mods add classes at 10+ and the game data
   * carries no name for them, so derive one from the items: the lowest-level
   * member is the starter weapon and reads as a clean label ("Feather Hammer").
   */
  function jobLabel(job, sampleItems) {
    if (job >= 1 && job <= 8) return JOB_NAMES[job];
    if (sampleItems && sampleItems.length) {
      var pool = sampleItems.slice().sort(function (a, b) { return a.grade - b.grade; });
      for (var i = 0; i < pool.length; i++) {
        var n = pool[i].name.trim();
        // Later tiers carry a trailing digit ("Fire Sword 2"); the base one does not.
        if (n && !/\d$/.test(n)) return n;
      }
      return pool[0].name.trim();
    }
    return '职业 ' + job;
  }

  function buildSubcategories(items) {
    var byCat = {};
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      (byCat[it.category] = byCat[it.category] || []).push(it);
    }

    var result = {};
    Object.keys(byCat).forEach(function (cat) {
      var list = byCat[cat];
      var subs;

      if (cat === '武器') {
        // One entry per weapon class actually present.
        var byJob = {};
        list.forEach(function (it) {
          if (it.job >= 1) (byJob[it.job] = byJob[it.job] || []).push(it);
        });
        subs = Object.keys(byJob).map(function (j) {
          return { key: 'job:' + j, label: jobLabel(+j, byJob[j]), count: byJob[j].length };
        }).sort(function (a, b) {
          return parseInt(a.key.slice(4), 10) - parseInt(b.key.slice(4), 10);
        });

      } else if (cat === '模组物品') {
        // Each kind is a family; label it with the base member's name.
        var byKind = {};
        list.forEach(function (it) { (byKind[it.kind] = byKind[it.kind] || []).push(it); });
        subs = Object.keys(byKind).map(function (k) {
          var group = byKind[k].slice().sort(function (a, b) { return a.grade - b.grade; });
          var base = group[0].name.replace(/\s+\d+$/, '').trim();
          return { key: 'kind:' + k, label: base, count: group.length };
        }).sort(function (a, b) { return a.label.localeCompare(b.label); });

      } else {
        // Single-kind categories: sub-divide by item level.
        var byGrade = {};
        list.forEach(function (it) { (byGrade[it.grade] = byGrade[it.grade] || 0); byGrade[it.grade]++; });
        subs = Object.keys(byGrade).map(function (g) {
          return { key: 'grade:' + g, label: 'Lv' + g, count: byGrade[g] };
        }).sort(function (a, b) {
          return parseInt(a.key.slice(6), 10) - parseInt(b.key.slice(6), 10);
        });
      }

      result[cat] = subs;
    });
    return result;
  }

  /**
   * Build a catalog bound to one game window.
   * @returns {{ok:boolean, reason?:string, items:Array, byId:Object, categories:Array, sheet:Object}}
   */
  function attach(win) {
    var found = locateTable(win);
    if (!found) return { ok: false, reason: 'item table not found' };

    var items = [];       // pickable + stat entries, id order
    var byId = {};
    for (var i = 0; i < found.table.length; i++) {
      var it = parseItem(i, found.table[i]);
      if (!it) continue;
      it.category = category(it);
      it.phantom = isPhantom(it);
      byId[i] = it;
      if (!it.phantom) items.push(it);
    }

    return {
      ok: true,
      tableName: found.name,
      items: items,
      byId: byId,
      categories: CATEGORY_ORDER,
      subcategories: buildSubcategories(items),
      jobNames: JOB_NAMES,
      dmgTypes: DMG_TYPES,
      sheet: spriteSheet(win),
    };
  }

  // ------------------------------------------------------------- sprite sheet

  /**
   * Locate the mod's own item.gif and measure it.
   *
   * The game loads sprites with `new Image()`, which never enters the DOM, so
   * document.images is empty. Instead we find the asset-prefix global (a string
   * ending in '/', typically './data/' or an absolute equivalent), resolve it
   * against the frame's base URL, and measure the sheet by loading it here.
   *
   * Tile count differs per mod (63 in the oldest builds, 120 in Cavern), so the
   * sheet is measured rather than assumed. Tiles are 24x24 in one row.
   */
  function spriteSheet(win) {
    // Candidates: short globals ending in '/'. The prefix name drifts between
    // builds, so collect all and let the probe decide which one actually
    // resolves to the sheet.
    var prefixes = [];
    try {
      var names = Object.getOwnPropertyNames(win);
      for (var i = 0; i < names.length; i++) {
        if (names[i] === 'location' || names[i] === 'name') continue;
        var v;
        try { v = win[names[i]]; } catch (e) { continue; }
        if (typeof v === 'string' && v.length <= 64 && /\/$/.test(v)) prefixes.push(v);
      }
    } catch (e) { /* fall through */ }
    if (!prefixes.length) prefixes.push('./data/');

    // A <base> element (present on synthesised host pages) overrides location
    // for relative URLs, so prefer it when resolving.
    var docBase = win.location.href;
    try {
      var b = win.document.querySelector('base');
      if (b && b.href) docBase = b.href;
    } catch (e) { /* keep location */ }

    // Most builds call it item.gif, but Moon Mod ships item.png. Probe both
    // extensions in every candidate directory before giving up.
    var FILES = ['item.gif', 'item.png'];

    function resolve(base, file) {
      try { return new URL(base + file, docBase).href; } catch (e) { return null; }
    }

    var info = { url: null, tile: 24, tiles: 0, width: 0, height: 0, ready: null };

    // Try each candidate in turn; first one that loads wins.
    info.ready = prefixes.reduce(function (chain, base) {
      return chain.then(function (settled) {
        if (settled) return settled;
        return FILES.reduce(function (inner, file) {
          return inner.then(function (won) {
            if (won) return won;
            var url = resolve(base, file);
            if (!url) return null;
            return new Promise(function (done) {
              var im = new win.Image();
              im.onload = function () {
                if (!im.naturalWidth) return done(null);
                info.url = url;
                info.width = im.naturalWidth;
                info.height = im.naturalHeight;
                info.tiles = Math.floor(im.naturalWidth / 24);
                done(info);
              };
              im.onerror = function () { done(null); };
              im.src = url;
            });
          });
        }, Promise.resolve(null));
      });
    }, Promise.resolve(null));

    return info;
  }

  global.SRItems = {
    attach: attach,
    locateTable: locateTable,
    category: category,
    CATEGORY_ORDER: CATEGORY_ORDER,
    JOB_NAMES: JOB_NAMES,
    DMG_TYPES: DMG_TYPES,
  };
})(window);
