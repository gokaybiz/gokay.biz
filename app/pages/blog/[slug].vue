<script setup lang="ts">
import {
    useNormalizePath,
    useAsyncData,
    createError,
    showError,
} from "#imports";
import { useRoute } from "#imports";
import { computed, watch } from "vue";
import { useContentData } from "~/composables/useContentData";

import { publicAsset } from "../../../shared/publication";
import ContentLayout from "~/layouts/ContentLayout.vue";

const route = useRoute();
const normalizePath = useNormalizePath();

const currentPath = computed(() => normalizePath(route.path));
const runtimeConfig = useRuntimeConfig();
const imagePath = (path: string) => publicAsset(path, runtimeConfig.app.baseURL);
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
const { data: related } = await useAsyncData(
    computed(() => `related-${currentPath.value}`),
    async () => {
        const slugs = page.value?.related ?? [];
        if (!slugs.length) return [];
        const posts = await queryCollection("posts").where("path", "IN", slugs.map(slug => `/blog/${slug}`)).all();
        return posts.filter(post => post.publication !== "draft").map(({ path, title, url }) => ({ path, title, url }));
    },
);
</script>

<template>
    <div>
        <div v-if="validPage">
            <ContentLayout :page="validPage">
                <figure v-if="validPage.thumbnail" class="post-thumbnail">
                    <img :src="imagePath(validPage.thumbnail)" :alt="validPage.thumbnailAlt || ''" />
                </figure>
                <ContentRenderer :value="validPage" />
                <section v-if="validPage.gallery?.length" class="post-gallery" aria-label="Post gallery">
                    <figure v-for="(item, index) in validPage.gallery" :key="`${item.image}-${index}`">
                        <img :src="imagePath(item.image)" :alt="item.alt" />
                        <figcaption v-if="item.caption">{{ item.caption }}</figcaption>
                    </figure>
                </section>
                <nav v-if="related?.length" aria-label="Related posts">
                    <h2>Related posts</h2>
                    <p v-for="post in related" :key="post.path"><UtilLink :href="post.url || post.path">{{ post.title }}</UtilLink></p>
                </nav>
            </ContentLayout>
        </div>
    </div>
</template>

<style>
.post-thumbnail img, .post-gallery img, .post-list-thumbnail { max-width: 100%; height: auto; }
</style>
