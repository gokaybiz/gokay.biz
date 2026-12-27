<script setup lang="ts">
import { useSeo } from "#imports";

const { setPageSeo } = useSeo();
setPageSeo({
    type: "website",
    title: "Page Not Found",
    description:
        "The page you're looking for doesn't exist. Explore other sections of Gökay Biz website.",
    url: "https://gokay.biz/404",
    noIndex: true,
    noFollow: true,
    canonical: "/404",
});
</script>
<template>
    <section class="route-page not-found" aria-labelledby="not-found-title">
        <h1 id="not-found-title">404 — Page not found</h1>
        <p>The page you're looking for doesn't exist.</p>
        <NuxtLink to="/" class="back-home">← Back home</NuxtLink>
    </section>
</template>
