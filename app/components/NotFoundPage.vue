<script setup lang="ts">
import { useSeo } from "#imports";

const { setPageSeo } = useSeo();
setPageSeo({
  type: "website",
  title: "404 — Page not found",
  description: "This page couldn’t be found. Head home or browse Gökay’s projects.",
  url: "https://gokay.biz/404",
  noIndex: true,
  noFollow: true,
  canonical: "/404",
});
</script>

<template>
  <section class="not-found" aria-labelledby="not-found-title">
    <LostPageSketch />
    <h1 id="not-found-title"><span class="sr-only">404 — </span>Page not <em>found</em></h1>
    <p>The cat is sitting on the only copy.</p>
    <div class="escape-links">
      <NuxtLink to="/" class="back-home">← Back home</NuxtLink>
      <NuxtLink to="/projects">Browse projects</NuxtLink>
    </div>
  </section>
</template>

<style scoped>
.not-found {
  text-align: center;
  padding: clamp(12px, 4vw, 42px) 0 36px;
}
h1 {
  width: fit-content;
  margin: 18px auto 6px;
  font-size: clamp(33px, 6vw, 48px);
  transform: rotate(-1.5deg);
}
p {
  color: var(--muted);
  font: 24px/1.35 var(--pen);
}
.escape-links {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 24px;
  margin-top: 21px;
  font-size: 14px;
}
.back-home {
  position: relative;
  isolation: isolate;
  padding: 8px 14px;
  color: var(--ink);
  font: 24px/1.15 var(--hand);
  letter-spacing: .04em;
  transform: rotate(-2deg);
  text-decoration: none;
}
.back-home::before {
  content: "";
  position: absolute;
  inset: 4px -3px;
  z-index: -1;
  background: var(--sea);
  mask: url("/assets/swash.svg") center/100% 100% no-repeat;
}
.back-home:is(:hover, :focus-visible) {
  color: var(--red);
  text-decoration: underline;
}
@media (max-width: 720px) {
  .not-found { padding: 8px 0 24px; }
  .lost-sketch { max-width: 360px; }
  h1 { margin-top: 12px; }
  p { font-size: 21px; }
  .escape-links { gap: 6px 12px; margin-top: 14px; font-size: 13px; }
}
</style>
