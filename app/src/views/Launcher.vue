<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { getMod, modLabel } from '../mods.js';
import { GameHost } from '../lib/game-host.js';
import { readMeta, ageText } from '../lib/autosave.js';
import SaveInspector from '../components/SaveInspector.vue';
import ItemBrowser from '../components/ItemBrowser.vue';
import StageUnlocker from '../components/StageUnlocker.vue';

// The game canvas, and therefore the iframe's internal viewport, is fixed at
// this size. Everything else scales the element, never the document, so the
// game's getBoundingClientRect-based pointer math stays exact.
const GAME_W = 512;
const GAME_H = 384;

const params = new URLSearchParams(location.search);
const modId = params.get('mod') || '';
const mod = getMod(modId);
const related = mod?.related && getMod(mod.related);

const iframeEl = ref(null);
const shellEl = ref(null);
const wrapEl = ref(null);
const stageEl = ref(null);

const statusKind = ref('loading');
const statusText = ref('加载中…');
const state = ref(null);
const fullscreen = ref(false);
const savedAt = ref(null);
const showInspector = ref(false);
const sideTab = ref('edit');       // 'edit' | 'items' | 'stages'
const catalog = ref(null);
const stageBook = ref(null);
const pickedItem = ref(null);
const bagState = ref({ total: 0, used: 0 });
const gameScale = ref(1);
// Import/export dialog: { mode: 'export' | 'import', text, error, copied }.
// The save is a single short string, so it travels by copy/paste rather than a
// file download + picker -- fewer steps and nothing lost in browser download
// folders.
const transfer = ref(null);
const transferInput = ref(null);

let host = null;
let ro = null;

/**
 * Pull a fresh stage book while a read is not already in flight.
 *
 * Everything that can change progress funnels through here (autosave ticks,
 * imports, patches, map commits), so a single in-flight guard keeps a burst of
 * ticks from queueing redundant reads.
 */
let stageReads = 0;
async function refreshStageBook() {
  if (!host || stageReads) return;
  stageReads++;
  try {
    stageBook.value = await host.stages();
  } finally {
    stageReads--;
  }
}

const missingMod = computed(() => !mod);

/**
 * Fit the 512x384 frame into the available area.
 *
 * Fullscreen: scale so the game exactly touches one pair of stage edges (the
 * limiting dimension), i.e. fill width *or* height, whichever binds first, and
 * letterbox the other axis. Fractional scales are allowed here -- the point is
 * to fill the screen, and pointer mapping stays exact because only the iframe
 * element is scaled.
 *
 * Inline: same fit but capped at 2x so the game does not dominate the panel.
 */
function fitGame() {
  const stage = stageEl.value;
  const wrap = wrapEl.value;
  if (!stage || !wrap) return;

  // Read the padding from CSS so the frame fit stays exact when the stage
  // switches to its compact mobile padding.
  const cs = getComputedStyle(stage);
  const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
  const availW = Math.max(64, stage.clientWidth - padX);
  const availH = Math.max(64, stage.clientHeight - padY);

  // The limiting ratio: this is "fill height or width, whichever first".
  const raw = Math.min(availW / GAME_W, availH / GAME_H);

  let scale = Math.max(0.2, raw);
  if (!fullscreen.value) scale = Math.min(scale, 2);   // keep the inline view modest

  gameScale.value = scale;

  // A transform does not affect layout, so reserve the scaled footprint or the
  // flex centring will drift.
  wrap.style.width = `${GAME_W * scale}px`;
  wrap.style.height = `${GAME_H * scale}px`;
  const frame = wrap.querySelector('iframe');
  if (frame) {
    frame.style.setProperty('--game-scale', String(scale));
  }
}

function onResize() {
  fitGame();
}

