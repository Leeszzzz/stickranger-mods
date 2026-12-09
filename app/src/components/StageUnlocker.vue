<script setup>
/**
 * Stage progress.
 *
 * The game is a linear run: stage N+1 only opens once N is beaten, and the
 * level cap is derived from the furthest cleared stage. So the panel models it
 * as one line, not as independent switches -- "advance to here" is the only
 * operation, and it unlocks *and* clears everything up to that point, exactly
 * as beating the stages in order would.
 *
 * Layout is a chaptered map top-to-bottom, because that is how the game
 * presents itself (Town → Grassland 1-7 → Castle Gate → ...). Whole chapters
 * can be advanced to in one click; individual stages can be nudged within a
 * chapter.
 */
import { ref, computed, watch } from 'vue';

const props = defineProps({
  stages: { type: Object, default: null },   // {ok, total, stages, chapters}
});
const emit = defineEmits(['unlock']);

// Furthest stage reached; advancing moves this marker.
const reach = ref(0);
const message = ref(null);

const list = computed(() => (props.stages && props.stages.ok ? props.stages.stages : []));
const chapters = computed(() => (props.stages && props.stages.ok ? props.stages.chapters : []));
const total = computed(() => list.value.length);

// What the save says the player has actually done.
const clearedCount = computed(() => list.value.filter((s) => s.cleared).length);
const frontier = computed(() => {
  // Index of the last cleared stage; everything before it is beaten too.
  let last = -1;
  for (const s of list.value) if (s.cleared) last = s.index;
  return last;
});

// Keep the marker on the real frontier until the user moves it.
const touched = ref(false);
watch(frontier, (f) => { if (!touched.value) reach.value = Math.max(0, f + 1); }, { immediate: true });

const progress = computed(() => (total.value ? clearedCount.value / total.value : 0));

/**
 * Chapters as they will look after advancing to `reach`: each one is done,
 * current (partially), or untouched. That is what the map colours.
 */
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

const currentChapter = computed(() => {
  for (let i = 0; i < chaptersView.value.length; i++) {
    if (chaptersView.value[i].state !== 'done') return i;
  }
  return Math.max(0, chaptersView.value.length - 1);
});

const changedCount = computed(() => {
  // Stages that advancing to `reach` would newly clear.
  return list.value.filter((s) => s.index < reach.value && !s.cleared).length;
});

function advanceTo(index) {
  touched.value = true;
  // 1-based: "reach" is how many stages are done.
  reach.value = Math.max(1, Math.min(total.value, index + 1));
}

function advanceChapter(ci) {
  const c = chapters.value[ci];
  if (!c) return;
  advanceTo(c.to);
}

function commit() {
  if (reach.value <= 0) return;
  const res = emit('unlock', { from: 0, to: reach.value - 1, cleared: true, total: total.value });
  if (!res) return;
  // Re-align the marker with what the save now says; the parent refreshes the
  // stage book, and `touched = false` lets the frontier watcher take over.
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
      <div class="sec">
        <div class="bar-wrap">
          <div class="bar" :style="{ width: (progress * 100).toFixed(1) + '%' }"></div>
        </div>
        <div class="bar-cap">
          <span>已通关 <b>{{ clearedCount }}</b> / {{ total }}</span>
          <span v-if="changedCount" class="pending">待推进 {{ changedCount }}</span>
        </div>
      </div>

      <!-- the linear map: one row per chapter, stages as pips -->
      <div class="sec map">
        <div class="map-line"></div>
        <div
          v-for="(c, i) in chaptersView" :key="i"
          class="chapter"
          :class="c.state"
          @mouseenter="advanceTo(c.to)"
          @click="advanceChapter(i)"
        >
          <span class="node"></span>
          <span class="cname">{{ c.name }}</span>
          <span class="pips">
            <i
              v-for="s in c.size" :key="s"
              class="pip"
              :class="stageState(list[c.from + s - 1])"
            ></i>
          </span>
        </div>
      </div>

      <div class="sec">
        <div class="commit-row">
          <div class="reach-text">
            推进到 <b>{{ reach }}</b> / {{ total }}
          </div>
          <button class="btn primary wide" :disabled="!changedCount" @click="commit">
            确认
          </button>
        </div>
        <div v-if="message" class="msg" :class="message.kind">
          <div v-for="(l, i) in message.lines" :key="i">{{ l }}</div>
        </div>
      </div>
    </template>
  </aside>
</template>

<style scoped>
.stages { overflow-y: auto; }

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
   A vertical spine with a node per chapter; the spine is one absolutely
   positioned rule so chapter rows stay a simple list. */
.map { position: relative; padding-left: 20px; }
.map-line {
  position: absolute;
  left: 9px; top: 4px; bottom: 4px;
  width: 2px;
  background: var(--line-soft);
}
.chapter {
  position: relative;
  display: flex; align-items: center; gap: 6px;
  padding: 3px 4px 3px 0;
  cursor: pointer;
  border: 1px solid transparent;
}
.chapter:hover { background: #fbeacb; border-color: var(--line-soft); }

.node {
  position: absolute;
  left: -15px;
  width: 9px; height: 9px;
  background: #d9c9a8;
  border: 1px solid var(--line);
}
.chapter.done .node { background: var(--red-2); border-color: var(--red-2); }
.chapter.current .node { background: #c48a2c; border-color: #8a5c1c; }

.cname {
  flex: none;
  font-size: 11px; font-weight: bold; color: var(--ink-dim);
  white-space: nowrap;
}
.chapter.done .cname { color: var(--red-2); }
.chapter.current .cname { color: var(--ink); }

/* Pips follow the name, with the remainder of the row as dead space so the
   eye tracks the name column, not the bar edge. */
.pips { display: flex; gap: 1px; flex: none; margin-left: 2px; }
.pip { width: 5px; height: 10px; background: #e0d2b4; }
.pip.done { background: var(--red-2); }
.pip.next { background: #c48a2c; }

/* ---- commit ---- */
.commit-row { display: flex; align-items: center; gap: 8px; }
.reach-text { flex: none; font-size: 11.5px; color: var(--ink-faint); font-family: Consolas, monospace; }
.reach-text b { color: var(--red-2); font-size: 13px; }
.commit-row .wide { flex: 1; }
</style>
