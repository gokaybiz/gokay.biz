<script setup lang="ts">
import { useAsyncData, useDarkMode } from "#imports";
import { useShellState } from "~/composables/useShellState";
import { PROFILE_DATA_KEY } from "~/composables/useProfile";
import type { ProfileCollectionItem } from "@nuxt/content";
import { sectionMark, sections } from "~/lib/shell/navigation";

const base = useRuntimeConfig().app.baseURL;
const toggleDarkMode = useDarkMode();
const { theme } = useShellState();
await useAsyncData<ProfileCollectionItem | null>(PROFILE_DATA_KEY, async () => {
    try {
        return await queryCollection("profile").first();
    } catch (error) {
        console.error("Unable to load shared profile content:", error);
        return null;
    }
});

const navLinks = [
    { title: "Home", to: "/", icon: sectionMark(base, "home") },
    ...sections.map(({ slug, title }) => ({ title, to: `/${slug}`, icon: sectionMark(base, slug) })),
];
</script>

<template>
    <div class="site" id="top">
        <a class="skip" href="#content">Skip to content</a>
        <Navbar />
        <div class="theme-cord-track"><DarkModeCord :is-dark="theme === 'dark'" @toggle="toggleDarkMode" /></div>
        <div class="book">
            <HomeQuickLinks :links="navLinks" />
            <main id="content" class="content">
                <slot />
            </main>
        </div>
        <Footer />
    </div>
</template>
