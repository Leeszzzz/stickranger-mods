<script setup>
/**
 * Stage progress.
 *
 * The game is a linear run with branches: each stage's map row names the stages
 * it opens. So advancing is a question of *order along the map*, not of stage
 * index or of name.
 *
 * Two unlock modes, because both are legitimate:
 *   按需  clear only the stages on the shortest path to the target, so a branch
 *         beside the route (Lake, next to Grassland 4) is left untouched.
 *   全量  clear every stage that comes before the target in map order, the state
 *         a player who cleared everything along the way would have.
 *
 * The chapter list follows the map's traversal order, so a bonus stage that the
 * map places after "Grassland 3" is listed there -- not appended at the bottom
 * just because its index is large.
 *
 * Progress only ever accumulates: applyStageSet refuses to clear bits, so
 * picking an earlier target can never undo what is already done.
 */
import { ref, computed } from 'vue';
import StageMap from './StageMap.vue';

const props = defineProps({
  stages: { type: Object, default: null },
  applyStages: { type: Function, required: true },
});


const message = ref(null);
const hover = ref(null);
const zoomed = ref(false);
const mode = ref('need');   // 'need' = shortest path, 'all' = everything before

const list = computed(() => (props.stages && props.stages.ok ? props.stages.stages : []));
const total = computed(() => list.value.length);
const hasMap = computed(() => !!(props.stages && props.stages.ok && props.stages.map));
const clearedCount = computed(() => list.value.filter((s) => s.cleared).length);

// The furthest stage already cleared, and everything cleared (for path start).
const lastCleared = computed(() => {
  let last = -1;
  for (const s of list.value) if (s.cleared) last = Math.max(last, s.index);
  return last;
});

// A stage is "done" if the save says so; the map colours from this, not from a
// preview marker, so what you see is what the save holds.
const doneSet = computed(() => {
  const set = new Set();
  for (const s of list.value) if (s.cleared) set.add(s.index);
  return set;
});

const progress = computed(() => (total.value ? clearedCount.value / total.value : 0));

/* ------------------------------------------------------- shortest-path plan */

// Adjacency from the map rows: stage -> stages it opens.
const adjacency = computed(() => {
  const adj = {};
  for (const s of list.value) {
    if (!adj[s.index]) adj[s.index] = [];
    for (const n of s.next) {
      if (!adj[s.index].includes(n)) adj[s.index].push(n);
    }
  }
  return adj;
});

// Reverse edges, needed to walk *back* from a target to a cleared stage.
const parents = computed(() => {
  const par = {};
  for (const [from, tos] of Object.entries(adjacency.value)) {
    for (const t of tos) {
      if (!par[t]) par[t] = [];
      par[t].push(Number(from));
    }
  }
  return par;
});

// Depth of each stage in the map, breadth-first from stage 0.
const depthOf = computed(() => {
  const adj = adjacency.value;
  const dist = new Map([[0, 0]]);
  const queue = [0];
  while (queue.length) {
    const cur = queue.shift();
    for (const n of (adj[cur] || [])) {
      if (!dist.has(n)) { dist.set(n, dist.get(cur) + 1); queue.push(n); }
    }
  }
  return dist;
});

/**
 * Stages the chosen target needs, in the current mode.
 *
 *   按需  the shortest chain from the player's progress to the target, found by
 *         walking parents back to the nearest cleared stage and then forward
 *         again. Side branches are not touched.
 *   全量  every stage that precedes the target in map order, i.e. the state a
 *         player who cleared everything along the route would have.
 *
 * Already-cleared stages are never included, and never removed: progress only
 * accumulates.
 */
