<script setup>
/**
 * Item browser.
 *
 * Two-level navigation, because a flat list of 1700 items is unusable:
 *   1. 大类别 (category) — weapons, stones, jewels, cards...
 *   2. 子分类 (subcategory) — depends on the category:
 *       武器   → weapon form (拳套/剑/弓/…)
 *       其他   → the accessory family (each kind is one family)
 *       其余   → item level (Lv1..Lv8)
 * Both levels are generated from the live item table, so they match whatever
 * the current mod actually defines rather than a baked-in table.
 *
 * Selection writes through to the game via the `pick` event; the parent decides
 * whether that means "put in this slot" or "add to the batch".
 */
import { ref, computed, watch } from 'vue';
import ItemIcon from './ItemIcon.vue';

const props = defineProps({
  catalog: { type: Object, default: null },
  bag: { type: Object, default: () => ({ total: 0, used: 0 }) },
});
const emit = defineEmits(['pick', 'clear-bag']);

const PAGE = 60;

const q = ref('');
const category = ref('武器');
const subKey = ref('');
const page = ref(0);

const items = computed(() => (props.catalog ? props.catalog.items : []));

const subs = computed(() => {
  if (!props.catalog || !props.catalog.subcategories) return [];
  return props.catalog.subcategories[category.value] || [];
});

// Picking a category resets the sub-selection to "all of it".
watch(category, () => { subKey.value = ''; page.value = 0; });
watch([subKey, q], () => { page.value = 0; });

const filtered = computed(() => {
  const needle = q.value.trim().toLowerCase();
  return items.value.filter((it) => {
    if (it.category !== category.value) return false;

    if (subKey.value) {
      const [type, val] = subKey.value.split(':');
      if (type === 'job' && it.job !== Number(val)) return false;
      if (type === 'kind' && it.kind !== Number(val)) return false;
      if (type === 'grade' && it.grade !== Number(val)) return false;
    }
    if (needle && !(it.name.toLowerCase().includes(needle) || String(it.id) === needle)) return false;
    return true;
  });
});

const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE)));
const shown = computed(() => filtered.value.slice(page.value * PAGE, page.value * PAGE + PAGE));

const catCounts = computed(() => {
  const m = {};
  for (const it of items.value) m[it.category] = (m[it.category] || 0) + 1;
  return m;
});

// Selected items, keyed by id, so the same item is not queued twice.
const selected = ref(new Set());
const batchMode = ref(false);

function toggleSelect(it) {
  const s = new Set(selected.value);
  if (s.has(it.id)) s.delete(it.id);
  else s.add(it.id);
  selected.value = s;
}

function onCellClick(it) {
  if (batchMode.value) toggleSelect(it);
  else emit('pick', it);
}

function addAllVisible() {
  const s = new Set(selected.value);
  for (const it of shown.value) s.add(it.id);
  selected.value = s;
}

function clearSelection() {
  selected.value = new Set();
}

const selectedItems = computed(() => items.value.filter((it) => selected.value.has(it.id)));

function commitBatch() {
  if (!selectedItems.value.length) return;
  emit('pick', selectedItems.value.slice());
  clearSelection();
}

function subLabel(key) {
  const s = subs.value.find((x) => x.key === key);
  return s ? s.label : '';
}
</script>

<template>
  <div class="browser">
    <div v-if="!catalog" class="browser-empty">该模组的物品表无法识别</div>

    <template v-else>
      <!-- level 1: categories -->
      <nav class="cats">
        <button
          v-for="c in catalog.categories" :key="c"
          class="cat" :class="{ on: category === c }"
          @click="category = c"
        >
          {{ c }}
          <span class="cat-n">{{ catCounts[c] || 0 }}</span>
        </button>
      </nav>

      <!-- level 2: sub-categories -->
      <div v-if="subs.length > 1" class="subs">
        <button
          class="sub" :class="{ on: subKey === '' }"
          @click="subKey = ''"
        >全部</button>
        <!-- Few subs (levels, weapon forms): show them all. Many (accessory
             families can hit 40+): collapse into a select so the panel stays
             scannable. -->
        <template v-if="subs.length <= 12">
          <button
            v-for="s in subs" :key="s.key"
            class="sub" :class="{ on: subKey === s.key }"
            @click="subKey = subKey === s.key ? '' : s.key"
          >{{ s.label }}<span class="sub-n">{{ s.count }}</span></button>
        </template>
        <select v-else v-model="subKey" class="sub-select">
          <option value="">全部 {{ subs.reduce((a, s) => a + s.count, 0) }} 件</option>
          <option v-for="s in subs" :key="s.key" :value="s.key">{{ s.label }} ({{ s.count }})</option>
        </select>
      </div>

      <!-- search + actions -->
      <div class="tools">
        <input v-model="q" class="search" type="search" :placeholder="`在「${category}」中搜索…`" />
        <span class="total">{{ filtered.length }}</span>
      </div>

      <div class="mode-row">
        <label class="mode">
          <input v-model="batchMode" type="checkbox" />
          批量
        </label>
        <template v-if="batchMode">
          <button class="mini" @click="addAllVisible">全选本页</button>
          <button class="mini" :disabled="!selected.size" @click="clearSelection">取消</button>
          <button class="mini primary" :disabled="!selected.size" @click="commitBatch">
            导入 {{ selected.size || '' }}
          </button>
        </template>
        <span class="spacer"></span>
        <span class="bag-meter" :title="'背包容量'">{{ props.bag.used }}/{{ props.bag.total }}</span>
        <button class="mini danger" v-if="props.bag.used" @click="$emit('clear-bag')">清空</button>
      </div>

      <!-- grid -->
      <div class="grid">
        <button
          v-for="it in shown" :key="it.id"
          class="cell" :class="{ picked: selected.has(it.id) }"
          @click="onCellClick(it)"
          :title="`${it.name} · Lv${it.grade} · id ${it.id}`"
        >
          <span v-if="selected.has(it.id)" class="tick">✓</span>
          <ItemIcon :sheet="catalog.sheet" :index="it.kind" :color="it.color" :size="34" />
          <span class="nm">{{ it.name }}</span>
          <span class="lv">Lv{{ it.grade }}</span>
        </button>
      </div>

      <div v-if="!filtered.length" class="browser-empty">没有匹配的物品</div>

      <div v-if="pageCount > 1" class="pager">
        <button class="mini" :disabled="page === 0" @click="page--">上一页</button>
        <span class="pinfo">{{ page + 1 }} / {{ pageCount }}</span>
        <button class="mini" :disabled="page >= pageCount - 1" @click="page++">下一页</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.browser { display: flex; flex-direction: column; min-height: 0; height: 100%; }
