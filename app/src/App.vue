<script setup>
import { ref, computed, onMounted } from 'vue';
import { MAIN_MODS, EXTRA_MODS, modLabel, KNOWN_ISSUES } from './mods.js';
import { readMeta, ageText, clearSave } from './lib/autosave.js';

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
  return (m.title + ' ' + m.version + ' ' + m.author + ' ' + m.guide + ' ' + m.note).toLowerCase().includes(needle);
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
</script>

<template>
  <div class="hub">
    <header class="hub-head">
      <div class="wrap">
        <h1>Stick Ranger</h1>
        <span class="tagline">模组合集</span>
      </div>
    </header>

    <nav class="hub-nav">
      <div class="wrap">
        <div class="hub-search">
          <input v-model="q" type="search" placeholder="搜索模组 / 作者 / 玩法…" autocomplete="off" />
        </div>
        <span class="count">{{ mainList.length }} 个版本</span>
      </div>
    </nav>

    <div class="hub-crumb">
      <b>常规版本</b> · 初次游玩可从 Ivan’s Mod 开始，想挑战长线可选 Cavern Chronicles
    </div>

    <div class="hub-field">
      <main class="hub-main">
        <div v-if="mainList.length" class="grid">
          <article v-for="m in mainList" :key="m.id" class="card">
            <div class="top">
              <span class="title">{{ m.title }}</span>
              <span class="ver">{{ m.version }}</span>
              <span v-if="metaOf(m.id)" class="saved-dot" title="有存档"></span>
            </div>
            <div class="author">{{ m.author }}</div>
            <div class="note"><strong>{{ m.guide }}</strong>{{ m.note }}</div>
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

        <div class="extra-toggle">
          <button class="link-btn" :class="{ 'is-open': extraVisible }" @click="showExtra = !showExtra">
            非常规版本
            <span class="count">{{ EXTRA_MODS.length }}</span>
            <span v-if="extraVisible" class="fold">收起</span>
          </button>
        </div>

        <section v-if="extraVisible" class="extra">
          <p class="extra-note">
            这里收录了独立改版、旧版和测试版本。各版本存档独立，切换版本不会覆盖原有进度。
          </p>
          <div v-if="extraList.length" class="grid">
            <article v-for="m in extraList" :key="m.id" class="card">
              <div class="top">
                <span class="title">{{ m.title }}</span>
                <span class="ver">{{ m.version }}</span>
                <span v-if="metaOf(m.id)" class="saved-dot" title="有存档"></span>
              </div>
              <div class="author">{{ m.author }}</div>
              <div class="note"><strong>{{ m.guide }}</strong>{{ m.note }}</div>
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
    </div>

    <footer class="hub-foot">
      <p>
        Please support ha55ii, the original creator of SR, by playing his games on
        <a href="https://dan-ball.jp" target="_blank" rel="noopener">dan-ball.jp</a>,
        including the original SR and other web games.
      </p>
      <p class="contact">
        如有问题请联系作者邮箱
        <a href="mailto:leesszz@163.com">leesszz@163.com</a>，bilibili 账号
        <a href="https://space.bilibili.com/622550948" target="_blank" rel="noopener">space.bilibili.com/622550948</a>
      </p>
    </footer>
  </div>
</template>
