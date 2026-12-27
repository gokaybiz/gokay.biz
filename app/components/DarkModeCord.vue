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
    <span class="cord-hole" aria-hidden="true" />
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
  position: sticky;
  top: 0;
  width: 44px;
  height: 120px;
  pointer-events: none;
}
.cord-line {
  position: absolute;
  top: 0;
  left: 21px;
  width: 2px;
  height: 74px;
  border-left: 2px dotted var(--muted);
  opacity: .8;
  transition: height 180ms ease-out;
}
.cord-line.pulled { height: 96px; }
.cord-hole {
  position: absolute;
  z-index: 1;
  top: -7px;
  left: 10px;
  width: 24px;
  height: 20px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--paper), white 24%), color-mix(in srgb, var(--paper), var(--ink) 14%) 35%, var(--paper) 57%, color-mix(in srgb, var(--paper), var(--ink) 11%));
  clip-path: polygon(5% 34%, 13% 13%, 27% 18%, 39% 5%, 53% 10%, 66% 4%, 78% 15%, 94% 19%, 89% 36%, 97% 51%, 88% 69%, 92% 84%, 75% 90%, 60% 83%, 49% 98%, 37% 86%, 22% 95%, 12% 79%, 3% 70%, 10% 51%);
  filter: drop-shadow(0 1px 1px rgb(0 0 0 / 36%));
  pointer-events: none;
}
.cord-hole::before {
  content: "";
  position: absolute;
  inset: 5px 6px;
  border: 1px solid color-mix(in srgb, var(--paper), white 44%);
  background: radial-gradient(ellipse at 42% 34%, color-mix(in srgb, var(--cord-hole), white 13%), var(--cord-hole) 62%);
  clip-path: polygon(8% 18%, 30% 3%, 48% 10%, 70% 3%, 92% 18%, 100% 52%, 90% 82%, 64% 91%, 48% 82%, 24% 100%, 6% 75%, 0 45%);
  box-shadow: inset 0 1px 3px rgb(0 0 0 / 65%);
  pointer-events: none;
}
.cord-hole::after {
  content: "";
  position: absolute;
  z-index: 2;
  top: 10px;
  left: 11px;
  width: 2px;
  height: 8px;
  border-left: 2px dotted var(--muted);
  opacity: .9;
  pointer-events: none;
}
.cord-knob {
  position: absolute;
  top: 56px;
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