const planFor = (target) => {
  if (target == null || target < 0) return [];
  const done = doneSet.value;
  if (done.has(target)) return [];

  if (mode.value === 'all') {
    // Everything the map reaches no later than the target: every stage at a
    // shallower depth, plus same-depth stages that come before it in index
    // order. That is the state of a player who cleared every stage on the way
    // in, as opposed to the single route the 按需 mode takes.
    const targetDepth = depthOf.value.get(target);
    if (targetDepth == null) return [];
    const out = [];
    for (const s of list.value) {
      if (done.has(s.index)) continue;
      const d = depthOf.value.get(s.index);
      if (d == null) continue;
      if (d < targetDepth || (d === targetDepth && s.index <= target)) out.push(s.index);
    }
    return out;
  }

  // --- shortest path -------------------------------------------------------
  const par = parents.value;
  const seen = new Set([target]);
  const queue = [target];
  let found = null;
  while (queue.length) {
    const cur = queue.shift();
    if (cur === 0 || done.has(cur)) { found = cur; break; }
    for (const p of (par[cur] || [])) {
      if (seen.has(p)) continue;
      seen.add(p);
      queue.push(p);
    }
  }

  if (found == null) {
    // Unreachable through the table: fall back to the index interval, which is
    // what a linear playthrough would require.
    const from = lastCleared.value + 1;
    const out = [];
    for (let i = from; i <= target; i++) if (!done.has(i)) out.push(i);
    return out;
  }

  // Rebuild one shortest chain from `found` forward to `target`.
  const cameFrom = new Map([[found, null]]);
  const q2 = [found];
  while (q2.length) {
    const cur = q2.shift();
    if (cur === target) break;
    for (const t of (adjacency.value[cur] || [])) {
      if (cameFrom.has(t)) continue;
      cameFrom.set(t, cur);
      q2.push(t);
    }
  }
  if (!cameFrom.has(target)) {
    const from = lastCleared.value + 1;
    const out = [];
    for (let i = from; i <= target; i++) if (!done.has(i)) out.push(i);
    return out;
  }
  const path = [];
  for (let cur = target; cur != null; cur = cameFrom.get(cur)) path.push(cur);
  path.reverse();
  return path.filter((i) => !done.has(i));
};

const plan = ref([]);
const target = ref(null);

function pick(index) {
  if (mode.value === 'book') mode.value = 'need';
  message.value = null;
  target.value = index;
  plan.value = planFor(index);
}

// Switching mode re-plans the current target.
function setMode(m) {
  mode.value = m;
  message.value = null;
  if (m === 'book') {
    target.value = null;
    plan.value = list.value.filter(s => !s.cleared).map(s => s.index);
  } else {
    plan.value = target.value == null ? [] : planFor(target.value);
  }
}

const planText = computed(() => {
  if (target.value == null) return '';
  if (!plan.value.length) return '已完成';
  return `需解锁 ${plan.value.length} 关`;
});

function commit() {
  if (!plan.value.length) return;
  const res = props.applyStages(plan.value.slice());
  if (!res) return;
  const lines = [];
  if (res.ok) lines.push(`已标记通关 ${res.changed} 关`);
  if (res.warnings && res.warnings.length) lines.push(...res.warnings);
  message.value = { kind: res.ok ? 'ok' : 'bad', lines };
  if (!res.ok) return;
  plan.value = [];
  target.value = null;
}

/* ------------------------------------------------------------------ map view */

const dotR = computed(() => {
  const b = bounds.value;
  const w = Math.max(8, b.x1 - b.x0);
  const h = Math.max(8, b.y1 - b.y0);
  // Node side scales with the map's *height* (the dimension that limits the fit),
  // so every node looks the same size and stays legible on flat maps too.
  return Math.min(w, h) * 0.022;
});

const bounds = computed(() => {
  const pts = list.value.filter((s) => s.x || s.y);
  if (!pts.length) return { x0: 0, y0: 0, x1: 64, y1: 48 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of pts) {
    x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y);
    x1 = Math.max(x1, s.x); y1 = Math.max(y1, s.y);
  }
  return { x0: x0 - 1, y0: y0 - 1, x1: x1 + 1, y1: y1 + 1 };
});

const viewBox = computed(() => {
  const b = bounds.value;
  const w = Math.max(8, b.x1 - b.x0);
  const h = Math.max(8, b.y1 - b.y0);
  return `${b.x0 - 1} ${b.y0 - 1} ${w + 2} ${h + 2}`;
});

const edges = computed(() => {
  const out = [];
  const byIndex = {};
  for (const s of list.value) byIndex[s.index] = s;
  for (const s of list.value) {
    for (const n of s.next) {
      const t = byIndex[n];
      if (t) out.push({ from: s, to: t });
    }
  }
  return out;
});

