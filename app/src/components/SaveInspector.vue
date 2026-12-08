<script setup>
/**
 * Save inspector — the "safe" tier.
 *
 * Only fields the anti-cheat pass can be satisfied for are exposed: level, gold,
 * exp, skill points and the four stats. Every write goes through
 * SRBridge.applyPatch, which rebalances the point budget and clamps exp into
 * the level band, so a save cannot be made invalid from here.
 *
 * Stage unlocking, class changes and forced equipment are deliberately absent:
 * they are the cases that trip the equality checks.
 */
import { ref, computed, watch } from 'vue';

const props = defineProps({
  state: { type: Object, default: null },
  mod: { type: Object, required: true },
});
const emit = defineEmits(['patch']);

const level = ref('');
const gold = ref('');
const exp = ref('');
const skill = ref([0, 0, 0, 0, 0, 0, 0, 0]);
const stats = ref({
  vit: [0, 0, 0, 0, 0, 0, 0, 0],
  str: [0, 0, 0, 0, 0, 0, 0, 0],
  dex: [0, 0, 0, 0, 0, 0, 0, 0],
  mag: [0, 0, 0, 0, 0, 0, 0, 0],
});
const slot = ref(0);
const message = ref(null);   // {kind, lines[]}

// Mirror live state into the form whenever it changes, unless the user is
// mid-edit (dirty flag would fight the 4s autosave poll otherwise).
const dirty = ref(false);
watch(
  () => props.state,
  (st) => {
    if (!st || dirty.value) return;
    level.value = st.level;
    gold.value = st.gold;
    exp.value = st.exp;
    skill.value = st.skill.slice();
    stats.value = {
      vit: st.vit.slice(),
      str: st.str.slice(),
      dex: st.dex.slice(),
      mag: st.mag.slice(),
    };
  },
  { immediate: true }
);

const STAT_KEYS = [
  ['vit', 'VIT'],
  ['str', 'STR'],
  ['dex', 'DEX'],
  ['mag', 'MAG'],
];

const CLASS_NAMES = [
  'Stickman', 'Boxer', 'Gladiator', 'Sniper', 'Magician',
  'Priest', 'Gunner', 'Whipper', 'Angel', 'Dual Swordsman',
  'Hammerer', 'Predator', 'Wizard', 'Robot', 'Torcher', 'Cutter',
];

function className(i) {
  const id = props.state ? props.state.cls[i] : 0;
  return CLASS_NAMES[id] || `Class ${id}`;
}

// Live budget preview: what the game will demand for the level in the form.
const budget = computed(() => {
  const l1 = Number(level.value) || 1;
  const l2 = props.state ? props.state.level2 || 1 : 1;
  return 8 * (l1 - 1) + 8 * (l2 - 1);
});

const currentSum = computed(() => {
  let s = 0;
  skill.value.forEach((v) => (s += Number(v) || 0));
  for (const [k] of STAT_KEYS) stats.value[k].forEach((v) => (s += Number(v) || 0));
  return s;
});

const balanced = computed(() => currentSum.value === budget.value);

const cap = computed(() => props.state && props.state.cap != null ? props.state.cap : null);
const levelLimit = computed(() => (cap.value != null ? Math.min(99, cap.value + 12) : 99));

function markDirty() { dirty.value = true; }

function apply() {
  const patch = {
    level: Number(level.value),
    gold: Number(gold.value),
    exp: Number(exp.value),
    skill: skill.value.map(Number),
  };
  for (const [k] of STAT_KEYS) patch[k] = stats.value[k].map(Number);

  const res = emit('patch', patch);
  dirty.value = false;
  if (!res) return;

  const lines = [];
  if (res.changes && res.changes.length) lines.push(...res.changes);
  if (res.warnings && res.warnings.length) lines.push(...res.warnings);
  if (res.ok) {
    message.value = { kind: res.warnings && res.warnings.length ? 'warn' : 'ok', lines };
  } else {
    message.value = { kind: 'bad', lines: lines.concat('写入失败，游戏可能已拒绝该状态') };
  }
}

