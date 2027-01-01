<script lang="ts" setup>
import { useRoute, useRuntimeConfig } from "#imports";
import { ref } from "vue";
import { useProfile } from "~/composables/useProfile";
import badgeSvg from "~/assets/images/button-88.svg?raw";

interface NavigationLink {
    readonly title: string;
    readonly to: string;
    readonly icon: string;
}

defineProps<{ links: readonly NavigationLink[] }>();
const route = useRoute();
const profile = useProfile();
const badgeWebsite = profile.value?.website;
const siteUrl = useRuntimeConfig().public.siteUrl;
const copied = ref(false);
const fallback = ref(false);
const textarea = ref<HTMLTextAreaElement | null>(null);
const badgeUrl = `data:image/svg+xml;base64,${btoa(String.fromCharCode(...new TextEncoder().encode(badgeSvg)))}`;
const html = `<a href="${badgeWebsite}" aria-label="Gökay.biz site button"><img src="${badgeUrl}" width="88" height="31" alt="Gökay.biz"></a>`;
async function copyBadge() {
    copied.value = false;
    try {
        await navigator.clipboard.writeText(html);
        fallback.value = false;
        copied.value = true;
    } catch {
        fallback.value = true;
        requestAnimationFrame(() => { textarea.value?.focus(); textarea.value?.select(); });
    }
}
</script>

<template>
    <aside class="lane">
        <nav class="menu" aria-label="Main">
            <NuxtLink
                v-for="link in links"
                :key="link.title"
                :to="link.to"
                class="tab"
                :class="`t-${link.to.slice(1) || 'home'}`"
                :aria-current="route.path === link.to || (link.to === '/blog' && route.path.startsWith('/blog/')) ? 'page' : undefined"
            >
                <img class="mark" :src="link.icon" alt="" aria-hidden="true" />
                <span>{{ link.title }}</span>
            </NuxtLink>
        </nav>
        <section v-if="badgeWebsite" class="badge-widget" aria-labelledby="badge-title">
            <h2 id="badge-title">Link to me</h2>
            <UtilLink class="badge-preview" :href="badgeWebsite" :internal="!siteUrl" aria-label="Gökay.biz site button">
                <img :src="badgeUrl" width="88" height="31" alt="Gökay.biz" />
            </UtilLink>
            <button type="button" class="badge-copy" aria-live="polite" @click="copyBadge">
                {{ copied ? 'Copied!' : fallback ? 'Copy the selected HTML' : 'Copy HTML' }}
            </button>
            <label v-if="fallback" class="badge-fallback">Clipboard unavailable — copy this HTML<textarea ref="textarea" readonly :value="html" aria-label="HTML for Gökay.biz site button" /></label>
        </section>
    </aside>
</template>