// The list under the map button.
//
// Two things have to be true at once, and they conflict unless both are handled
// deliberately:
//   * one row per family       -- a family's stages must not be split just
//                                 because the map interleaves another one
//                                 (Grassland 1-3, Hill Country 1, Grassland 4);
//   * ordered by the map        -- a family must sit where the route reaches it,
//                                 not at the bottom because its index is large
//                                 ("Grassland 8" is stage 130 but sits deep in
//                                 the early game).
//
// So families are built first, and each family is placed by its *shallowest*
// member: the point in the route where you first meet it. Members keep index
// order within the row, which matches how the pips read left to right.
const chapters = computed(() => {
  const fam = (n) => String(n).replace(/\s+[0-9]+$/, '').trim();
  const depth = depthOf.value;
  const far = 1 << 20;

  const groups = new Map();
  for (const s of list.value) {
    const f = fam(s.name);
    if (!groups.has(f)) groups.set(f, []);
    groups.get(f).push(s);
  }

  const rows = [...groups.entries()].map(([name, stages]) => {
    stages.sort((a, b) => a.index - b.index);
    // Where the route first meets this family.
    let bestDepth = far, bestIndex = far;
    for (const s of stages) {
      const d = depth.has(s.index) ? depth.get(s.index) : far;
      if (d < bestDepth || (d === bestDepth && s.index < bestIndex)) {
        bestDepth = d;
        bestIndex = s.index;
      }
    }
    return {
      name,
      stages,
      from: stages[0].index,
      to: stages[stages.length - 1].index,
      anchorDepth: bestDepth,
      anchorIndex: bestIndex,
    };
  });

  rows.sort((a, b) => a.anchorDepth - b.anchorDepth || a.anchorIndex - b.anchorIndex);
  return rows;
});

const stateOf = (s) => (doneSet.value.has(s.index) ? 'done' : 'todo');
</script>

<template>
  <aside class="stages">
    <div class="side-head">
      <span class="t">关卡进度</span>
      <span class="spacer"></span>
    </div>

    <div v-if="!stages || !stages.ok" class="sec">
      <p style="color:var(--ink-faint); font-size:12px; margin:0">该模组无法读取关卡进度。</p>
    </div>

    <template v-else>
      <div class="scroll">
        <div class="sec">
          <div class="bar-wrap">
            <div class="bar" :style="{ width: (progress * 100).toFixed(1) + '%' }"></div>
          </div>
          <div class="bar-cap">
            <span>已通关 <b>{{ clearedCount }}</b> / {{ total }}</span>
            <span v-if="plan.length" class="pending">待解锁 {{ plan.length }}</span>
          </div>
        </div>

        <div v-if="hasMap" class="mapbox">
          <button class="map-open" @click="zoomed = true">查看地图</button>
        </div>

        <div class="mode-row">
          <button class="mode" :class="{ on: mode === 'need' }" @click="setMode('need')">按需解锁</button>
          <button class="mode" :class="{ on: mode === 'all' }" @click="setMode('all')">解锁至目标</button>
          <button class="mode" :class="{ on: mode === 'book' }" @click="setMode('book')">全部关卡</button>
        </div>

        <!-- Stage list in map-walk order: this is a route, not an index dump. -->
        <div class="maplist">
          <div v-for="(c, i) in chapters" :key="i" class="chapter">
            <button class="cname" @click="pick(c.to)">{{ c.name }}</button>
            <span class="pips">
              <button
                v-for="s in c.stages" :key="s.index"
                class="pip" :class="[stateOf(s), { picked: plan.includes(s.index) }]"
                :title="s.name + (s.level ? ' · 怪 Lv' + s.level : '')"
                @click="pick(s.index)"
                @mouseenter="hover = s.index"
                @mouseleave="hover = null"
              ></button>
            </span>
          </div>
        </div>
      </div>

      <div class="commit-dock">
        <div class="reach-text">
          <span v-if="mode === 'book'">{{ plan.length ? '含支线，待通关 ' + plan.length + ' 关' : '已全部通关' }}</span>
          <template v-else-if="target != null">
            <b>{{ list[target].name }}</b>
            <span class="dim"> · {{ planText }}</span>
          </template>
          <span v-else class="dim">点选关卡</span>
        </div>
        <button class="btn primary" :disabled="!plan.length" @click="commit">确认</button>
        <div v-if="message" class="msg" :class="message.kind">
          <div v-for="(l, i) in message.lines" :key="i">{{ l }}</div>
        </div>
      </div>
    </template>

    <Teleport to="body">
      <div v-if="zoomed" class="zoom-backdrop" @click.self="zoomed = false">
        <div class="zoom-panel">
          <div class="zoom-head">
            <span class="zoom-title">关卡地图</span>
            <span class="zoom-badge" v-if="hover != null">{{ list[hover].name }}</span>
            <span class="zoom-badge dim" v-else>拖拽移动 · 滚轮缩放</span>
            <button class="zoom-close" title="关闭" @click="zoomed = false">✕</button>
          </div>
          <StageMap
            :stages="list" :edges="edges" :viewBox="viewBox" :dotR="dotR"
            :doneSet="doneSet" :plan="plan" :hover="hover"
            @pick="pick" @hover="hover = $event"
            zoomable
          />
        </div>
      </div>
    </Teleport>
  </aside>
