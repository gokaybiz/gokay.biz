<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, useId } from "vue";

const props = defineProps<{ src: string }>();
const image = ref<HTMLImageElement | null>(null);
const state = ref<"pending" | "loading" | "ready" | "error">("pending");
const clipId = useId();
const leftEdge = computed(() => state.value === "ready" ? "M61 -2 C18 30 18 92 61 124" : "M61 -2 C61 30 61 92 61 124");
const rightEdge = computed(() => state.value === "ready" ? "M59 -2 C102 30 102 92 59 124" : "M59 -2 C59 30 59 92 59 124");
const leftClip = computed(() => `${leftEdge.value} H-2 V-2 Z`);
const rightClip = computed(() => `${rightEdge.value} H122 V-2 Z`);
let active = true;
let settling = false;
let readinessFrames: number[] = [];
const imageSrc = computed(() => `https://external-content.duckduckgo.com/iu/?u=${encodeURIComponent(props.src)}&f=1&nofb=1`);

function settleLoaded() {
  if (!active || settling || state.value === "ready" || state.value === "error") return;
  const current = image.value;
  if (!current || current.naturalWidth === 0) return;
  settling = true;
  state.value = "loading";
  void current.decode().catch(() => undefined).then(() => {
    if (!active || state.value === "error" || image.value !== current || current.naturalWidth === 0) return;
    // Let the closed SSR curtain state paint before the ready class starts the CSS sweep.
    const first = requestAnimationFrame(() => {
      const second = requestAnimationFrame(() => {
        readinessFrames = [];
        if (!active || state.value === "error" || image.value !== current || current.naturalWidth === 0) return;
        state.value = "ready";
      });
      readinessFrames = [second];
    });
    readinessFrames = [first];
  });
}

function fail() {
  if (!active) return;
  for (const frame of readinessFrames) cancelAnimationFrame(frame);
  readinessFrames = [];
  state.value = "error";
}

onMounted(() => {
  const current = image.value;
  if (!current) return;
  if (current.complete && current.naturalWidth === 0) {
    fail();
    return;
  }
  state.value = "loading";
  if (current.complete && current.naturalWidth > 0) settleLoaded();
});
onScopeDispose(() => {
  active = false;
  for (const frame of readinessFrames) cancelAnimationFrame(frame);
  readinessFrames = [];
});
</script>

<template>
  <span class="profile-avatar" data-profile-avatar :data-state="state" :class="{ 'curtain-open': state === 'ready' }">
    <img
      ref="image"
      :src="imageSrc"
      width="120"
      height="120"
      alt="Photo of Gökay"
      loading="eager"
      decoding="async"
      class="avatar-photo"
      :class="{ 'photo-failed': state === 'error' }"
      @load="settleLoaded"
      @error="fail"
    >
    <svg class="curtains" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <defs>
        <clipPath :id="`${clipId}-left`" clipPathUnits="userSpaceOnUse"><path class="curtain-morph" :d="leftClip" /></clipPath>
        <clipPath :id="`${clipId}-right`" clipPathUnits="userSpaceOnUse"><path class="curtain-morph curtain-morph-right" :d="rightClip" /></clipPath>
      </defs>
      <g class="curtain-left">
        <g :clip-path="`url(#${clipId}-left)`">
          <rect class="curtain-backing" x="-2" y="-2" width="63" height="124" />
          <path class="fold-shadow" d="M14 5 Q24 57 14 124 H21 Q31 57 21 5 Z M43 4 Q51 57 44 124 H49 Q57 57 49 4 Z" />
          <path class="fold" d="M15 5 Q23 58 14 124 M31 5 Q38 58 31 124 M48 4 Q53 58 48 124" />
          <path class="valance" d="M0 0 H60 V12 Q46 27 30 13 Q14 27 0 12 Z" />
          <g class="eye"><path class="eyelid" d="M23 56 Q31 48 39 56 Q31 64 23 56Z" /><circle class="pupil" cx="31" cy="56" r="2.3" /></g>
        </g>
        <path class="curtain-morph curtain-edge" :d="leftEdge" />
      </g>
      <g class="curtain-right">
        <g :clip-path="`url(#${clipId}-right)`">
          <rect class="curtain-backing" x="59" y="-2" width="63" height="124" />
          <path class="fold-shadow" d="M106 5 Q96 57 106 124 H99 Q89 57 99 5 Z M77 4 Q69 57 76 124 H71 Q63 57 71 4 Z" />
          <path class="fold" d="M72 4 Q67 58 72 124 M89 5 Q82 58 89 124 M105 5 Q97 58 105 124" />
          <path class="valance" d="M60 0 H120 V12 Q106 27 90 13 Q74 27 60 12 Z" />
          <g class="eye"><path class="eyelid" d="M81 56 Q89 48 97 56 Q89 64 81 56Z" /><circle class="pupil" cx="89" cy="56" r="2.3" /></g>
        </g>
        <path class="curtain-morph curtain-morph-right curtain-edge" :d="rightEdge" />
      </g>
    </svg>
    <span v-if="state === 'error'" class="fallback" role="img" aria-label="Photo of Gökay unavailable">
      <svg viewBox="0 0 64 60" aria-hidden="true" focusable="false">
        <path d="M25 51 V17 Q24 5 32 6 Q40 5 39 17 V51 M25 33 H17 Q11 33 11 26 V21 M39 40 H47 Q53 39 53 33 V27 M19 52 Q31 50 45 52" />
        <path d="M29 22 L29 24 M35 22 L35 24 M29 29 Q32 32 35 29" />
      </svg>
      <span>Photo unavailable</span>
    </span>
  </span>
