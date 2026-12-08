<script setup>
/**
 * Item sprite from the mod's own item.gif.
 *
 * The sheet is one row of 24x24 tiles and the tile index is `kind`, not `icon`
 * -- this mirrors the game's own draw call `me(..., 24*t[i][4], ...)`. Tile
 * count varies per mod (63..120), so the caller passes the measured sheet from
 * SRItems; nothing here assumes a count.
 *
 * Tinting reproduces the game's multiply blend: the tiles are greyscale
 * templates, so white stone / red stone share one tile and differ only by
 * `color` (0xAARRGGBB, low 24 bits used).
 *
 * Slicing is done with background-position on a 24px grid, which costs one
 * element and no per-tile pre-cut assets.
 */
import { computed } from 'vue';

const props = defineProps({
  sheet: { type: Object, default: null },   // {url, tiles, tile}
  index: { type: Number, default: 0 },      // sprite tile (item.kind)
  color: { type: Number, default: 0 },      // 0xAARRGGBB
  size: { type: Number, default: 40 },
  frame: { type: Boolean, default: true },
  empty: { type: Boolean, default: false },
});

const tile = computed(() => (props.sheet && props.sheet.tile) || 24);
const scale = computed(() => props.size / tile.value);
const hasTile = computed(() =>
  !!props.sheet && !props.empty && props.index >= 0 && props.index < props.sheet.tiles
);
const sheetW = computed(() => (props.sheet ? props.sheet.tiles * props.size : 0));

// Pure white or absent colour means "draw as-is", matching the game.
const tint = computed(() => {
  const c = props.color >>> 0;
  if (!c) return null;
  const rgb = c & 0xffffff;
  if (rgb === 0xffffff) return null;
  return `#${rgb.toString(16).padStart(6, '0')}`;
});

const style = computed(() => {
  if (!hasTile.value) return {};
  return {
    backgroundImage: `url("${props.sheet.url}")`,
    // Scale the whole sheet so one tile lands at `size` px.
    backgroundSize: `${sheetW.value}px ${props.size}px`,
    backgroundPosition: `${-props.index * props.size}px 0`,
    imageRendering: 'pixelated',
  };
});
</script>

<template>
  <div
    class="item-icon"
    :class="{ framed: frame, empty }"
    :style="{ width: size + 'px', height: size + 'px' }"
    :title="empty ? '空' : undefined"
  >
    <div v-if="hasTile" class="tile-wrap">
      <div class="tile" :style="style"></div>
      <!-- multiply tint: greyscale tile x colour -->
      <div v-if="tint" class="tint" :style="{ background: tint }"></div>
    </div>
    <span v-else class="fallback">{{ empty ? '—' : '?' }}</span>
  </div>
</template>

<style scoped>
.item-icon {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  /* Tiles are drawn on black in-game; a black bed avoids grey fringes on the
     anti-aliased edges of the source gif. */
  background: #000;
}
.item-icon.framed {
  border: 1px solid var(--line);
  border-radius: 3px;
}
.item-icon.empty {
  background: #14171b;
  border-color: var(--line-soft);
}

.tile-wrap {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
.tile {
  width: 100%;
  height: 100%;
  background-repeat: no-repeat;
}
/* mix-blend-mode: multiply is the CSS equivalent of ColourFilter modulate. */
.tint {
  position: absolute;
  inset: 0;
  mix-blend-mode: multiply;
  pointer-events: none;
}
.fallback {
  font-size: 0.55em;
  font-weight: 700;
  color: var(--ink-faint);
}
</style>
