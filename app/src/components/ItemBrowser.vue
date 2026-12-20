<script setup>
/**
 * Item browser.
 *
 * Two-level navigation, because a flat list of 1700 items is unusable:
 *   1. 大类别 (category) — weapons, stones, jewels, cards...
 *   2. 子分类 (subcategory) — depends on the category:
 *       武器     → weapon form (拳套/剑/弓/…)
 *       模组物品 → the accessory family (each kind is one family)
 *       其余     → item level (Lv1..Lv8)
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

// Small catalogs fit in one scrollable list, including Moon and Topaz.
const PAGE = 120;

const q = ref('');
const category = ref('全部');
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
    if (category.value !== '全部' && it.category !== category.value) return false;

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
  const m = { 全部: items.value.length };
  for (const it of items.value) m[it.category] = (m[it.category] || 0) + 1;
  return m;
});

// Selected items, keyed by id. In single mode the set holds at most one entry,
// so both modes share one selection model and one confirm action.
const selected = ref(new Set());
const batchMode = ref(false);

const selectedItems = computed(() => items.value.filter((it) => selected.value.has(it.id)));
const singleSel = computed(() => (selectedItems.value.length === 1 ? selectedItems.value[0] : null));

function onCellClick(it) {
  // Clicking never imports. It selects, and the toolbar's 导入 button commits --
  // a stray click in a 1700-item grid should not write to the save file.
  if (batchMode.value) {
    const s = new Set(selected.value);
    if (s.has(it.id)) s.delete(it.id);
    else s.add(it.id);
    selected.value = s;
  } else {
    // Re-clicking the selected item clears it.
    selected.value = selected.value.has(it.id) ? new Set() : new Set([it.id]);
  }
}

function addAllVisible() {
  const s = new Set(selected.value);
  for (const it of shown.value) s.add(it.id);
  selected.value = s;
}

function clearSelection() {
  selected.value = new Set();
}

function commit() {
  if (!selectedItems.value.length) return;
  emit('pick', batchMode.value ? selectedItems.value.slice() : selectedItems.value[0]);
  clearSelection();
}

// Leaving batch mode collapses a multi-selection to just the first item, so the
// single-import bar never claims to import more than one thing.
watch(batchMode, (on) => {
  if (!on && selected.value.size > 1) {
    selected.value = new Set([selected.value.values().next().value]);
  }
});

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
          v-for="c in ['全部', ...catalog.categories]" :key="c"
          class="cat" :class="{ on: category === c }"
          @click="category = c"
        >
          {{ c }}
          <span class="cat-n">{{ catCounts[c] || 0 }}</span>
        </button>
      </nav>

      <!-- level 2: sub-categories -->
      <div v-if="subs.length > 1" class="subs">
        <!-- Few subs (levels, weapon forms): inline chips with a 全部 reset.
             Many (accessory families run to 46): one select, which already has
             its own 全部 entry, so the extra button would just be noise.
             A sub label like "Lv1" sits next to a count, and "Lv1 5" reads as
             "Lv15" at a glance -- so the count is left off the chips entirely. -->
        <template v-if="subs.length <= 12">
          <button class="sub" :class="{ on: subKey === '' }" @click="subKey = ''">全部</button>
          <button
            v-for="s in subs" :key="s.key"
            class="sub" :class="{ on: subKey === s.key }"
            @click="subKey = subKey === s.key ? '' : s.key"
          >{{ s.label }}</button>
        </template>
        <select v-else v-model="subKey" class="sub-select">
          <option value="">全部（{{ subs.reduce((a, s) => a + s.count, 0) }} 件）</option>
          <option v-for="s in subs" :key="s.key" :value="s.key">{{ s.label }}（{{ s.count }}）</option>
        </select>
      </div>

      <!-- search + actions -->
      <div class="tools">
        <input v-model="q" class="search" type="search" :placeholder="`${category} · 名称或 ID`" />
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
        </template>
        <span class="spacer"></span>
        <span class="bag-meter">{{ props.bag.used }}/{{ props.bag.total }}</span>
        <button class="mini danger" v-if="props.bag.used" @click="$emit('clear-bag')">清空</button>
      </div>

      <!-- Confirm bar: nothing is written until this is pressed. Shows exactly
           what will be imported so a stray click is visible before it commits. -->
      <div class="confirm-bar" :class="{ active: selected.size > 0 }">
        <template v-if="batchMode">
          <span class="cf-text">
            <template v-if="selected.size">已选 {{ selected.size }} 件</template>
            <template v-else>点击物品加入选择</template>
          </span>
          <button class="mini primary" :disabled="!selected.size" @click="commit">
            导入 {{ selected.size || '' }} 件
          </button>
        </template>
        <template v-else>
          <ItemIcon
            v-if="singleSel"
            :sheet="catalog.sheet" :index="singleSel.kind" :color="singleSel.color"
            :size="22" :frame="false"
          />
          <span class="cf-text" :title="singleSel ? singleSel.name : ''">
            {{ singleSel ? singleSel.name : '点击物品以选择' }}
            <span v-if="singleSel" class="cf-lv">Lv{{ singleSel.grade }}</span>
          </span>
          <button class="mini primary" :disabled="!singleSel" @click="commit">导入</button>
        </template>
      </div>

      <!-- grid -->
      <div class="ib-grid">
        <button
          v-for="it in shown" :key="it.id"
          class="cell" :class="{ picked: selected.has(it.id) }"
          @click="onCellClick(it)"
          :title="`${it.name} · Lv${it.grade} · id ${it.id}`"
        >
          <span v-if="selected.has(it.id)" class="tick">✓</span>
          <ItemIcon :sheet="catalog.sheet" :index="it.kind" :color="it.color" :size="34" />
          <span class="nm">{{ it.name }}</span>
          <span class="lv">#{{ it.id }} · Lv{{ it.grade }}</span>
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
/* Palette comes from the shell: mustard strips for navigation, cream paper for
   the item field, 1px ochre rules between bands, no rounding anywhere. */
