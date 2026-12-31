<script setup lang="ts">
import { useDayjs, useReadingTime, useSeo, useAsyncData, useRoute, useRouter } from "#imports";
import { publicAsset } from "../../../shared/publication";
import { computed, onMounted, ref } from "vue";
import { useContentData } from "~/composables/useContentData";

const base = useRuntimeConfig().app.baseURL;
const route = useRoute();
const router = useRouter();
const dayjs = useDayjs();
const estimateReadingTime = useReadingTime();
const { setPageSeo } = useSeo();

// SEO Setup
setPageSeo({
    type: "website",
    title: "Blog",
    description:
        "Explore my thoughts on web development, programming and technology. Stay updated with the latest posts on coding and projects.",
    keywords: [
        "blog",
        "web development",
        "programming",
        "typescript",
        "nuxt",
        "python",
    ],
    url: "https://gokay.biz/blog",
    canonical: "/blog",
    image: {
        url: "/og-blog.png",
        alt: "Gökay's Blog - Life Insights and Web Development",
        width: 1200,
        height: 630,
    },
});

const { postsPage } = useContentData();

const requestedPage = computed(() => {
    const page = Number(route.query.page);
    return Number.isSafeInteger(page) && page > 0 ? page : 1;
});
// A static /blog document always contains page 1, even for ?page=2.
// Hydrate its links and controls before applying the browser's query.
const initialPage = useState("blog-initial-page", () => requestedPage.value);
const hydrating = ref(import.meta.client && useNuxtApp().isHydrating);
onMounted(() => { hydrating.value = false; });
const currentPage = computed(() => hydrating.value ? initialPage.value : requestedPage.value);
const postsPerPage = 2;

const {
    data: posts,
    error,
    status,
} = await useAsyncData(
    computed(() => `posts-page-${currentPage.value}`),
    (_nuxtApp, { signal }) => postsPage(currentPage.value, postsPerPage, signal),
);
const { data: archivePosts } = await useAsyncData(
    "posts-archive",
    (_nuxtApp, { signal }) => postsPage(1, Math.max(posts.value?.total ?? postsPerPage, postsPerPage), signal),
);
const archiveMonths = computed(() => {
    const counts = new Map<string, { label: string; count: number; path: string }>();
    for (const post of archivePosts.value?.items ?? []) {
        const archiveTime = post.createdAt || post.writtenAt;
        if (!archiveTime) continue;
        const month = dayjs(archiveTime).format("YYYY-MM");
        const entry = counts.get(month) ?? { label: dayjs(archiveTime).format("MMMM YYYY"), count: 0, path: post.url || post.path };
        entry.count += 1;
        counts.set(month, entry);
    }
    return [...counts].map(([key, value]) => ({ key, ...value }));
});
const postReadingTime = (rawbody: unknown) => typeof rawbody === "string" && rawbody ? estimateReadingTime(rawbody) : null;
const isLastPage = computed(() => Boolean(posts.value?.total) && currentPage.value * postsPerPage >= (posts.value?.total ?? 0));

const nextPage = () => {
    if (posts?.value?.items && posts?.value.items.length >= postsPerPage) {
        router.push(`/blog?page=${currentPage.value + 1}`);
    }
};

const prevPage = () => {
    if (currentPage.value > 1) {
        router.push(`/blog?page=${currentPage.value - 1}`);
    }
};

// Validate page number
if (requestedPage.value !== (Number(route.query.page) || 1)) {
    await router.replace(`/blog?page=${requestedPage.value}`);
}
</script>