onMounted(async () => {
  if (!mod) return;
  document.title = modLabel(mod);
  const meta = readMeta(mod.id);
  savedAt.value = meta ? meta.at : null;

  await nextTick();
  host = new GameHost(iframeEl.value, mod, {
    onStatus(kind, text) {
      statusKind.value = kind;
      statusText.value = text;
    },
    onState(st) {
      state.value = st;
    },
    onSaved() {
      savedAt.value = Date.now();
      // The save changed, so stage progress may have too: the player can beat a
      // stage inside the game, which only shows up on the next tick otherwise.
      refreshStageBook();
    },
  });
  await host.start();

  // Catalog is attached during start(); the sprite sheet measures asynchronously.
  const cat = host.getCatalog();
  catalog.value = cat;
  // A slow sprite request must not block the inventory or the stage panel.
  cat?.sheet?.ready?.then(() => {
    if (host && !host.destroyed && cat === host.getCatalog()) {
      catalog.value = { ...cat, sheet: { ...cat.sheet } };
    }
  });
  bagState.value = host.bagUsage();
  await refreshStageBook();

  fitGame();
  window.addEventListener('resize', onResize);
  if (window.ResizeObserver && stageEl.value) {
    ro = new ResizeObserver(fitGame);
    ro.observe(stageEl.value);
  }
  document.addEventListener('fullscreenchange', syncFullscreen);
  window.addEventListener('keydown', onKey);
});

onBeforeUnmount(() => {
  if (host) host.destroy();
  window.removeEventListener('resize', onResize);
  if (ro) ro.disconnect();
  document.removeEventListener('fullscreenchange', syncFullscreen);
  window.removeEventListener('keydown', onKey);
});

// Native fullscreen is the only one that removes browser chrome, so mirror it.
function syncFullscreen() {
  fullscreen.value = !!document.fullscreenElement;
  nextTick(fitGame);
}

/**
 * Enter real fullscreen (what F11 gives you), not just a CSS layout change.
 * If the browser refuses -- no user gesture, or a restricted embedding context
 * -- fall back to the CSS-only variant so the game still fills the window.
 */
function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
    return;
  }
  const el = shellEl.value;
  if (el && el.requestFullscreen) {
    el.requestFullscreen().then(
      () => nextTick(fitGame),
      () => {
        // Refused: keep the filled layout without native chrome hiding.
        fullscreen.value = true;
        nextTick(fitGame);
      }
    );
  } else {
    fullscreen.value = true;
    nextTick(fitGame);
  }
}

function onKey(e) {
  if (e.key === 'Escape' && transfer.value) {
    closeTransfer();
    return;
  }
  // F11 / Ctrl+F: real fullscreen, matching desktop convention.
  if (e.key === 'F11') {
    e.preventDefault();
    toggleFullscreen();
    return;
  }
  if (e.key === 'Escape' && document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
    return;
  }
  if (e.key === 'Escape' && fullscreen.value) {
    fullscreen.value = false;
    nextTick(fitGame);
  }
}

function back() {
  location.href = 'index.html';
}

function saveNow() {
  if (!host) return;
  if (host.saveNow()) {
    savedAt.value = Date.now();
    statusKind.value = 'ok';
    statusText.value = '已保存';
  } else {
    statusKind.value = 'warn';
    statusText.value = '保存失败';
  }
}

function exportSave() {
  if (!host) return;
  const str = host.currentSave();
  if (!str) {
    statusKind.value = 'warn';
    statusText.value = '无法读取存档';
    return;
  }
  transfer.value = { mode: 'export', text: str, error: '', copied: false };
}

function openImport() {
  if (!host) return;
  transfer.value = { mode: 'import', text: '', error: '', copied: false };
}

watch(transfer, async (t) => {
  if (!t) return;
  await nextTick();
  const ta = transferInput.value;
  if (!ta) return;
  if (t.mode === 'export') {
    ta.focus();
    ta.setSelectionRange(0, ta.value.length);
    ta.scrollTop = 0;
  } else {
    ta.focus();
  }
});

