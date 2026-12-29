<script setup lang="ts">
import { useProfile } from "~/composables/useProfile";
import type {
    PostsCollectionItem,
    PagesCollectionItem,
    Toc,
} from "@nuxt/content";
import { useDayjs, useReadingTime, useSeo } from "#imports";
import { type PropType, computed, watchEffect } from "vue";
import { useRoute } from "#imports";
import { useFragmentTarget } from "~/composables/useFragmentTarget";

// --- Types ---
type PostOrPageItem = PostsCollectionItem | PagesCollectionItem;

interface ProcessedPageData {
    readonly title: string;
    readonly description: string;
    readonly formattedDate: string;
    readonly relativeDate: string;
    readonly tags: readonly string[];
    readonly estimatedReadingTime: string | null;
    readonly hasTableOfContents: boolean;
    readonly tocData?: Toc | undefined;
}

interface PageMetadata {
    readonly hasDate: boolean;
    readonly hasTags: boolean;
    readonly hasReadingTime: boolean;
    readonly showTableOfContents: boolean;
}

// --- Props ---
const props = defineProps({
    page: {
        type: Object as PropType<PostOrPageItem>,
        required: true,
    },
    hideToh: {
        type: Boolean,
        default: false,
    },
});

// --- Functions ---
const createProcessedPageData = (
    page: PostOrPageItem,
    estimatedTime: string | null,
): ProcessedPageData => ({
    title: page.title || "Untitled",
    description: page.description || "",
    formattedDate: formatPageDate(page.createdAt),
    relativeDate: formatRelativeDate(page.createdAt),
    tags: extractPageTags(page),
    estimatedReadingTime: estimatedTime,
    hasTableOfContents: hasValidTableOfContents(page),
    tocData: extractTableOfContents(page),
});

const formatPageDate = (createdAt: string | undefined): string => {
    if (!createdAt) return "";
    return useDayjs()(createdAt).format("MMMM D, YYYY");
};

const formatRelativeDate = (createdAt: string | undefined): string => {
    if (!createdAt) return "";
    return useDayjs()(createdAt).fromNow(true);
};

const extractPageTags = (page: PostOrPageItem): readonly string[] => {
    if ("tags" in page && page.tags && Array.isArray(page.tags)) {
        return page.tags as readonly string[];
    }
    return [];
};

const hasValidTableOfContents = (page: PostOrPageItem): boolean => {
    return "body" in page && page.body && "toc" in page.body && !!page.body.toc;
};

const extractTableOfContents = (page: PostOrPageItem): Toc | undefined => {
    if (hasValidTableOfContents(page) && "body" in page) {
        return page.body?.toc ?? undefined;
    }
    return undefined;
};

const getReadingTime = (page: PostOrPageItem): string | null => {
    if (!("rawbody" in page) || typeof page.rawbody !== "string" || !page.rawbody) return null;
    try {
        return readingTime(page.rawbody);
    } catch {
        return null;
    }
};

const joinTags = (tags: readonly string[]): string => tags.join(" － ");

const createMetadata = (processedData: ProcessedPageData): PageMetadata => ({
    hasDate: !!processedData.formattedDate,
    hasTags: processedData.tags.length > 0,
    hasReadingTime: processedData.estimatedReadingTime !== null,
    showTableOfContents: processedData.hasTableOfContents,
});

// --- Composables ---
const dayjs = useDayjs();
const readingTime = useReadingTime();

// --- Computed State ---
const route = useRoute();
const isArticlePage = computed(() => "tags" in props.page);
const isAboutPage = computed(() => route.path === "/about");
useFragmentTarget(".about-page .story h2, .about-page .reuse");
const isContactPage = computed(() => route.path === "/contact");
const cv = computed(() => "cv" in props.page ? props.page.cv : undefined);
const deskItems = computed(() => ("desk" in props.page ? props.page.desk ?? [] : []));
const profile = useProfile();
const reuse = computed(() => "reuse" in props.page ? props.page.reuse : undefined);
const estimatedReadingTime = computed(() => {
    if (!props.page) return null;

    return getReadingTime(props.page);
});

const processedPageData = computed(
    (): ProcessedPageData =>
        createProcessedPageData(props.page, estimatedReadingTime.value),
);
const titleWords = computed(() => processedPageData.value.title.trim().split(/\s+/));
const titleLead = computed(() => titleWords.value.slice(0, -1).join(" "));
const titleLast = computed(() => titleWords.value.at(-1) || "Untitled");
const articleDate = computed(() => props.page.createdAt ? dayjs(props.page.createdAt).format("DD MMM YYYY") : "");

const pageMetadata = computed(
    (): PageMetadata => createMetadata(processedPageData.value),
);

const shouldShowTableOfContents = computed(
    (): boolean => !props.hideToh && pageMetadata.value.showTableOfContents,
);

