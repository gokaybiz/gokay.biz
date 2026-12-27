<script setup lang="ts">
import { onScopeDispose, ref } from "vue";

const props = defineProps<{ isDark: boolean }>();
const emit = defineEmits<{ toggle: [] }>();
const isPulled = ref(false);
let resetTimer: ReturnType<typeof setTimeout> | undefined;

const handleClick = () => {
  isPulled.value = true;
  emit("toggle");
  if (resetTimer !== undefined) clearTimeout(resetTimer);
  resetTimer = setTimeout(() => {
    resetTimer = undefined;
    isPulled.value = false;
  }, 240);
};

onScopeDispose(() => {
  if (resetTimer !== undefined) clearTimeout(resetTimer);
});
</script>

<template>
  <div class="theme-cord" aria-hidden="false">
    <span class="cord-line" aria-hidden="true" :class="{ pulled: isPulled }" />
    <button
      class="cord-knob"
      type="button"
      :aria-pressed="props.isDark"
      :aria-label="props.isDark ? 'Switch to light mode' : 'Switch to dark mode'"
      :class="{ pulled: isPulled }"
      @click="handleClick"
    >
      <span class="knob-drawing" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.theme-cord {
  --cord-length: 40px;
  position: sticky;
  top: 0;
  width: 44px;
  height: 80px;
  pointer-events: none;
}
@media (min-width: 896px) {
  .theme-cord { --cord-length: 28px; }
}
.cord-line {
  position: absolute;
  top: 0;
  left: 21px;
  width: 2px;
  height: var(--cord-length);
  border-left: 2px dotted var(--muted);
  opacity: .8;
  transition: height 180ms ease-out;
}
.cord-line.pulled { height: calc(var(--cord-length) + 14px); }
.cord-knob {
  position: absolute;
  top: calc(var(--cord-length) - 22px);
  left: 0;
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ink);
  cursor: pointer;
  pointer-events: auto;
  touch-action: manipulation;
  transition: transform 180ms ease-out;
}
.knob-drawing {
  display: block;
  width: 17px;
  height: 17px;
  border: 2px solid currentColor;
  border-radius: 50%;
  background: var(--paper);
  box-shadow: 0 0 0 2px var(--paper), 0 0 0 3px var(--ink);
  transition: transform 140ms ease-out, background-color 140ms ease-out;
}
.cord-knob:hover .knob-drawing { background: var(--butter); transform: scale(1.13); }
.cord-knob:active .knob-drawing { transform: scale(.9); }
.cord-knob.pulled { transform: translateY(14px); }
.cord-knob:focus-visible { outline: 2px dashed var(--red); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .cord-line, .knob-drawing, .cord-knob { transition: none; }
}
@media (forced-colors: active) {
  .cord-line { border-color: CanvasText; }
  .knob-drawing { border-color: ButtonText; background: ButtonFace; box-shadow: 0 0 0 2px Canvas, 0 0 0 3px ButtonText; }
}
</style>
