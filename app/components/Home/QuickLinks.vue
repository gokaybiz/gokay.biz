<script lang="ts" setup>
import { useRoute } from "#imports";

interface NavigationLink {
    readonly title: string;
    readonly to: string;
    readonly icon: string;
}

defineProps<{ links: readonly NavigationLink[] }>();
const route = useRoute();
</script>

<template>
    <aside class="lane">
        <nav class="menu" aria-label="Main">
            <NuxtLink
                v-for="link in links"
                :key="link.title"
                :to="link.to"
                class="tab"
                :class="`t-${link.title.toLowerCase()}`"
                :aria-current="route.path === link.to || (link.to === '/blog' && route.path.startsWith('/blog/')) ? 'page' : undefined"
            >
                <img class="mark" :src="link.icon" alt="" aria-hidden="true" />
                <span>{{ link.title }}</span>
            </NuxtLink>
        </nav>
    </aside>
</template>