.browser { display: flex; flex-direction: column; min-height: 0; height: 100%; }
.browser-empty { padding: 24px 11px; text-align: center; color: var(--ink-faint); font-size: 11.5px; }

/* ---- category rail: a tidy 2-row grid, not a pile of wrapped chips ---- */
.cats {
  flex: none;
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 1px;
  padding: 4px;
  background: var(--yellow);
  border-bottom: 1px solid var(--red-2);
}
.cat {
  display: flex; align-items: center; justify-content: center; gap: 3px;
  padding: 3px 1px; font: inherit; font-size: 11px; white-space: nowrap;
  color: var(--red-2); background: transparent;
  border: 1px solid transparent; border-radius: 0; cursor: pointer;
}
.cat:hover { background: #f8d05c; }
.cat.on { color: #fff; background: var(--red-2); border-color: var(--red-2); }
.cat-n { font-size: 9.5px; opacity: .65; }

/* ---- sub-category strip ---- */
.subs {
  flex: none;
  display: flex; flex-wrap: wrap; gap: 3px;
  padding: 6px 8px;
  background: #f6e3bb;
  border-bottom: 1px solid var(--line);
}
.sub {
  padding: 1px 6px; font: inherit; font-size: 11px;
  color: var(--ink-dim); background: transparent;
  border: 1px solid transparent; border-radius: 0; cursor: pointer;
}
.sub:hover { background: #fbeacb; border-color: var(--line); }
.sub.on { color: var(--red-2); background: #fbeacb; border-color: var(--red-2); font-weight: bold; }

/* Accessory families can number 40+, so they collapse into a select. */
.sub-select {
  flex: 1; min-width: 0;
  height: 22px; padding: 0 4px; font: inherit; font-size: 11px;
  color: var(--ink); background: #fffaf0;
  border: 1px solid var(--line); border-radius: 0; outline: none;
}
.sub-select:focus { border-color: var(--red-2); }

/* ---- search + batch ---- */
.tools { flex: none; display: flex; gap: 6px; align-items: center; padding: 7px 8px 0; }
.search {
  flex: 1; min-width: 0; height: 22px; padding: 0 6px; font: inherit; font-size: 12px;
  color: var(--ink); background: #fffaf0;
  border: 1px solid var(--line); border-radius: 0; outline: none;
}
.search:focus { border-color: var(--red-2); background: #fff; }
.total { flex: none; font-size: 11px; color: var(--ink-faint); font-family: Consolas, monospace; }

.mode-row {
  flex: none; display: flex; gap: 5px; align-items: center;
  padding: 5px 8px; flex-wrap: nowrap; overflow: hidden;
}
.mode { display: flex; align-items: center; gap: 4px; flex: none; font-size: 11px; color: var(--ink-dim); cursor: pointer; white-space: nowrap; }
.mode input { margin: 0; }
.mini {
  padding: 2px 7px; font: inherit; font-size: 11px; font-weight: bold; white-space: nowrap;
  color: var(--red-2); background: #f8e6bd;
  border: 1px solid var(--line); border-radius: 0; cursor: pointer;
}
.mini:hover:not(:disabled) { background: var(--red-2); color: #fff; border-color: var(--red-2); }
.mini:disabled { opacity: .4; cursor: not-allowed; }
.mini.primary { color: #fff; background: var(--red-2); border-color: var(--red-2); }
.mini.primary:hover:not(:disabled) { background: #f2bd6b; color: var(--ink); border-color: var(--red-2); }
.mini.danger { color: var(--bad); border-color: #c19a6a; }
.mini.danger:hover:not(:disabled) { background: var(--bad); color: #fff; border-color: var(--bad); }
.spacer { flex: 1; }
.bag-meter { font-size: 10.5px; color: var(--ink-faint); font-family: Consolas, monospace; }

/* Confirm bar: sits directly above the grid, a plain strip until something is
   chosen, then the red rule underlines it to show it is armed. */
.confirm-bar {
  flex: none;
  display: flex; align-items: center; gap: 7px;
  padding: 5px 8px;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  background: #f8e6bd;
}
.confirm-bar.active { background: #fbeacb; border-bottom-color: var(--red-2); }
.cf-text {
  flex: 1; min-width: 0;
  font-size: 11.5px; color: var(--ink-faint);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.confirm-bar.active .cf-text { color: var(--ink); font-weight: bold; }
.cf-lv { margin-left: 4px; font-family: Consolas, monospace; font-size: 10px; color: var(--ink-faint); font-weight: normal; }

/* ---- grid ---- */
.ib-grid {
  flex: 1; min-height: 0; overflow-y: auto;
  display: grid; grid-template-columns: 1fr 1fr;
  gap: 3px; padding: 4px 8px 8px;
  align-content: start; grid-auto-rows: min-content;
  background: #f3e3c0;
}
.cell {
  position: relative;
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  padding: 4px 3px; font: inherit; min-width: 0;
  background: #fbeacb; border: 1px solid var(--line-soft); border-radius: 0;
  cursor: pointer;
}
.cell:hover { background: #fdf2dd; border-color: var(--line); }
.cell.picked { border-color: var(--red-2); background: #fbe2c2; box-shadow: inset 0 0 0 1px var(--red-2); }
.tick {
  position: absolute; top: 2px; right: 3px;
  font-size: 10px; color: var(--red-2); font-weight: bold;
}
.nm {
  font-size: 10px; color: var(--ink-dim); text-align: center; line-height: 1.2;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.lv { font-size: 9px; color: var(--ink-faint); font-family: Consolas, monospace; }

.pager {
  display: flex; align-items: center; justify-content: center; gap: 8px;
  padding: 6px; border-top: 1px solid var(--line); flex: none;
  background: #f6e3bb;
}
.pinfo { font-size: 11px; color: var(--ink-faint); font-family: Consolas, monospace; }
</style>