async function copySave() {
  if (!transfer.value) return;
  const text = transfer.value.text;
  let ok = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch (e) { /* fall through to selection copy */ }
  if (!ok) {
    const ta = transferInput.value;
    if (ta) {
      ta.focus();
      ta.select();
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    }
  }
  if (ok) {
    transfer.value.copied = true;
    const current = transfer.value;
    setTimeout(() => { if (current && transfer.value === current) current.copied = false; }, 1600);
  } else if (transfer.value) {
    transfer.value.error = '复制失败，请选中文本框内容后手动复制';
  }
}

function onTextFocus(e) {
  // Export: focus selects the whole string so a single Ctrl+C copies it.
  if (transfer.value && transfer.value.mode === 'export') {
    e.target.select();
    e.target.scrollTop = 0;
  }
}

function closeTransfer() {
  transfer.value = null;
}

function confirmImport() {
  if (!transfer.value || !host) return;
  const str = String(transfer.value.text || '').replace(/[\r\n]/g, '').trim();
  if (!str) {
    transfer.value.error = '请先粘贴存档字符串';
    return;
  }
  const res = host.loadExternal(str);
  if (!res.ok) {
    transfer.value.error = '导入失败：' + res.reason;
    return;
  }
  transfer.value = null;
  statusKind.value = 'ok';
  statusText.value = '存档已导入';
  savedAt.value = Date.now();
  refreshStageBook();
  bagState.value = host.bagUsage();
}

function onPatch(patch) {
  if (!host) return { ok: false, warnings: ['未就绪'] };
  const res = host.patch(patch);
  if (res.ok) savedAt.value = Date.now();
  return res;
}

function onRespec() {
  if (!host) return { ok: false, moved: 0, warnings: ['未就绪'] };
  const res = host.respec();
  if (res.ok) savedAt.value = Date.now();
  return res;
}

/** Shortest-path advance: clear exactly these stages. */
function onStageSet(indices) {
  if (!host) return { ok: false, changed: 0, applied: [], warnings: ['未就绪'] };
  const res = host.applyStageSet(indices);
  if (res.ok) {
    savedAt.value = Date.now();
    refreshStageBook();
  }
  return res;
}

/**
 * Item chosen in the browser.
 *
 * A single click passes one item; batch mode passes an array. Both land in the
 * bag — equipment slots are excluded on purpose, because the main slot is
 * class-checked every frame and a wrong write freezes the game.
 */
function onPickItem(pick) {
  if (!host) return;
  const list = Array.isArray(pick) ? pick : [pick];
  // id puts it in the bag; job lets the bridge warn when nobody wears that
  // class, since equipping a mismatched weapon freezes the game.
  const entries = list.map((it) => ({ id: it.id, job: it.job }));
  const res = host.addItems(entries);

  pickedItem.value = Array.isArray(pick) ? null : pick;
  if (res.ok) {
    statusKind.value = 'ok';
    const n = res.placed;
    statusText.value = `已放入 ${n} 件`;
    bagState.value = host.bagUsage();
  } else {
    statusKind.value = 'warn';
    statusText.value = '导入失败';
  }
  if (res.warnings && res.warnings.length) {
    statusKind.value = 'warn';
    statusText.value = res.warnings[0];
  }
}

function onClearBag() {
  if (!host) return;
  const res = host.clearBag();
  if (res.ok) {
    bagState.value = host.bagUsage();
    statusText.value = '背包已清空';
    statusKind.value = 'ok';
  }
}
</script>