</template>

<style scoped>
.profile-avatar {
  position: relative;
  display: block;
  width: 120px;
  height: 120px;
  overflow: hidden;
  border-radius: 50%;
  --avatar-ink: #34251f;
  --avatar-paper: #ead9bd;
  --avatar-left: #b85b56;
  --avatar-right: #b56660;
  --avatar-fold: #733936;
  background: var(--avatar-paper);
  isolation: isolate;
}
.avatar-photo {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  border-image: none;
  border-radius: 0;
  padding: 0;
  object-fit: cover;
  filter: grayscale(45%);
}
.photo-failed { visibility: hidden; }
.curtains { position: absolute; inset: 0; z-index: 2; width: 100%; height: 100%; pointer-events: none; }
.curtain-backing { fill: var(--avatar-left); }
.curtain-right .curtain-backing { fill: var(--avatar-right); }
.curtain-left, .curtain-right { transform-box: fill-box; transition: transform 350ms cubic-bezier(.45,0,.2,1); }
.curtain-right { transition-duration: 380ms; }
.curtain-open .curtain-left { transform: translateX(-105%); }
.curtain-open .curtain-right { transform: translateX(105%); }
.curtain-morph { transition: d 350ms cubic-bezier(.45,0,.2,1); }
.curtain-morph-right { transition-duration: 380ms; }
.curtain-edge { fill: none; stroke: var(--avatar-ink); stroke-width: 2.2; stroke-linejoin: round; stroke-linecap: round; }
.fold { fill: none; stroke: var(--avatar-fold); stroke-width: 2; stroke-linecap: round; opacity: .8; }
.fold-shadow { fill: var(--avatar-fold); opacity: .25; }
.valance { fill: var(--avatar-fold); stroke: var(--avatar-ink); stroke-width: 1.5; stroke-linejoin: round; }
.eyelid { fill: var(--avatar-paper); stroke: var(--avatar-ink); stroke-width: 1.8; }
.pupil { fill: var(--avatar-ink); }
[data-state="pending"] .eye, [data-state="loading"] .eye { transform-box: fill-box; transform-origin: center; animation: blink 1.15s ease-in-out infinite; }
.fallback { position: absolute; inset: 0; z-index: 3; display: grid; place-content: center; justify-items: center; gap: 2px; padding: 12px; color: var(--avatar-ink); font-size: 11px; text-align: center; background: var(--avatar-paper); }
.fallback svg { width: 58px; height: 54px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
@keyframes blink { 0%, 42%, 54%, 100% { transform: scaleY(1); } 48% { transform: scaleY(.12); } }
.dark .profile-avatar { --avatar-paper: #334155; --avatar-ink: #f1e4ce; --avatar-left: #80504f; --avatar-right: #975b57; --avatar-fold: #4a2d32; }
@media (prefers-reduced-motion: reduce) { .curtain-left, .curtain-right, .curtain-morph { transition: none; } .profile-avatar .eye { animation: none; } }
@media (scripting: none) { .profile-avatar .eye { animation: none; } .profile-avatar .curtains { display: none; } }
</style>
