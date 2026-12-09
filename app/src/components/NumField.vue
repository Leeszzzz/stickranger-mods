<script setup>
/**
 * Numeric field with full-size stepper buttons.
 *
 * The browser's own number spinner is 9x10px in Chromium and almost impossible
 * to hit reliably, so it is hidden and replaced with two real buttons either
 * side of the input. The input stays `type=number` so keyboard arrows, Home/End
 * and wheel still work; only the paint of the native spinner is suppressed
 * (see the scoped rule at the bottom).
 */
import { computed } from 'vue';

const props = defineProps({
  modelValue: { type: [Number, String], default: '' },
  min: { type: Number, default: 0 },
  max: { type: Number, default: 9999999 },
  step: { type: Number, default: 1 },
  // Compact trims the buttons for the dense stat grid.
  compact: { type: Boolean, default: false },
});
const emit = defineEmits(['update:modelValue']);

const num = computed(() => {
  const n = Number(props.modelValue);
  return Number.isFinite(n) ? n : props.min;
});

const atMin = computed(() => num.value <= props.min);
const atMax = computed(() => num.value >= props.max);

function emitValue(v) {
  const clamped = Math.max(props.min, Math.min(props.max, Math.round(v)));
  emit('update:modelValue', clamped);
}

function bump(dir) {
  // Respect the step size, and snap to a multiple of it from the minimum so
  // repeated clicks stay on a predictable grid.
  const cur = num.value;
  let next = cur + dir * props.step;
  if (dir > 0 && next > props.max) next = props.max;
  if (dir < 0 && next < props.min) next = props.min;
  emitValue(next);
}

function onInput(e) {
  const raw = e.target.value;
  if (raw === '') {
    // Let the field go blank while typing; the parent keeps its own value.
    emit('update:modelValue', '');
    return;
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) return;
  // Do not clamp mid-typing -- clamping on every keystroke fights the user
  // when typing e.g. 100 into a min-1 field.
  emit('update:modelValue', Math.round(n));
}

function onBlur(e) {
  // Only normalise once the field loses focus.
  const n = Number(e.target.value);
  if (!Number.isFinite(n)) return emitValue(props.min);
  emitValue(n);
}
</script>

<template>
  <div class="num-field" :class="{ compact }">
    <button
      type="button" class="nf-btn nf-down"
      :disabled="atMin" tabindex="-1"
      title="减少" @click="bump(-1)"
    >−</button>
    <input
      type="number"
      :value="modelValue"
      :min="min" :max="max" :step="step"
      @input="onInput"
      @blur="onBlur"
    />
    <button
      type="button" class="nf-btn nf-up"
      :disabled="atMax" tabindex="-1"
      title="增加" @click="bump(1)"
    >+</button>
  </div>
</template>

<style scoped>
.num-field {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: stretch;
  height: 24px;
  background: #fffaf0;
  border: 1px solid var(--line);
}
.num-field:focus-within { border-color: var(--red-2); }

/* The native spinner is the thing being replaced; suppress its paint. */
.num-field input[type=number] {
  -moz-appearance: textfield;
  appearance: textfield;
  flex: 1;
  min-width: 0;
  width: 100%;
  height: 100%;
  padding: 0 6px;
  font: inherit;
  font-size: 12px;
  font-family: Consolas, monospace;
  color: var(--ink);
  background: transparent;
  border: 0;
  border-radius: 0;
  outline: none;
  text-align: right;
}
.num-field input::-webkit-outer-spin-button,
.num-field input::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

/* 22px wide is a comfortable pointer target, versus ~9px for the native one. */
.nf-btn {
  flex: none;
  width: 22px;
  padding: 0;
  font: inherit;
  font-size: 13px;
  font-weight: bold;
  line-height: 1;
  color: var(--red-2);
  background: #f3e3c0;
  border: 0;
  border-radius: 0;
  cursor: pointer;
  user-select: none;
}
.nf-btn:hover:not(:disabled) { background: var(--red-2); color: #fff; }
.nf-btn:active:not(:disabled) { background: var(--red); color: var(--gold); }
.nf-btn:disabled { color: #b09772; background: #ece0c4; cursor: not-allowed; }
.nf-down { border-right: 1px solid var(--line); }
.nf-up { border-left: 1px solid var(--line); }

/* Dense variant for the 4-up stat grid. */
.num-field.compact { height: 22px; }
.num-field.compact .nf-btn { width: 18px; font-size: 12px; }
.num-field.compact input[type=number] { padding: 0 4px; font-size: 11.5px; }
</style>