.browser-empty { padding: 24px 14px; text-align: center; color: var(--ink-faint); font-size: 12.5px; }

/* ---- category rail: a tidy 2-row grid, not a pile of wrapped chips ---- */
.cats {
  flex: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
  gap: 2px;
  padding: 7px 9px;
  background: #16191e;
  border-bottom: 1px solid var(--line);
}
.cat {
  display: flex; align-items: center; justify-content: center; gap: 3px;
  padding: 5px 2px; font: inherit; font-size: 11px; white-space: nowrap;
  color: var(--ink-dim); background: transparent;
  border: 0; border-radius: 4px; cursor: pointer;
}
.cat:hover { color: var(--ink); background: #1e232a; }
.cat.on { color: #fff; background: var(--accent-dim); }
.cat-n { font-size: 9.5px; opacity: .6; }

/* ---- sub-category strip ---- */
.subs {
  flex: none;
  display: flex; flex-wrap: wrap; gap: 3px;
  padding: 7px 10px;
  border-bottom: 1px solid var(--line-soft);
}
.sub {
  padding: 2px 7px; font: inherit; font-size: 11px;
  color: var(--ink-faint); background: transparent;
  border: 1px solid transparent; border-radius: 3px; cursor: pointer;
}
.sub:hover { color: var(--ink-dim); background: #1e232a; }
.sub.on { color: var(--ink); background: #262c35; border-color: var(--line); }
.sub-n { margin-left: 3px; font-size: 9px; opacity: .5; }

/* Accessory families can number 40+, so they collapse into a select. */
.sub-select {
  flex: 1; min-width: 0;
  padding: 3px 6px; font: inherit; font-size: 11px;
  color: var(--ink); color-scheme: dark;
  background: #14171b;
  border: 1px solid var(--line); border-radius: 4px; outline: none;
}
.sub-select:focus { border-color: var(--accent-dim); }

/* ---- search + batch ---- */
.tools { flex: none; display: flex; gap: 6px; align-items: center; padding: 8px 10px 0; }
.search {
  flex: 1; min-width: 0; padding: 5px 8px; font: inherit; font-size: 12px;
  color: var(--ink); background: #14171b;
  border: 1px solid var(--line); border-radius: 4px; outline: none;
}
.search:focus { border-color: var(--accent-dim); }
.total { flex: none; font-size: 11px; color: var(--ink-faint); font-family: Consolas, monospace; }

.mode-row {
  flex: none; display: flex; gap: 5px; align-items: center;
  padding: 6px 10px; flex-wrap: nowrap; overflow: hidden;
}
.mode { display: flex; align-items: center; gap: 4px; flex: none; font-size: 11px; color: var(--ink-faint); cursor: pointer; white-space: nowrap; }
.mode input { margin: 0; }
.mini {
  padding: 3px 8px; font: inherit; font-size: 11px; white-space: nowrap;
  color: var(--ink-dim); background: #262c35;
  border: 1px solid var(--line); border-radius: 4px; cursor: pointer;
}
.mini:hover:not(:disabled) { background: #2e353f; color: var(--ink); }
.mini:disabled { opacity: .4; cursor: not-allowed; }
.mini.primary { color: #fff; background: var(--accent-dim); border-color: var(--accent-dim); }
.mini.danger { color: #e8a0a0; border-color: #4a2e2e; }
.mini.danger:hover:not(:disabled) { background: #3a2222; color: #fbb; }
.spacer { flex: 1; }
.bag-meter { font-size: 10.5px; color: var(--ink-faint); font-family: Consolas, monospace; }

/* ---- grid ---- */
.grid {
  flex: 1; min-height: 0; overflow-y: auto;
  display: grid; grid-template-columns: 1fr 1fr;
  gap: 4px; padding: 4px 10px 10px;
  align-content: start; grid-auto-rows: min-content;
}
.cell {
  position: relative;
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  padding: 5px 4px; font: inherit; min-width: 0;
  background: #16191e; border: 1px solid transparent; border-radius: 4px;
  cursor: pointer;
}
.cell:hover { background: #1e232a; border-color: var(--line); }
.cell.picked { border-color: var(--accent); background: #1b2432; }
.tick {
  position: absolute; top: 3px; right: 4px;
  font-size: 10px; color: var(--accent); font-weight: 700;
}
.nm {
  font-size: 10px; color: var(--ink-dim); text-align: center; line-height: 1.2;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.lv { font-size: 9px; color: var(--ink-faint); font-family: Consolas, monospace; }

.pager {
  display: flex; align-items: center; justify-content: center; gap: 10px;
  padding: 8px; border-top: 1px solid var(--line-soft); flex: none;
}
.pinfo { font-size: 11px; color: var(--ink-faint); font-family: Consolas, monospace; }
</style>
