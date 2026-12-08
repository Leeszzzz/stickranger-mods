<script setup>
import { ref, computed, onMounted } from 'vue';
import { MAIN_MODS, EXTRA_MODS, modLabel, KNOWN_ISSUES } from './mods.js';
import { readMeta, ageText, clearSave, downloadSave } from './lib/autosave.js';

const q = ref('');
const showExtra = ref(false);

const metas = ref({});
function refreshMetas() {
  const out = {};
  for (const m of MAIN_MODS.concat(EXTRA_MODS)) out[m.id] = readMeta(m.id);
  metas.value = out;
}
onMounted(() => {
  refreshMetas();
  window.addEventListener('focus', refreshMetas);
});

function match(m, needle) {
  if (!needle) return true;
  return (m.title + ' ' + m.version + ' ' + m.author + ' ' + m.note).toLowerCase().includes(needle);
}

const mainList = computed(() => {
  const n = q.value.trim().toLowerCase();
  return MAIN_MODS.filter((m) => match(m, n));
});

const extraList = computed(() => {
  const n = q.value.trim().toLowerCase();
  return EXTRA_MODS.filter((m) => match(m, n));
});

// Searching should surface a match wherever it lives, so open the extra section
// automatically when the query only hits builds down there.
const extraVisible = computed(() => showExtra.value || (!!q.value.trim() && extraList.value.length > 0));

const issueFor = (id) => KNOWN_ISSUES.find((k) => k.id === id);

function play(mod) {
  location.href = `launcher.html?mod=${encodeURIComponent(mod.id)}`;
}

function metaOf(id) {
  return metas.value[id];
}

function dropSave(mod) {
  if (!confirm(`删除《${modLabel(mod)}》的本地存档？此操作不可撤销。`)) return;
  clearSave(mod.id);
  refreshMetas();
}

function exportSave(mod) {
  const saved = metaOf(mod.id);
  if (!saved) return;
  // Read the raw string straight from storage, not the metadata record.
  const raw = localStorage.getItem(`sr.save.${mod.id}`);
  if (raw) downloadSave(mod.id, raw);
}
</script>

<template>
  <header class="hub-head">
    <div class="wrap">
      <h1>Stick Ranger</h1>
      <div class="search">
        <input v-model="q" type="search" placeholder="搜索模组 / 作者…" autocomplete="off" />
      </div>
    </div>
  </header>

  <main class="wrap">
    <div v-if="mainList.length" class="grid">
      <article v-for="m in mainList" :key="m.id" class="card">
        <div class="top">
          <span class="title">{{ modLabel(m) }}</span>
          <span v-if="metaOf(m.id)" class="saved-dot" title="有存档"></span>
        </div>
        <div class="author">{{ m.author }}</div>
        <div class="note">{{ m.note }}</div>
        <p v-if="issueFor(m.id)" class="issue">{{ issueFor(m.id).note }}</p>
        <div class="foot">
          <span class="save-state">{{ metaOf(m.id) ? ageText(metaOf(m.id).at) : '' }}</span>
          <span class="actions">
            <button v-if="metaOf(m.id)" class="btn ghost" @click="dropSave(m)">清档</button>
            <button class="btn primary" @click="play(m)">开始</button>
          </span>
        </div>
      </article>
    </div>

    <p v-if="!mainList.length" class="empty">没有匹配的模组</p>

    <div class="extra-toggle">
      <button class="link-btn" @click="showExtra = !showExtra">
        {{ extraVisible ? '收起' : '非常规版本' }}
        <span class="count">{{ EXTRA_MODS.length }}</span>
      </button>
    </div>

    <section v-if="extraVisible" class="extra">
      <p class="extra-note">
        以下为旧版本、精简分支、测试构建与原型。部分模组在特定浏览器或新版下适配有问题，可能无法正常加载或存档。
      </p>
      <div v-if="extraList.length" class="grid">
        <article v-for="m in extraList" :key="m.id" class="card">
          <div class="top">
            <span class="title">{{ modLabel(m) }}</span>
            <span v-if="metaOf(m.id)" class="saved-dot" title="有存档"></span>
          </div>
          <div class="author">{{ m.author }}</div>
          <div class="note">{{ m.note }}</div>
          <p v-if="issueFor(m.id)" class="issue">{{ issueFor(m.id).note }}</p>
          <div class="foot">
            <span class="save-state">{{ metaOf(m.id) ? ageText(metaOf(m.id).at) : '' }}</span>
            <span class="actions">
              <button v-if="metaOf(m.id)" class="btn ghost" @click="dropSave(m)">清档</button>
              <button class="btn primary" @click="play(m)">开始</button>
            </span>
          </div>
        </article>
      </div>
      <p v-else class="empty">没有匹配的模组</p>
    </section>
  </main>

  <footer class="hub-foot wrap">
    <p>游戏版权归 ha55ii / DAN-BALL 所有 · <a href="http://dan-ball.jp" target="_blank" rel="noopener">dan-ball.jp</a></p>
  </footer>
</template>
