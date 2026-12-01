<script setup lang="ts">
import {
    definePageMeta,
    useNormalizePath,
    useAsyncData,
    createError,
    showError,
} from "#imports";
import { useRoute } from "#imports";
import { computed, watch } from "vue";
import { useContentData } from "~/composables/useContentData";

import ContentLayout from "~/layouts/ContentLayout.vue";

definePageMeta({
    pageTransition: {
        name: "page",
        mode: "out-in",
    },
});

const route = useRoute();
const normalizePath = useNormalizePath();

const currentPath = computed(() => normalizePath(route.path));
const { requiredPost } = useContentData();
const { data: page, error } = await useAsyncData(
    computed(() => `post-${currentPath.value}`),
    async (_nuxtApp, { signal }) => {
        try {
            return await requiredPost(currentPath.value, signal);
        } catch (error) {
            const missing = error instanceof Error && "_tag" in error && error._tag === "ContentMissing";
            throw createError({
                statusCode: missing ? 404 : 500,
                statusMessage: missing ? `Post not found at path: ${currentPath.value}` : "Failed to fetch post.",
                fatal: true,
            });
        }
    },
);
if (error.value) throw createError(error.value);
watch(error, (failure) => {
    if (failure) showError(failure);
});
const validPage = page;
</script>

<template>
    <div>
        <div v-if="validPage">
            <ContentLayout :page="validPage">
                <ContentRenderer :value="validPage" />
            </ContentLayout>
        </div>
    </div>
</template>