const formattedTags = computed((): string =>
    joinTags(processedPageData.value.tags),
);

// --- SEO Setup ---
const { setPageSeo, createArticleSeo } = useSeo();

// Set up SEO for the page/post
const setupSeo = () => {
    if (!props.page) return;

    // Check if this is a blog post or a page
    const isArticle = "tags" in props.page && props.page.tags;

    if (isArticle) {
        const articleSeo = createArticleSeo({
            title: processedPageData.value.title,
            description: processedPageData.value.description,
            publishedTime: props.page.createdAt,
            modifiedTime: props.page.updatedAt,
            tags: processedPageData.value.tags as string[],
            readingTime:
                processedPageData.value.estimatedReadingTime || undefined,
        });
        setPageSeo(articleSeo);
    } else {
        // Regular page SEO
        setPageSeo({
            type: "website",
            title: processedPageData.value.title,
            url: `https://gokay.biz${route.path || "/"}`,
            description:
                processedPageData.value.description ||
                "Explore this page on Gökay Biz - Full-Stack Developer portfolio and blog.",
            canonical: undefined,
        });
    }
};

// Watch for changes in page data and update SEO
watchEffect(() => {
    if (props.page && processedPageData.value) {
        setupSeo();
    }
});


</script>

<template>
    <div
        class="content-page"
        :class="{ 'article-shell': isArticlePage, 'about-page': isAboutPage, 'contact-page': isContactPage, 'cv-page': !!cv }"
    >
        <header v-if="!cv" class="content-header" :class="{ posthead: isArticlePage }">
            <NuxtLink v-if="isArticlePage" to="/blog" class="back">← Blog archive</NuxtLink>
            <div class="content-heading">
                <h1 :id="isContactPage ? 'get-in-touch' : undefined" class="article-title"><span v-if="titleLead">{{ titleLead }}</span>{{ titleLead ? ' ' : '' }}<em>{{ titleLast }}</em></h1>
                <p v-if="processedPageData.description" class="article-description">
                    {{ processedPageData.description }}
                </p>
            </div>
            <div v-if="isArticlePage" class="postmeta">
                <time v-if="'writtenAt' in props.page && props.page.writtenAt" :datetime="props.page.writtenAt">Written {{ dayjs(props.page.writtenAt).format("DD MMM YYYY") }}</time>
                <time v-if="articleDate" :datetime="props.page.createdAt">{{ articleDate }}</time>
                <time v-if="props.page.updatedAt" :datetime="props.page.updatedAt">Updated {{ dayjs(props.page.updatedAt).format("DD MMM YYYY") }}</time>
                <i v-if="articleDate && estimatedReadingTime" aria-hidden="true">/</i>
                <span v-if="estimatedReadingTime">{{ estimatedReadingTime }} read</span>
                <i v-if="estimatedReadingTime && processedPageData.tags.length" aria-hidden="true">/</i>
                <span v-if="processedPageData.tags.length" class="tags">{{ formattedTags }}</span>
            </div>
        </header>
        <hr v-if="isArticlePage" class="post-rule" />

        <BlogToH
            v-if="isArticlePage && shouldShowTableOfContents && processedPageData.tocData"
            :toc-data="processedPageData.tocData"
        />

        <div v-if="isAboutPage" class="about-layout about">
            <article class="story prose break-words"><slot /></article>
            <aside class="rail about-rail">
                <HomeProfileCard :show-languages="false" />
                <section v-if="deskItems.length" class="about-facts">
                    <h2>At my desk</h2>
                    <dl>
                        <template v-for="item in deskItems" :key="item.label">
                            <dt>{{ item.label }}</dt><dd>{{ item.value }}</dd>
                        </template>
                    </dl>
                </section>
            </aside>
        </div>
        <div v-else-if="isContactPage" class="contact-layout">
            <article class="contact-body prose break-words"><slot /></article>
            <aside class="contact-rail">
                <HomeProfileCard />
                <section class="contact-role">
                    <h2>Work</h2>
                    <NuxtLink to="/projects">Browse projects →</NuxtLink>
                </section>
            </aside>
        </div>
        <article v-else class="page-body break-words" :class="{ prose: !cv, tutorial: isArticlePage }">
            <CvDocument v-if="cv" :cv="cv"><slot /></CvDocument>
            <slot v-else />
        </article>
        <section v-if="isAboutPage && reuse" id="reuse" class="reuse" aria-labelledby="reuse-title">
            <h2 id="reuse-title">Reuse with credit</h2>
            <p>{{ reuse.message }}</p>
            <p>Adapted from a post by {{ profile?.name }} on <NuxtLink :to="reuse.url">gokay.biz</NuxtLink>.</p>
        </section>
    </div>
</template>