<template>
    <div class="route-page blog-index">
        <div class="bloglayout">
            <section class="posts">
                <header class="title"><h1>My <em>blog</em></h1></header>
                <p v-if="status === 'pending'" class="empty-state">Loading posts…</p>
                <template v-else-if="!error && posts?.items.length">
                    <article v-for="post in posts.items" :key="post.id" class="blogpost">
                        <div class="postmeta">
                            <svg class="mark mark-pencil" viewBox="0 0 32 32" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 21.5 22.3 3.9c2.7-3 8.5 2.8 6.5 5l-16 17.4-9.3 3.2 3.5-8.4M7.2 21.2q3.5 1.1 5.6 5.1M20.2 6.9l5.6 4.8" stroke-width="1.85"/><path d="M10.2 22.2 22.4 9.1" stroke-width="1.6"/><path d="M5.6 25.1l2.8 2.4-4.9 2z" fill="currentColor" stroke="none"/></svg>
                            <time v-if="post.writtenAt || post.createdAt" :datetime="post.writtenAt || post.createdAt">{{ dayjs(post.writtenAt || post.createdAt).format("DD MMM YYYY") }}</time>
                            <i v-if="(post.writtenAt || post.createdAt) && postReadingTime(post.rawbody)" aria-hidden="true">/</i>
                            <span v-if="postReadingTime(post.rawbody)">{{ postReadingTime(post.rawbody) }} read</span>
                        </div>
                        <h2><a v-if="post.url" :href="post.url" target="_blank" rel="noopener noreferrer">{{ post.title }}</a><NuxtLink v-else :to="post.path">{{ post.title }}</NuxtLink></h2>
                        <img v-if="post.thumbnail" class="post-list-thumbnail" :src="publicAsset(post.thumbnail, base)" :alt="post.thumbnailAlt || ''" />
                        <p>{{ post.description }}</p>
                        <p v-if="post.sourceLabel" class="source-label">{{ post.sourceLabel }}</p>
                        <span v-if="post.tags?.length" class="tags"><span v-for="tag in post.tags" :key="tag">#{{ tag }}</span></span>
                        <a v-if="post.url" :href="post.url" class="read" target="_blank" rel="noopener noreferrer">{{ post.linkLabel || "Read the post →" }}</a>
                        <NuxtLink v-else :to="post.path" class="read">{{ post.linkLabel || "Read the post →" }}</NuxtLink>
                    </article>
                    <hr v-if="isLastPage" />
                    <p v-if="isLastPage" class="endnote">That’s the whole archive so far. <svg class="mark mark-heart" viewBox="0 0 32 32" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M16.9 28.4Q1.5 18.3 2.6 11.4C3.9 2.9 12.6 3.9 16.3 11 22.1-2.2 32.1 5.3 29 13.9q-1 4.7-12.3 14.4" stroke-width="1.85"/><path d="M6.7 12.7q-.2-3.1 2.7-3.5M22.1 20.1l3.1-3.8" stroke-width="1.6"/></svg></p>
                </template>
                <p v-else-if="!error" class="empty-state">No posts found.</p>
                <p v-else class="feed-error">{{ error.message }}</p>
                <nav v-if="posts && posts.total > postsPerPage" class="blog-pagination" aria-label="Blog pages">
                    <button type="button" class="pagination-button" :disabled="currentPage === 1" @click="prevPage">Newer posts</button>
                    <span>Page {{ currentPage }}</span>
                    <button type="button" class="pagination-button" :disabled="currentPage * postsPerPage >= posts.total" @click="nextPage">Older posts</button>
                </nav>
            </section>
            <aside class="rail archives" aria-label="Blog links">
                <h2>Archive</h2>
                <NuxtLink v-for="month in archiveMonths" :key="month.key" class="month" :to="month.path">{{ month.label }} <span>({{ month.count }})</span></NuxtLink>
                <section class="blog-subscribe">
                    <h2>Subscribe</h2>
                    <a :href="`${base}blog/rss.xml`"><Icon name="ph:rss" aria-hidden="true" />RSS feed</a>
                </section>
            </aside>
        </div>
    </div>
</template>
<style scoped>
.fade-enter-active,
.fade-leave-active {
    transition: opacity 0.15s ease;
}

.fade-enter-from,
.fade-leave-to {
    opacity: 0;
}
</style>
