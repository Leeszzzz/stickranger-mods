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
    guide: '入坑首选',
    note: '从草原一路打到荒原和王宫。13 个职业里，双剑士、锤手和长矛兵各有打法，适合边推图边摸索队伍搭配。',
    path: "Ivan's SR Modded v8.3b - Ivan247/Stick Ranger Modded.html",
    tier: 'main',
  },
  {
    id: 'cavern-2.7',
    title: 'Cavern Chronicles',
    version: 'v2.7',
    author: 'Poisonshot / Searchie',
    guide: '长线首选',
    note: '合集里规模最大，190 个地图节点涵盖深海、幽灵船和元素竞技场。可选 14 个职业，火炬手和切割手的武器只做到 Lv7。',
    path: 'SR Cavern Chronicles v2.7 - Poisonshot/Stick Ranger Modded.html',
    tier: 'main',
  },
  {
    id: 'alien-invasion-1.2',
    title: 'Alien Invasion',
    version: 'v1.2',
    author: 'Hachi1',
    guide: '短篇推荐',
    note: '从训练场出发，穿过洞穴和海岛，迎战巨型 UFO。21 个地图节点里有新怪物、专属配乐和重做的低阶装备，开局就能体验到变化。',
    path: 'SR Alien Invasion - Lime Green/SR_Alien_Invasion.html',
    tier: 'main',
  },
  {
    id: 'rhc-modded-16.8',
    title: 'RHC Edition',
    version: 'Modded 16.8',
    author: 'RedHardcore',
    guide: '配装推荐',
    note: '双剑士交替挥砍，锤手靠重击击退敌人。合成道具能把一项属性换成另一项，甚至扣成负数，适合爱研究极限配装的玩家。',
    path: 'RHC Edition - RedHardcore/Mod/SR Modded 16.8/Stick Ranger Modded.html',
    tier: 'main',
  },
  {
    id: 'moon-mod',
    title: 'Moon Mod',
    version: '',
    author: 'Marcossanches131',
    guide: '早期原型',
    note: '亮点是机器人职业和月面武器。地图只有月球基地、两段月面关和一个测试点。图鉴虽有十页，实际能玩的内容很短，适合尝鲜。',
    related: 'stick-fell',
    path: 'SR Moon mod (Stick Fell) - Marcossanches131/SR Moon Mod/Stick Ranger Moon Mod.html',
    tier: 'main',
  },
  {
    id: 'topaz-0.9',
    title: 'Topaz',
    version: 'v0.9',
    author: 'RandomMcSomethin',
    guide: '短篇试玩',
    note: '从海滩小屋出发，沿岔路探访海岛商店和秘密海域。自制界面和战斗音效很有辨识度，但地图只有 9 个节点，想玩长线可看下方停更版。',
    related: 'topaz-discontinued',
    path: 'SR Topaz - RandomMcSomethin/Topaz Mod/Stick Ranger.html',
    tier: 'main',
  },
  {
    id: 'rdb-4cas',
    title: "RDB's SR",
    version: '4CAS',
    author: 'RadiantDarkBlaze / JTF98',
    guide: '高难挑战',
    note: '敌人数增至三倍，每一屏都得清完才能前进。熟悉的关卡变成持久战，清群、控场和续航都得兼顾。适合已经打熟原版的玩家。',
    path: "RDB's SR - RadiantDarkBlaze/4CAS_Mod/4 Crowns + All Screens (Standard)/Stick Ranger.html",
    tier: 'main',
  },
  {
    id: 'zx-mod',
    title: 'ZX Mod',
    version: '',
    author: 'ZoshiX',
    guide: '轻度改版',
    note: '保留草原、城堡到地狱的熟悉路线，狙击手改为弓箭手，可以走多重箭或贯穿箭路线。适合想换套武器重玩原版的玩家。',
    path: 'ZX Mod - ZoshiX/Stick Ranger.html',
    tier: 'main',
  },

  // ------------------------------------------------------------------ extra
  {
    id: 'moon-wiped',
    title: 'Moon Wiped',
    version: '',
    author: 'Marcossanches131',
    guide: '原型分支',
    note: '同样能选机器人，地图和物品规模与 Moon Mod 相同。玩过月球版就可以跳过，想另开一队试职业则可用这份独立存档。',
    related: 'stick-fell',
    path: 'SR Moon mod (Stick Fell) - Marcossanches131/SR Moon Mod/Stick Ranger Wiped.html',
    tier: 'extra',
  },
  {
    id: 'stick-fell',
    title: 'Stick Fell',
    version: '',
    author: 'Marcossanches131',
    guide: '主题改版',
    note: '走出起始街道，迎面就是七段地狱关。沿用八个基础职业，地图有 90 个节点。和月球版出自同一作者，想玩更长的流程可以选这版。',
    path: 'SR Moon mod (Stick Fell) - Marcossanches131/Stick Fell/Stick Ranger.html',
    tier: 'extra',
  },
  {
    id: 'topaz-discontinued',
    title: 'Topaz',
    version: 'Discontinued',
    author: 'RandomMcSomethin',
    guide: '长线旧版',
    note: '从海岸线起步，前段有登山、城堡地下室和冰洞，后段回到熟悉的沙漠与地狱。虽已停更，地图仍有 90 个节点，比 v0.9 更适合长期养队。',
    path: 'SR Topaz - RandomMcSomethin/Discontinued Mod/Stick Ranger.html',
    tier: 'extra',
  },
  {
    id: 'rdb-4cas-dra',
    title: "RDB's SR",
    version: '4CAS DRA',
    author: 'RadiantDarkBlaze',
    guide: '掉率调整版',
    note: '同样要逐屏清掉三倍敌人。开局到绿洲的掉率经过调整，方便前期凑装备、试打法。绿洲之后与标准版一致。',
    path: "RDB's SR - RadiantDarkBlaze/4CAS_Mod/4CAS Drop Rates Adjusted/Stick Ranger.html",
    tier: 'extra',
  },
  {
    id: 'rdb-wiped',
    title: "RDB's SR",
    version: 'Wiped',
    author: 'RadiantDarkBlaze',
    guide: '测试底板',
    note: '只保留城镇和起始街道，物品共 11 件。适合快速试用初始武器或测试存档功能。想挑战三倍敌人，请选 4CAS。',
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
