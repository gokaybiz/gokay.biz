<script setup lang="ts">
import { computed, useRoute, useRuntimeConfig } from "#imports";
import { useProfile } from "~/composables/useProfile";
import { sectionMark, sections } from "~/lib/shell/navigation";
const route = useRoute();
const config = useRuntimeConfig();
const profile = useProfile();
const TIMEZONE = (config.public.timezone as string) || "UTC";
const LOCATION = (config.public.location as string) || "Stockholm, Sweden";
const currentLocation = computed(() => LOCATION.split("<")[0]?.trim() || LOCATION);
const currentSection = computed(() =>
  route.path.split("/").filter(Boolean).join(" / ") || "home",
);
const sectionLabel = computed(() => {
  const section = route.path.split("/")[1];
  return sections.find(({ slug }) => slug === section);
});
</script>

<template>
  <header class="mast">
    <NuxtLink to="/" class="brand" aria-label="Gökay Biz homepage">
      <img src="/assets/signature.svg" width="297" height="96" alt="Gökay.biz" />
    </NuxtLink>
    <span class="tagline">
      <svg v-if="sectionLabel" class="section-label" :viewBox="`0 0 ${sectionLabel.width} 48`" aria-hidden="true">
        <image :href="sectionMark(config.app.baseURL, sectionLabel.slug)" width="32" height="32"
          :transform="`rotate(${sectionLabel.tilt} 24 24) translate(1.6 1.6) scale(1.4)`" />
        <text x="55" y="37.6" :textLength="sectionLabel.width - 57">{{ sectionLabel.title }}</text>
      </svg>
      <span v-else class="byline">{{ profile?.role ?? "" }}</span>
    </span>
    <nav class="ribbon" aria-label="Social links">
      <a v-if="profile" :href="profile.github" target="_blank" rel="noopener noreferrer"><svg class="mark mark-github" viewBox="0 0 32 32" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5.9 12.2q-.8-4.3.2-8.1l6.6 4q2.7-.8 6.9-.2l6.7-4.7q1.3 4.1.5 8.5C38 32.2-5.4 32.9 5.9 11.7" stroke-width="1.85"/><path d="M10.9 15.7l.1 2.5m10.1-2.7-.2 2.4M14.5 21.4q1.4 1.3 3.2-.1M1.8 18.1l5.2.8m-4.8 3.7L7.4 21M25.1 18.3l5.3-1.1M25.3 20.6l5.1 1.3" stroke-width="1.8"/></svg>GitHub</a>
      <a v-if="profile" :href="profile.linkedin" target="_blank" rel="noopener noreferrer"><svg class="mark mark-linkedin" viewBox="0 0 32 32" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5.4 13.1c.2 4.7.2 9.5 0 14.2M5.3 6.3c.2-1.6 2.1-2.5 3.2-1.4 1.1 1.1.5 3.2-.9 3.5-1.6.4-2.8-.8-2.3-2.1Z" stroke-width="1.85"/><path d="M13.2 13.1v14.2m.2-8.3c.7-4.4 4.1-6.7 7-5.7 3 .9 4.5 3.2 4.6 6.8v7.2" stroke-width="1.85"/></svg>LinkedIn</a>
      <a :href="`${config.app.baseURL}blog/rss.xml`"><svg class="mark mark-rss" viewBox="0 0 32 32" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M7 22.1c4.9-1 5.2 6.4.9 6.6-4.2.3-5.6-5.6-.9-6.6Z" fill="currentColor" stroke="none"/><path d="M5.5 13.5q13.7 0 14.1 13.6M5 5.2C17.9 4.5 28 15 28.2 26.7" stroke-width="2"/></svg>RSS</a>

    </nav>
  </header>
  <div class="status">
    <div class="crumb"><span class="spot" aria-hidden="true"></span><NuxtLink to="/">gokay.biz</NuxtLink><span>/</span><span>{{ currentSection }}</span></div>
    <div class="clock"><svg class="mark mark-clock" viewBox="0 0 32 32" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M15.9 3.4C31.5 1.7 34.6 26.6 17.8 29 1.6 31.7-4 4.1 16.8 3M15.6 8.6l.5 7.9 5.6 3.2" stroke-width="1.85"/><path d="M15.7 3.9v1.9m10 10.1h2M16.5 26v2M4.1 16.4l2.1-.2" stroke-width="1.6"/></svg><span class="zone">{{ currentLocation }}</span><HomeProfileClock class="counter" :time-zone="TIMEZONE" :location="currentLocation" /></div>
  </div>
</template>
