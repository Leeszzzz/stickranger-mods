<script setup>
/**
 * Stage progress.
 *
 * The game is a linear run: stage N+1 only opens once N is beaten, and the
 * level cap is derived from the furthest cleared stage. So the panel presents
 * it as one line, not as independent switches -- "advance to here" is the only
 * operation, and it unlocks *and* clears everything up to that point, exactly
 * as beating the stages in order would.
 *
 * Layout is a chaptered map, because that is how the game presents itself
 * (Town → Grassland 1-7 → Castle Gate → ...). Each chapter row shows its stage
 * buttons inline, so any single stage is reachable without a second picker;
 * a short hover reveals a stage's name.
 */
import { ref, computed, watch } from 'vue';

const props = defineProps({
  stages: { type: Object, default: null },   // {ok, total, stages, chapters}
});
const emit = defineEmits(['unlock']);

// Furthest stage reached; advancing moves this marker. 0 = nothing done.
const reach = ref(0);
const message = ref(null);
// Hovering a specific stage shows its name; click commits.
const hover = ref(null);

const list = computed(() => (props.stages && props.stages.ok ? props.stages.stages : []));
const chapters = computed(() => (props.stages && props.stages.ok ? props.stages.chapters : []));
const total = computed(() => list.value.length);

const clearedCount = computed(() => list.value.filter((s) => s.cleared).length);
const frontier = computed(() => {
  let last = -1;
  for (const s of list.value) if (s.cleared) last = s.index;
  return last;
});

const touched = ref(false);
watch(frontier, (f) => { if (!touched.value) reach.value = Math.max(0, f + 1); }, { immediate: true });

const progress = computed(() => (total.value ? clearedCount.value / total.value : 0));

const chaptersView = computed(() =>
  chapters.value.map((c) => {
    const doneTo = Math.min(reach.value - 1, c.to);
    const done = doneTo >= c.from ? doneTo - c.from + 1 : 0;
    return {
      ...c,
      doneCount: done,
      size: c.to - c.from + 1,
      state: done >= c.to - c.from + 1 ? 'done' : done > 0 ? 'current' : 'todo',
    };
  })
);

const changedCount = computed(() =>
  list.value.filter((s) => s.index < reach.value && !s.cleared).length
);

/** Clicking a stage sets the marker to just past it. */
function pick(index) {
  touched.value = true;
  reach.value = Math.max(1, Math.min(total.value, index + 1));
}

/** Clicking the chapter name jumps to the end of that chapter. */
function pickChapter(ci) {
  const c = chapters.value[ci];
  if (c) pick(c.to);
}

function commit() {
  if (reach.value <= 0) return;
  const res = emit('unlock', { from: 0, to: reach.value - 1, cleared: true, total: total.value });
  if (!res) return;
  touched.value = false;
  const lines = [];
  if (res.changed != null) lines.push(`已推进到第 ${reach.value} 关`);
  if (res.warnings && res.warnings.length) lines.push(...res.warnings);
  message.value = { kind: res.ok ? 'ok' : 'bad', lines };
}

function stageState(s) {
  if (s.index < reach.value) return 'done';
  if (s.index === reach.value) return 'next';
  return 'todo';
}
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
            <span v-if="changedCount" class="pending">待推进 {{ changedCount }}</span>
          </div>
        </div>

        <!-- the map: a spine with one row per chapter; each row lists its own
             stage buttons so any single stage is a click away. -->
        <div class="map">
          <div class="map-line"></div>
          <div v-for="(c, i) in chaptersView" :key="i" class="chapter" :class="c.state">
            <span class="node"></span>
            <button class="cname" :class="c.state" @click="pickChapter(i)">
              {{ c.name }}
            </button>
            <span class="pips">
              <button
                v-for="s in list.slice(c.from, c.to + 1)" :key="s.index"
                class="pip" :class="stageState(s)"
                :title="s.name + (s.level ? ' · 怪 Lv' + s.level : '')"
                @click="pick(s.index)"
                @mouseenter="hover = s.index"
                @mouseleave="hover = null"
              ></button>
            </span>
            <span class="hover-name" v-if="hover != null && hover >= c.from && hover <= c.to">
              {{ list[hover].name }}
            </span>
          </div>
        </div>
      </div>

      <!-- Commit bar pinned to the bottom of the panel. -->
      <div class="commit-dock">
        <div class="reach-text">推进到 <b>{{ reach }}</b> / {{ total }}</div>
        <button class="btn primary" :disabled="!changedCount" @click="commit">确认</button>
        <div v-if="message" class="msg" :class="message.kind">
          <div v-for="(l, i) in message.lines" :key="i">{{ l }}</div>
        </div>
      </div>
    </template>
  </aside>