<template>
  <div v-if="missingMod" class="wrap" style="padding:48px 24px">
    <p>未找到该模组。<a href="index.html">返回列表</a></p>
  </div>

  <div v-else ref="shellEl" class="shell" :class="{ fs: fullscreen }">
    <button v-if="fullscreen" class="fs-exit" @click="toggleFullscreen">退出全屏</button>
    <div class="bar">
      <button class="back" @click="back">← 返回</button>
      <span class="name">{{ modLabel(mod) }}</span>
      <span class="by">{{ mod.author }}</span>
      <span class="spacer"></span>
      <span class="status" :class="statusKind">{{ statusText }}</span>
      <div class="bar-actions">
        <button class="btn ghost" @click="saveNow">保存</button>
        <button class="btn ghost" @click="exportSave">导出</button>
        <button class="btn ghost" @click="openImport">导入</button>
        <button class="btn" :class="{ primary: !fullscreen }" @click="toggleFullscreen" title="F11">
          {{ fullscreen ? '退出全屏' : '全屏' }}
        </button>
        <button class="btn ghost" :class="{ primary: showInspector }" @click="showInspector = !showInspector; nextTick(fitGame)">
          侧栏
        </button>
      </div>
    </div>

    <div class="work">
      <div ref="stageEl" class="stage">
        <div ref="wrapEl" class="frame-wrap">
          <iframe
            ref="iframeEl"
            title="game"
            allow="autoplay"
          ></iframe>
        </div>
      </div>

      <div v-if="showInspector" class="side-shell">
        <div class="side-tabs">
          <button :class="{ on: sideTab === 'edit' }" @click="sideTab = 'edit'">存档修改</button>
          <button :class="{ on: sideTab === 'items' }" @click="sideTab = 'items'">
            物品
            <span v-if="catalog" class="tab-n">{{ catalog.items.length }}</span>
          </button>
          <button :class="{ on: sideTab === 'stages' }" @click="sideTab = 'stages'">关卡</button>
          <button class="side-close" title="关闭侧栏" @click="showInspector = false">✕</button>
        </div>
        <div v-if="related && sideTab !== 'edit' && stageBook?.ok && catalog" class="edition-info">
          本版共 {{ stageBook.total }} 个地图节点、{{ catalog.items.length }} 件物品。
          <a :href="'launcher.html?mod=' + related.id" target="_blank" rel="noopener">
            打开 {{ modLabel(related) }}（90 个节点，独立存档）
          </a>
        </div>
        <div class="side-body">
          <SaveInspector
            v-if="sideTab === 'edit'"
            :state="state"
            :mod="mod"
            @patch="onPatch"
            @respec="onRespec"
          />
          <ItemBrowser
            v-else-if="sideTab === 'items'"
            :catalog="catalog"
            :bag="bagState"
            @pick="onPickItem"
            @clear-bag="onClearBag"
          />
          <StageUnlocker
            v-else
            :stages="stageBook"
            :apply-stages="onStageSet"
          />
        </div>
      </div>
    </div>

    <div v-if="transfer" class="save-dialog-back" @click.self="closeTransfer">
      <div class="save-dialog" role="dialog" aria-modal="true">
        <div class="sd-head">
          <span class="sd-title">{{ transfer.mode === 'export' ? '导出存档' : '导入存档' }}</span>
          <button class="sd-close" title="关闭" @click="closeTransfer">✕</button>
        </div>
        <div class="sd-body">
          <p class="sd-hint" v-if="transfer.mode === 'export'">
            复制下面的存档字符串并保存好；导入时把整段粘贴回去即可。
          </p>
          <p class="sd-hint" v-else>
            粘贴之前导出的存档字符串，确认后会覆盖当前存档。
          </p>
          <textarea
            ref="transferInput"
            v-model="transfer.text"
            class="sd-text"
            :readonly="transfer.mode === 'export'"
            spellcheck="false"
            autocomplete="off"
            @focus="onTextFocus"
          ></textarea>
          <div v-if="transfer.error" class="msg bad">{{ transfer.error }}</div>
        </div>
        <div class="sd-foot">
          <button class="btn ghost" @click="closeTransfer">关闭</button>
          <template v-if="transfer.mode === 'export'">
            <button class="btn primary" @click="copySave">
              {{ transfer.copied ? '已复制 ✓' : '复制字符串' }}
            </button>
          </template>
          <template v-else>
            <button class="btn primary" :disabled="!transfer.text.trim()" @click="confirmImport">确认导入</button>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
