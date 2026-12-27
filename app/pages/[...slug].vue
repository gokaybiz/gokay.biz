<script setup lang="ts">
import {
    useNormalizePath,
    useAsyncData,
} from "#imports";
import { useRoute, setResponseStatus } from "#imports";
import { useContentData } from "~/composables/useContentData";
import { computed } from "vue";
import ContentLayout from "~/layouts/ContentLayout.vue";

const route = useRoute();
const normalizePath = useNormalizePath();

const normalizedPath = computed(() => normalizePath(route.path));
const { optionalPage } = useContentData();
const { data: page, status, error } = await useAsyncData(
    computed(() => `page-${normalizedPath.value}`),
    (_nuxtApp, { signal }) => optionalPage(`/pages${normalizedPath.value}`, signal),
);

if (error.value) throw error.value;
if (import.meta.server && !page.value) setResponseStatus(404);
</script>

<template>
    <div v-if="page">
        <ContentLayout :page="page" :hide-toh="true">
            <ContentRenderer :value="page" />
        </ContentLayout>
    </div>
    <NotFoundPage v-else-if="status === 'success'" />
</template>
