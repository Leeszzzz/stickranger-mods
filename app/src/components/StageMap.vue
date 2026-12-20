<script setup>
/**
 * The stage map: the game's own topology, drawn from its coordinates.
 *
 * Each stage is a square node at its 8px map position; each line is a stage
 * pointing at a stage it opens.
 *
 * Panning and zooming are implemented by rewriting the SVG viewBox rather than
 * applying a CSS transform, so hit areas stay exact and stroke weights can be
 * kept constant with `vector-effect`.
 */
import { ref, computed, onBeforeUnmount } from 'vue';

const props = defineProps({
  stages: { type: Array, required: true },
  edges: { type: Array, required: true },
  // The map's natural bounds, as a viewBox string.
  viewBox: { type: String, required: true },
  dotR: { type: Number, required: true },
  doneSet: { type: Set, default: () => new Set() },
  plan: { type: Array, default: () => [] },
  hover: { type: Number, default: null },
  zoomable: { type: Boolean, default: false },
});
const emit = defineEmits(['pick', 'hover']);

let drag = null;          // { sx, sy, cx, cy, moved }
let suppressClick = false; // set when the last press turned into a pan

const stateOf = (s) => (props.doneSet.has(s.index) ? 'done' : 'todo');
const inPlan = (s) => props.plan.includes(s.index);

function onNodeClick(index) {
  // A pan ends with a click event too; that one must not pick a stage.
  if (suppressClick) return;
  emit('pick', index);
}

/* ------------------------------------------------------------- pan / zoom */

// Camera: [x, y, w, h] in user units. Starts from the viewBox, zoomed in a bit
// and anchored on the left edge so the run's beginning is the first thing seen.
const base = computed(() => {
  const [x, y, w, h] = props.viewBox.split(/\s+/).map(Number);
  return { x, y, w, h };
});

const DEFAULT_ZOOM = computed(() => props.stages.length <= 12 ? 1 : 2.2);

const cam = ref(null);

function initCam() {
  const b = base.value;
  // Zoom in on width, anchored at the left edge and vertically centred. The
  // height comes from the same scale so the map is not distorted.
  const w = b.w / DEFAULT_ZOOM.value;
  const h = b.h / DEFAULT_ZOOM.value;
  cam.value = { x: b.x, y: b.y + (b.h - h) / 2, w, h };
}

const view = computed(() => {
  if (!props.zoomable) return props.viewBox;
  const c = cam.value || (initCam(), cam.value);
  return `${c.x} ${c.y} ${c.w} ${c.h}`;
});

const svgEl = ref(null);

// A press becomes a drag only after the pointer moves past this many screen
// pixels. Below the threshold it stays a click, so tapping a node works even
// though the whole surface also handles panning.
const DRAG_THRESHOLD = 4;

function onDown(e) {
  if (!props.zoomable || e.button !== 0) return;
  const c = cam.value || (initCam(), cam.value);
  drag = { sx: e.clientX, sy: e.clientY, cx: c.x, cy: c.y, moved: false };
  // No preventDefault and no pointer-capture here: both would swallow the
  // click that should reach the node under the pointer. Panning starts only
  // once the pointer actually moves (see onMove).
}

function onMove(e) {
  if (!drag) return;
  if (!drag.moved) {
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
    drag.moved = true;
  }
  const el = svgEl.value;
  const r = el.getBoundingClientRect();
  const c = cam.value;
  const ux = ((e.clientX - drag.sx) / r.width) * c.w;
  const uy = ((e.clientY - drag.sy) / r.height) * c.h;
  cam.value = { ...c, x: drag.cx - ux, y: drag.cy - uy };
}

function onUp() {
  suppressClick = !!(drag && drag.moved);
  drag = null;
  // The click (if any) fires synchronously right after pointerup. A short delay
  // is enough to outlive it without risking a stale flag on the next real click.
  if (suppressClick) setTimeout(() => { suppressClick = false; }, 50);
}

function onWheel(e) {
  if (!props.zoomable) return;
  e.preventDefault();
  const c = cam.value || (initCam(), cam.value);
  const el = svgEl.value;
  const r = el.getBoundingClientRect();
  // Zoom around the pointer: keep the point under the cursor fixed.
  const px = (e.clientX - r.left) / r.width;
  const py = (e.clientY - r.top) / r.height;
  const factor = e.deltaY < 0 ? 0.88 : 1 / 0.88;
  const b = base.value;
  // Never zoom out past the natural bounds, never in past 12x.
  const minW = b.w / 12;
  const maxW = b.w;
  let nw = Math.max(minW, Math.min(maxW, c.w * factor));
  const nh = (nw / c.w) * c.h;
  cam.value = {
    x: c.x + (c.w - nw) * px,
    y: c.y + (c.h - nh) * py,
    w: nw, h: nh,
  };
}

onBeforeUnmount(() => { drag = null; });
</script>

<template>
  <svg
    ref="svgEl"
    :viewBox="view"
    preserveAspectRatio="xMidYMid meet"
    class="stage-svg"
    :class="{ grab: zoomable }"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
    @wheel="onWheel"
  >
    <line
      v-for="(e, i) in edges" :key="'e' + i"
      :x1="e.from.x" :y1="e.from.y" :x2="e.to.x" :y2="e.to.y"
      class="edge"
      :class="{ lit: doneSet.has(e.from.index) && doneSet.has(e.to.index) }"
    />
    <g
      v-for="s in stages" :key="s.index"
      class="node"
      :class="[stateOf(s), { hot: s.index === hover, planned: inPlan(s) }]"
      @click="onNodeClick(s.index)"
      @mouseenter="emit('hover', s.index)"
      @mouseleave="emit('hover', null)"
    >
      <!-- Invisible hit area, ~2.4x the visible square, so a node is easy to
           hit at any zoom without making the map look crowded. -->
      <rect
        class="hit"
        :x="s.x - dotR * 2.4" :y="s.y - dotR * 2.4"
        :width="dotR * 4.8" :height="dotR * 4.8"
      />
      <rect class="mark" :x="s.x - dotR" :y="s.y - dotR" :width="dotR * 2" :height="dotR * 2" />
    </g>
  </svg>
</template>

<style scoped>
.stage-svg {
  display: block;
  width: 100%;
  height: 100%;
  background: #f8e6bd;
  touch-action: none;
}
.stage-svg.grab { cursor: grab; }
.stage-svg.grab:active { cursor: grabbing; }

.edge {
  stroke: #c9b48c;
  stroke-width: .5;
  vector-effect: non-scaling-stroke;
}
.edge.lit { stroke: var(--red-2); stroke-width: .8; }

/* Square nodes, all exactly the same size. A branch point is already visible
   from its two outgoing lines, so it needs no bigger marker -- a bigger one
   made the map look uneven. */
.node { cursor: pointer; }
.node .hit { fill: transparent; pointer-events: all; }
.node .mark { fill: #e0d2b4; stroke: var(--line); stroke-width: .35; vector-effect: non-scaling-stroke; }
.node:hover .mark { fill: #f8d05c; stroke: var(--red-2); }
.node.done .mark { fill: var(--red-2); stroke: var(--red-2); }
.node.planned .mark { fill: #c48a2c; stroke: #8a5c1c; }
.node.hot .mark { stroke: #2a1205; stroke-width: 1.2; }
</style>