</template>

<style scoped>
.stages { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
.scroll { flex: 1; min-height: 0; overflow-y: auto; }

.bar-wrap { height: 10px; background: #e3d3b0; border: 1px solid var(--line); overflow: hidden; }
.bar { height: 100%; background: var(--red-2); transition: width .2s; }
.bar-cap {
  display: flex; justify-content: space-between; margin-top: 5px;
  font-size: 10.5px; color: var(--ink-faint); font-family: Consolas, monospace;
}
.bar-cap b { color: var(--red-2); }
.pending { color: var(--warn); }

.mapbox { padding: 2px 10px 6px; }
.map-open {
  width: 100%; padding: 5px 0;
  font: inherit; font-size: 11.5px; font-weight: bold;
  color: var(--red-2); background: #f8e6bd;
  border: 1px solid var(--line); border-radius: 0; cursor: pointer;
}
.map-open:hover { background: var(--red-2); color: #fff; border-color: var(--red-2); }

/* Unlock mode: shortest path vs everything before. */
.mode-row { display: flex; gap: 4px; padding: 0 10px 6px; }
.mode {
  flex: 1; padding: 3px 0;
  font: inherit; font-size: 11px; font-weight: bold;
  color: var(--red-2); background: #f8e6bd;
  border: 1px solid var(--line); border-radius: 0; cursor: pointer;
}
.mode:hover { background: #fbeacb; }
.mode.on { background: var(--red-2); color: #fff; border-color: var(--red-2); }

/* ---- chapter list ---- */
.maplist { padding: 2px 10px 8px; }
.chapter { display: flex; align-items: center; gap: 8px; height: 24px; }
.cname {
  flex: none; width: 104px; padding: 0;
  font: inherit; font-size: 11px; font-weight: bold; color: var(--ink-dim);
  background: none; border: 0; cursor: pointer;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left;
}
.cname:hover { color: var(--red-2); text-decoration: underline; }
.pips { display: flex; gap: 2px; flex: none; }
.pip {
  width: 11px; height: 16px; padding: 0;
  background: #e0d2b4; border: 1px solid var(--line-soft); border-radius: 0; cursor: pointer;
}
.pip:hover { background: #f8d05c; border-color: var(--red-2); }
.pip.done { background: var(--red-2); border-color: var(--red-2); cursor: default; }
.pip.picked { background: #c48a2c; border-color: #8a5c1c; }
.pip.done.picked { background: var(--red-2); }

/* ---- commit bar ---- */
.commit-dock {
  flex: none;
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  padding: 8px 10px;
  background: #f3e3c0; border-top: 1px solid var(--red-2);
}
.reach-text { flex: 1; min-width: 0; font-size: 11.5px; color: var(--ink-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reach-text b { color: var(--red-2); }
.reach-text .dim { color: var(--ink-faint); }
.commit-dock .btn { flex: none; padding: 4px 14px; }
.commit-dock .msg { flex: 1 0 100%; margin-top: 4px; }

/* ---- full-size viewer ---- */
.zoom-backdrop {
  position: fixed; inset: 0;
  background: rgba(42, 18, 5, .58);
  display: flex; align-items: center; justify-content: center;
  padding: 20px; z-index: 1000;
}
.zoom-panel {
  display: flex; flex-direction: column;
  width: min(1280px, 100%); height: min(860px, 100%);
  background: #f3e3c0; border: 2px solid var(--red-2);
}
.zoom-head {
  flex: none; display: flex; align-items: center; gap: 10px;
  padding: 6px 10px;
  background: var(--yellow); border-bottom: 1px solid var(--red-2);
}
.zoom-title { flex: none; font-size: 12.5px; font-weight: bold; color: var(--red-2); letter-spacing: .5px; }
/* The hovered stage name, made loud: it is the thing the eye is tracking. */
.zoom-badge {
  flex: 1; min-width: 0;
  padding: 2px 9px;
  font-size: 12.5px; font-weight: bold; color: #fff;
  background: var(--red-2);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.zoom-badge.dim { font-weight: normal; color: var(--ink-faint); background: transparent; }
.zoom-close {
  flex: none; width: 24px; height: 22px; padding: 0;
  font: inherit; font-size: 12px; line-height: 1;
  color: var(--red-2); background: #fdf2dd;
  border: 1px solid var(--red-2); border-radius: 0; cursor: pointer;
}
.zoom-close:hover { background: var(--red-2); color: #fff; }
.zoom-panel :deep(.stage-svg) { flex: 1; min-height: 0; border-top: 1px solid var(--line); }
</style>
