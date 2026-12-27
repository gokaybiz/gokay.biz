<script setup lang="ts">
import { ref } from "vue";

const gaze = ref("translate(0 0)");
function lookAtPointer(event: PointerEvent) {
  if (event.pointerType === "touch" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width * 560 - 277;
  const y = (event.clientY - box.top) / box.height * 254 - 120;
  const distance = Math.max(50, Math.hypot(x, y));
  gaze.value = `translate(${5 * x / distance} ${3.5 * y / distance})`;
}
</script>

<template>
  <svg class="lost-sketch" viewBox="0 0 560 254" fill="none" stroke="currentColor" stroke-linecap="round"
    stroke-linejoin="round" stroke-width="2.5" aria-hidden="true" focusable="false"
    @pointermove="lookAtPointer" @pointerleave="gaze = 'translate(0 0)'">
    <defs>
      <g id="sketched-four">
        <path fill="var(--lilac)" stroke="none" d="M91 11 133 7l-4 108 26-2 2 34-28 1 1 44-39 4-1-45-83 3L4 121Z" />
        <path fill="var(--paper)" stroke="none" d="m94 61-1 58-43 2Z" />
        <path stroke-width="3.4" d="M87 3Q44 57 1 115l2 31 84-3 1 44 36-3q-2-22-1-44l27-1-1-32-26 2q2-52 5-108L87 3Z" />
        <path d="M89 53q-22 27-44 61l43-2 1-59Z" />
        <path stroke-width="1.3" d="M2 111Q37 66 86 1m5 56-3 58-40 1M9 149l76-4m6 45 34-4-1-41m4-4 24-1-2-31M126 4q-5 59-4 97" />
        <path stroke-width="1.55" d="m11 141 11-11m-2 11 9-9m0 9 10-10m-1 10 5-5m50 45 11-12m-3 11 10-11m-2 10 9-10m-2 9 3-4m8-39 8-8m-1 8 9-10m-2 9 4-5" />
      </g>
    </defs>
    <use href="#sketched-four" transform="translate(13 39) rotate(-5 76 90)" />
    <use href="#sketched-four" transform="translate(392 34) rotate(5 76 90)" />

    <!-- The torn-out zero and its uneven second ink line. -->
    <path fill="var(--butter)" d="M278 27C219 24 181 72 184 131c2 60 41 98 99 96 62-2 99-53 93-112-6-56-41-90-98-88Z" />
    <path stroke-width="1.4" d="M199 68c14-30 52-50 91-45m43 15q42 20 47 77m-195-6c-9 53 13 91 45 108m114-11q22-16 30-45" />
    <g stroke-width="1.5" opacity=".55">
      <path d="m192 107 12-16m-14 28 17-22m-17 33 12-16m-10 26 10-15m-9 24 10-13m151 10 15-20m-14 29 14-18m-14 27 13-16m-11 22 8-10" />
    </g>

    <!-- A little black cat, drawn with its ears outside the ring. -->
    <g stroke="var(--cat)">
      <path fill="var(--cat)" d="M219 91q-6-24-2-63 2-6 7-2 22 16 36 38 17-5 40-1 13-20 39-41 5-3 6 4 2 36-6 66 13 20 10 41l8-6-8 17 10-3-15 17q-7 11-19 17 16 11 20 27-24 25-64 25-41 0-68-25 3-14 18-27-19-9-27-28l-9-7 9 1-6-15 8 4q-1-20 13-39Z" />
      <path fill="#efa5aa" stroke="none" d="M225 43q12 11 24 28l-11-3 2 5-6-1-6 9q-4-17-3-38Zm111-4q-1 23-5 39l-6-8-7 1 2-5-10 3q11-17 26-30Z" />
      <path fill="#ffedb9" d="M226 115c2-16 28-23 39-8 11 16-2 35-20 34-15-1-21-14-19-26Zm65-5c8-17 33-15 40 1 7 19-9 32-24 29-15-2-22-16-16-30Z" />
      <g :transform="gaze" fill="var(--cat)">
        <ellipse cx="249" cy="120" rx="8" ry="13" /><ellipse cx="307" cy="119" rx="8" ry="13" />
        <path stroke="white" stroke-width="4" d="m247 114 1-1m57 0 1-1" />
      </g>
      <path fill="#f7b7b7" stroke="none" d="M270 142q7-3 15-1-1 4-7 7-6-2-8-6Z" />
      <path stroke="#fff6dd" stroke-width="1.7" d="M278 148q1 10-9 9m9-7q3 8 10 5m-54-12-22-4m20 10-20 2m108-10 22-6m-20 12 20 1" />
      <path stroke-width="1.8" d="m212 139-37-8m36 20-40 6m172-22 39-11m-39 24 43 2" />
      <path stroke="#aba7bd" stroke-width="1.5" d="m266 75 4 8m5-10 2 7m7-8-1 9m-64 35q2-16 12-22m106 21-4-14" />
    </g>

    <!-- The missing sheet, caught under two paws. -->
    <path fill="var(--paper)" d="m217 184 136-9-7 21 5 5-8 10 3 19-20-2-8 6-14-4-13 9-15-6-9 4-16-3-19 6-4-24Z" />
    <path stroke="var(--pencil)" stroke-width="1.8" d="m242 202 63-4m-61 11 84-6m-79 14 55-4m-52 12 70-6" />
    <path stroke="var(--red)" stroke-width="2.4" d="M264 192q21-4 34-2m-30 4 23-3" />
    <g fill="var(--cat)" stroke="var(--cat)">
      <path d="M220 182q2-14 19-13 18 2 17 18-1 15-10 11-7 5-13 0-14 4-13-16Zm86-1q1-17 19-17 16 0 19 14 2 16-10 14-6 5-14 1-13 3-14-12Z" />
      <path stroke="#e1dbea" stroke-width="1.6" d="m232 189 1 8m10-9 2 9m74-13 1 8m10-8 3 7" />
    </g>
    <path stroke="var(--red)" stroke-width="3" d="m262 46-5-15m19 11 1-24m15 26 7-14" />
    <path fill="var(--blush)" d="m49 44 5 15 15 4-14 5-4 16-5-15-15-4 14-6Zm435-34 3 10 10 2-9 4-3 10-4-9-9-3 9-3Z" />
    <path stroke="var(--pencil)" stroke-width="2" d="m170 37 12 15m-14-2 16-11m195 167 9 12m-12-2 15-9M49 218l14-4m-9-5 4 15" />
  </svg>
</template>

<style scoped>
.lost-sketch {
  --cat: #272634;
  display: block;
  width: min(100%, 495px);
  height: auto;
  margin-inline: auto;
  color: var(--ink);
}
</style>
