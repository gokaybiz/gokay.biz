<script setup lang="ts">
import {
    definePageMeta,
    useNormalizePath,
    useAsyncData,
} from "#imports";
import { useRoute, useRouter, navigateTo } from "#imports";
import { useContentData } from "~/composables/useContentData";
import { computed, watch } from "vue";
import ContentLayout from "~/layouts/ContentLayout.vue";

definePageMeta({
    pageTransition: {
        name: "page",
        mode: "out-in",
    },
});

const route = useRoute();
const router = useRouter();
const normalizePath = useNormalizePath();

const normalizedPath = computed(() => normalizePath(route.path));
const { optionalPage } = useContentData();
const { data: page, status } = await useAsyncData(
    computed(() => `page-${normalizedPath.value}`),
    (_nuxtApp, { signal }) => optionalPage(`/pages${normalizedPath.value}`, signal),
);

if (!page.value) {
    await navigateTo("/404");
}
watch([page, status], ([value, state]) => {
    if (!value && (state === "success" || state === "error")) {
        void router.replace("/404");
    }
});
</script>

<template>
    <div v-if="page">
        <ContentLayout :page="page" :hide-toh="true">
            <ContentRenderer :value="page" />
        </ContentLayout>
    </div>
</template>
