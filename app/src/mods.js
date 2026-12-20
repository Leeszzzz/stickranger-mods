/**
 * Mod catalog.
 *
 * Two tiers:
 *   MAIN   the eight builds shown by default. This is what the hub is for.
 *   EXTRA  everything else -- alt builds, older versions, wiped/prototype
 *          branches. Some of these have known compatibility problems, which the
 *          hub states plainly in the section's own blurb.
 *
 * `id` is the localStorage key suffix. Never change it: it namespaces each
 * mod's autosave, and editing it would orphan a player's save.
 *
 * `path` is relative to /mods/. Folder names contain apostrophes, spaces and
 * parentheses, so consumers must encodeURI them.
 */

export const MODS = [
  // ------------------------------------------------------------------- main
  {
    id: 'ivan-8.3b',
    title: "Ivan's Mod",
    version: 'v8.3b',
    author: 'Ivan247, Eashy',
    note: '多数模组的共同底座，新增 Dual Swordsman。',
    path: "Ivan's SR Modded v8.3b - Ivan247/Stick Ranger Modded.html",
    tier: 'main',
  },
  {
    id: 'cavern-2.7',
    title: 'Cavern Chronicles',
    version: 'v2.7',
    author: 'Poisonshot / Searchie',
    note: 'Torcher 和 Cutter 在 Town 最高卖到 Lv6。物品栏可搜索 Beacon 或 Chainsword 查看 Lv7。',
    path: 'SR Cavern Chronicles v2.7 - Poisonshot/Stick Ranger Modded.html',
    tier: 'main',
  },
  {
    id: 'alien-invasion-1.2',
    title: 'Alien Invasion',
    version: 'v1.2',
    author: 'Hachi1',
    note: 'Cave Story OST，Swordsman / Archer / Wizard 职业。',
    path: 'SR Alien Invasion - Lime Green/SR_Alien_Invasion.html',
    tier: 'main',
  },
  {
    id: 'rhc-modded-16.8',
    title: 'RHC Edition',
    version: 'Modded 16.8',
    author: 'RedHardcore',
    note: '新增 Predator / Wizard，改职业成长与武器数值。',
    path: 'RHC Edition - RedHardcore/Mod/SR Modded 16.8/Stick Ranger Modded.html',
    tier: 'main',
  },
  {
    id: 'moon-mod',
    title: 'Moon Mod',
    version: '',
    author: 'Marcossanches131',
    note: '4 个地图节点（含 test），66 件物品。另收录独立版本 Stick Fell。',
    related: 'stick-fell',
    path: 'SR Moon mod (Stick Fell) - Marcossanches131/SR Moon Mod/Stick Ranger Moon Mod.html',
    tier: 'main',
  },
  {
    id: 'topaz-0.9',
    title: 'Topaz',
    version: 'v0.9',
    author: 'RandomMcSomethin',
    note: '9 个地图节点，99 件物品。另收录独立版本 Discontinued。',
    related: 'topaz-discontinued',
    path: 'SR Topaz - RandomMcSomethin/Topaz Mod/Stick Ranger.html',
    tier: 'main',
  },
  {
    id: 'rdb-4cas',
    title: "RDB's SR",
    version: '4CAS',
    author: 'RadiantDarkBlaze / JTF98',
    note: '4 冠 + 全屏清怪，敌人数量三倍。',
    path: "RDB's SR - RadiantDarkBlaze/4CAS_Mod/4 Crowns + All Screens (Standard)/Stick Ranger.html",
    tier: 'main',
  },
  {
    id: 'zx-mod',
    title: 'ZX Mod',
    version: '',
    author: 'ZoshiX',
    note: 'Sniper 换为 Archer，改头与武器。',
    path: 'ZX Mod - ZoshiX/Stick Ranger.html',
    tier: 'main',
  },

  // ------------------------------------------------------------------ extra
  {
    id: 'moon-wiped',
    title: 'Moon Wiped',
    version: '',
    author: 'Marcossanches131',
    note: '4 个地图节点（含 test），66 件物品。',
    related: 'stick-fell',
    path: 'SR Moon mod (Stick Fell) - Marcossanches131/SR Moon Mod/Stick Ranger Wiped.html',
    tier: 'extra',
  },
  {
    id: 'stick-fell',
    title: 'Stick Fell',
    version: '',
    author: 'Marcossanches131',
    note: '独立改版，90 个地图节点，546 件物品。',
    path: 'SR Moon mod (Stick Fell) - Marcossanches131/Stick Fell/Stick Ranger.html',
    tier: 'extra',
  },
  {
    id: 'topaz-discontinued',
    title: 'Topaz',
    version: 'Discontinued',
    author: 'RandomMcSomethin',
    note: '独立分支，90 个地图节点，548 件物品。',
    path: 'SR Topaz - RandomMcSomethin/Discontinued Mod/Stick Ranger.html',
    tier: 'extra',
  },
  {
    id: 'rdb-4cas-dra',
    title: "RDB's SR",
    version: '4CAS DRA',
    author: 'RadiantDarkBlaze',
    note: '4CAS + 爆率调整。',
    path: "RDB's SR - RadiantDarkBlaze/4CAS_Mod/4CAS Drop Rates Adjusted/Stick Ranger.html",
    tier: 'extra',
  },
  {
    id: 'rdb-wiped',
    title: "RDB's SR",
    version: 'Wiped',
    author: 'RadiantDarkBlaze',
    note: 'RDB 的精简分支。',
    path: "RDB's SR - RadiantDarkBlaze/Mod/Stick Ranger Wiped.html",
    tier: 'extra',
  },
];

export const MAIN_MODS = MODS.filter((m) => m.tier === 'main');
export const EXTRA_MODS = MODS.filter((m) => m.tier === 'extra');

export const getMod = (id) => MODS.find((m) => m.id === id);

const BASE = 'mods/';

/** URL for a mod's entry file, with spaces / apostrophes / parens encoded. */
export const modUrl = (mod) => '/' + BASE + encodeURI(mod.path);

/** Same-origin folder of the entry file, trailing slash included. */
export function modDir(mod) {
  const p = '/' + BASE + encodeURI(mod.path);
  return p.slice(0, p.lastIndexOf('/') + 1);
}

/** Display label, e.g. "RHC Edition Modded 16.8". */
export const modLabel = (mod) => (mod.version ? `${mod.title} ${mod.version}` : mod.title);

/**
 * Builds with known compatibility problems, stated plainly rather than hidden.
 * Currently empty.
 */
export const KNOWN_ISSUES = [];
