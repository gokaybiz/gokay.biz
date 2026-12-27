<script setup lang="ts">
import { useAsyncData, useDarkMode } from "#imports";
import { useShellState } from "~/composables/useShellState";
import { PROFILE_DATA_KEY } from "~/composables/useProfile";
import type { ProfileCollectionItem } from "@nuxt/content";

type NavLink = Readonly<{ title: string; to: string; icon: string }>;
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

const navLinks: ReadonlyArray<NavLink> = [
    { title: "Home", to: "/", icon: "/ink/marks/home.svg" },
    { title: "Résumé", to: "/cv", icon: "/ink/marks/cv.svg" },
    { title: "Projects", to: "/projects", icon: "/ink/marks/projects.svg" },
    { title: "Blog", to: "/blog", icon: "/ink/marks/blog.svg" },
    { title: "About", to: "/about", icon: "/ink/marks/about.svg" },
    { title: "Photos", to: "/photos", icon: "/ink/marks/photos.svg" },
    { title: "Songs", to: "/songs", icon: "/ink/marks/songs.svg" },
    { title: "Contact", to: "/contact", icon: "/ink/marks/contact.svg" },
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