function revert() {
  dirty.value = false;
  if (!props.state) return;
  const st = props.state;
  level.value = st.level;
  gold.value = st.gold;
  exp.value = st.exp;
  skill.value = st.skill.slice();
  stats.value = {
    vit: st.vit.slice(), str: st.str.slice(), dex: st.dex.slice(), mag: st.mag.slice(),
  };
  message.value = null;
}

function maxGold() { gold.value = 9999999; markDirty(); }
function fillLevel(n) { level.value = n; markDirty(); }
</script>

<template>
  <aside class="inspector">
    <div class="side-head">
      <span class="t">存档修改器</span>
      <span class="spacer"></span>
    </div>

    <div v-if="!state" class="sec">
      <p style="color:var(--ink-faint); font-size:12.5px; margin:0">等待游戏就绪…</p>
    </div>

    <template v-else>
      <div class="sec">
        <h3>状态</h3>
        <div class="kv"><span class="k">关卡</span><span class="v">{{ state.stage }}</span></div>
        <div class="kv"><span class="k">等级上限</span><span class="v">{{ levelLimit }}</span></div>
        <div class="kv">
          <span class="k">点数</span>
          <span class="v" :style="{ color: balanced ? 'var(--ok)' : 'var(--warn)' }">
            {{ state.total }} / {{ state.budget }}
          </span>
        </div>
      </div>

      <!-- basics -->
      <div class="sec">
        <h3>基础</h3>
        <div class="row">
          <label>等级</label>
          <input v-model="level" type="number" min="1" :max="levelLimit" @input="markDirty" />
          <span class="unit">/{{ levelLimit }}</span>
        </div>
        <p v-if="Number(level) > levelLimit" style="margin:-2px 0 8px; font-size:11px; color:var(--warn); line-height:1.4">
          超过关卡进度上限 {{ levelLimit }}，应用时会被钳制。
        </p>
        <div class="row">
          <label>金币</label>
          <input v-model="gold" type="number" min="0" max="9999999" @input="markDirty" />
          <button class="btn ghost" style="padding:3px 7px; font-size:11px" @click="maxGold">满</button>
        </div>
        <div class="row">
          <label>经验</label>
          <input v-model="exp" type="number" min="0" max="9999999" @input="markDirty" />
        </div>
        <div style="display:flex; gap:6px; margin-top:6px">
          <button class="btn ghost" style="flex:1; justify-content:center; font-size:11.5px" @click="fillLevel(10)">Lv10</button>
          <button class="btn ghost" style="flex:1; justify-content:center; font-size:11.5px" @click="fillLevel(30)">Lv30</button>
          <button class="btn ghost" style="flex:1; justify-content:center; font-size:11.5px" @click="fillLevel(levelLimit)">满级</button>
        </div>
      </div>

      <!-- per-character -->
      <div class="sec">
        <h3>角色 {{ slot + 1 }} · {{ className(slot) }}</h3>
        <div class="slot-tabs">
          <button
            v-for="i in 4" :key="i"
            :class="{ on: slot === i - 1 }"
            @click="slot = i - 1"
          >{{ i }}</button>
        </div>

        <div class="row">
          <label>技能点</label>
          <input v-model="skill[slot]" type="number" min="0" max="196" @input="markDirty" />
        </div>

        <div class="stat-grid" style="margin-top:8px">
          <div v-for="[k, label] in STAT_KEYS" :key="k" class="stat">
            <span class="k">{{ label }}</span>
            <input v-model="stats[k][slot]" type="number" min="0" max="196" @input="markDirty" />
          </div>
        </div>
      </div>

      <!-- budget -->
      <div class="sec">
        <div class="budget" :class="balanced ? 'ok' : 'off'">
          <span>点数守恒</span>
          <span class="v">{{ currentSum }} / {{ budget }}</span>
        </div>

        <div class="actions-row">
          <button class="btn primary" :disabled="!dirty" @click="apply">应用</button>
          <button class="btn ghost" :disabled="!dirty" @click="revert">还原</button>
        </div>

        <div v-if="message" class="msg" :class="message.kind">
          <div v-for="(l, i) in message.lines" :key="i">{{ l }}</div>
        </div>
      </div>
    </template>
  </aside>
</template>