</template>

<style scoped>
.stages { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
.scroll { flex: 1; min-height: 0; overflow-y: auto; }

.bar-wrap {
  height: 10px;
  background: #e3d3b0;
  border: 1px solid var(--line);
  overflow: hidden;
}
.bar { height: 100%; background: var(--red-2); transition: width .2s; }
.bar-cap {
  display: flex; justify-content: space-between;
  margin-top: 5px;
  font-size: 10.5px; color: var(--ink-faint);
  font-family: Consolas, monospace;
}
.bar-cap b { color: var(--red-2); }
.pending { color: var(--warn); }

/* ---- the map ----
   One fixed-width name column, then a fixed-width track for the stage buttons,
   so the pips line up vertically down the whole panel regardless of chapter
   name length. */
.map { position: relative; padding: 4px 10px 10px 24px; }
.map-line {
  position: absolute;
  left: 13px; top: 8px; bottom: 14px;
  width: 2px;
  background: var(--line-soft);
}
.chapter {
  position: relative;
  display: flex; align-items: center; gap: 8px;
  height: 24px;
}
.node {
  position: absolute;
  left: -15px;
  width: 9px; height: 9px;
  background: #d9c9a8;
  border: 1px solid var(--line);
}
.chapter.done .node { background: var(--red-2); border-color: var(--red-2); }
.chapter.current .node { background: #c48a2c; border-color: #8a5c1c; }

/* Chapter name doubles as "jump to end of this chapter". Fixed width keeps
   the stage track in a single column. */
.cname {
  flex: none;
  width: 112px;
  padding: 0; font: inherit; font-size: 11px; font-weight: bold;
  color: var(--ink-dim); background: none; border: 0; cursor: pointer;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left;
}
.cname:hover { text-decoration: underline; }
.cname.done { color: var(--red-2); }
.cname.current { color: var(--ink); }

/* Stage buttons: comfortably clickable, one per stage in this chapter. */
.pips { display: flex; gap: 2px; flex: none; }
.pip {
  width: 11px; height: 16px;
  padding: 0; background: #e0d2b4;
  border: 1px solid var(--line-soft); border-radius: 0; cursor: pointer;
}
.pip:hover { background: #f8d05c; border-color: var(--red-2); }
.pip.done { background: var(--red-2); border-color: var(--red-2); }
.pip.next { background: #c48a2c; border-color: #8a5c1c; }

/* Name of the stage under the pointer. Reserve the column always, so the next
   row's buttons do not shift when a label appears. */
.hover-name {
  flex: 1; min-width: 0;
  margin-left: 2px;
  font-size: 10px; color: var(--ink-dim);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  min-height: 1em;
}

/* ---- commit bar, pinned to the panel's bottom edge ---- */
.commit-dock {
  flex: none;
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  padding: 8px 10px;
  background: #f3e3c0;
  border-top: 1px solid var(--red-2);
}
.reach-text { flex: none; font-size: 11.5px; color: var(--ink-faint); font-family: Consolas, monospace; }
.reach-text b { color: var(--red-2); font-size: 13px; }
.commit-dock .btn { flex: 1; }
.commit-dock .msg { flex: 1 0 100%; margin-top: 4px; }
</style>
