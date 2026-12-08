<script setup>
/**
 * Item browser: the catalog of everything the current mod defines.
 *
 * Reads the live item table out of the game (see bridge/sr-items.js), so the
 * list matches the mod being played rather than a baked-in copy. Filters mirror
 * the game's own axes: category (by kind), weapon class (by job) and damage
 * type, plus a name search.
 *
 * Virtualised by paging: Cavern defines 1716 items, which is too many to paint
 * at once.
 */
import { ref, computed, watch } from 'vue';
import ItemIcon from './ItemIcon.vue';

const props = defineProps({
  catalog: { type: Object, default: null },
});
const emit = defineEmits(['pick']);

const PAGE = 60;

const q = ref('');
const category = ref('');
const job = ref('');
const dmg = ref('');
const page = ref(0);

const itemList = computed(() => (props.catalog ? props.catalog.items : []));

const filtered = computed(() => {
  const needle = q.value.trim().toLowerCase();
  return itemList.value.filter((it) => {
    if (category.value && it.category !== category.value) return false;
    if (job.value && it.job !== Number(job.value)) return false;
    if (dmg.value !== '' && it.dmgType !== Number(dmg.value)) return false;
    if (needle && !(it.name + ' ' + it.id).toLowerCase().includes(needle)) return false;
    return true;
  });
});

const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE)));
const shown = computed(() => filtered.value.slice(page.value * PAGE, page.value * PAGE + PAGE));

// Reset paging whenever the filter changes, otherwise you can land on an empty page.
watch([q, category, job, dmg], () => { page.value = 0; });

// Only offer the job filter when it can actually discriminate: some mods tag
// every accessory with job 9, and filtering by class only makes sense for weapons.
const jobOptions = computed(() => {
  if (!props.catalog) return [];
  const names = props.catalog.jobNames;
  return names.map((n, i) => ({ id: i, name: n })).filter((o) => o.id >= 1 && o.id <= 8);
});

const catCounts = computed(() => {
  const m = {};
  for (const it of itemList.value) m[it.category] = (m[it.category] || 0) + 1;
  return m;
});

function setCategory(c) {
  category.value = category.value === c ? '' : c;
}

function pick(it) {
  emit('pick', it);
}

function dmgLabel(d) {
  const t = props.catalog && props.catalog.dmgTypes;
  return t && t[d] ? t[d] : '—';
}
</script>

<template>
  <div class="browser">
    <div v-if="!catalog" class="browser-empty">该模组的物品表无法识别</div>

    <template v-else>
      <!-- filters -->
      <div class="ib-filters">
        <div class="filter-row">
          <span class="fl">类别</span>
          <button
            v-for="c in catalog.categories" :key="c"
            class="chip" :class="{ on: category === c }"
            @click="setCategory(c)"
          >{{ c }}<span v-if="catCounts[c]" class="n">{{ catCounts[c] }}</span></button>
        </div>
        <div class="filter-row">
          <span class="fl">职业</span>
          <button
            v-for="o in jobOptions" :key="o.id"
            class="chip" :class="{ on: job === String(o.id) }"
            @click="job = job === String(o.id) ? '' : String(o.id)"
          >{{ o.name }}</button>
        </div>
        <div class="filter-row">
          <span class="fl">属性</span>
          <button
            v-for="(d, i) in catalog.dmgTypes" :key="i"
            class="chip" :class="{ on: dmg === String(i) }"
            @click="dmg = dmg === String(i) ? '' : String(i)"
          >{{ d }}</button>
        </div>
        <div class="filter-row">
          <input v-model="q" class="search" type="search" placeholder="搜索物品名 / ID…" />
          <span class="count">{{ filtered.length }} 件</span>
        </div>
      </div>

      <!-- grid -->
      <div class="grid">
        <button v-for="it in shown" :key="it.id" class="cell" @click="pick(it)" :title="it.name">
          <ItemIcon :sheet="catalog.sheet" :index="it.kind" :color="it.color" :size="34" />
          <span class="nm">{{ it.name }}</span>
          <span class="sub">
            <span v-if="it.job >= 1 && it.job <= 8" class="job">{{ catalog.jobNames[it.job] }}</span>
            <span v-else>{{ it.category }}</span>
            <span v-if="it.dmgType" class="dmg">{{ dmgLabel(it.dmgType) }}</span>
          </span>
        </button>
      </div>

      <div v-if="!filtered.length" class="browser-empty">没有匹配的物品</div>

      <!-- paging -->
      <div v-if="pageCount > 1" class="pager">
        <button class="btn ghost" :disabled="page === 0" @click="page--">上一页</button>
        <span class="pinfo">{{ page + 1 }} / {{ pageCount }}</span>
        <button class="btn ghost" :disabled="page >= pageCount - 1" @click="page++">下一页</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.browser { display: flex; flex-direction: column; min-height: 0; height: 100%; }
.browser-empty { padding: 28px 14px; text-align: center; color: var(--ink-faint); font-size: 12.5px; }

/* flex: none -- otherwise the grid below eats this row and the chips vanish.
   Named ib-* to avoid colliding with the hub's own .filters rule. */
.ib-filters { padding: 10px 14px 6px; border-bottom: 1px solid var(--line-soft); flex: none; }
.filter-row { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-bottom: 7px; }
.fl { flex: none; width: 30px; font-size: 11px; color: var(--ink-faint); }
.chip {
  display: inline-flex; align-items: center; gap: 4px;
  padding: 2px 8px; font: inherit; font-size: 11.5px;
  color: var(--ink-dim); background: #1b1f26;
  border: 1px solid var(--line); border-radius: 4px; cursor: pointer;
}
.chip:hover { color: var(--ink); background: #232830; }
.chip.on { color: #fff; background: var(--accent-dim); border-color: var(--accent-dim); }
.chip .n { font-size: 10px; opacity: .65; }

.search {
  flex: 1; min-width: 0; padding: 4px 8px; font: inherit; font-size: 12px;
  color: var(--ink); background: #14171b;
  border: 1px solid var(--line); border-radius: 4px; outline: none;
}
.search:focus { border-color: var(--accent-dim); }
.count { flex: none; font-size: 11px; color: var(--ink-faint); }

.grid {
  flex: 1; min-height: 0; overflow-y: auto;
  /* 2 columns in a 356px panel: 3 makes the name label unreadable. */
  display: grid; grid-template-columns: 1fr 1fr;
  gap: 4px; padding: 9px 12px;
  align-content: start;
  /* Rows size to content; without this the grid strands them on one row. */
  grid-auto-rows: min-content;
}
.cell {
  display: flex; flex-direction: column; align-items: center; gap: 3px;
  padding: 6px 4px; font: inherit; min-width: 0;
  background: #16191e; border: 1px solid transparent; border-radius: 4px;
  cursor: pointer;
}
.cell:hover { background: #1e232a; border-color: var(--line); }
.nm {
  font-size: 10px; color: var(--ink-dim); text-align: center; line-height: 1.2;
  max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.sub { display: flex; gap: 3px; font-size: 9.5px; color: var(--ink-faint); }
.sub .dmg { color: #7aa2d8; }

.pager {
  display: flex; align-items: center; justify-content: center; gap: 10px;
  padding: 8px; border-top: 1px solid var(--line-soft); flex: none;
}
.pinfo { font-size: 11.5px; color: var(--ink-faint); font-family: Consolas, monospace; }
</style>
