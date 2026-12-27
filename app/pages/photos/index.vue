<script setup lang="ts">
import type { VscoImage } from "~/types/vsco";
import { useDayjs, useRuntimeConfig, useSeo } from "#imports";
import { computed, onScopeDispose, ref, watch } from "vue";
import {
    acquireGalleryResources,
    initialGalleryState,
    initialImageState,
    retainCurrentImageStates,
    resolveGalleryPhotos,
    transitionGallery,
    transitionImage,
    type GalleryState,
    type ImageState,
} from "~/lib/feeds/gallery";
import { useLiveFeed } from "~/composables/useLiveFeed";
import { resolveVscoUsername } from "~/lib/feeds/vsco-username";

const photoAssets = import.meta.glob<string>("../../assets/photos/*.{jpg,jpeg,png,webp,avif}", {
    eager: true,
    query: "?url",
    import: "default",
});
const localPhotosByDate = Object.fromEntries(Object.entries(photoAssets).flatMap(([path, url]) => {
    const basename = path.split("/").at(-1)?.replace(/\.(?:jpg|jpeg|png|webp|avif)$/i, "");
    return basename && /^\d+$/.test(basename) ? [[basename, url]] : [];
}));

const SKELETON_COUNT = 6;
const dayjs = useDayjs();
const { setPageSeo } = useSeo();
const galleryState = ref<GalleryState>(initialGalleryState);
const imageStates = ref<Record<string, ImageState>>({});
const feed = useLiveFeed("/api/photos");
const feedPhotos = computed(() => feed.state.value.tag === "success" ? feed.state.value.data : []);
const photos = computed(() => resolveGalleryPhotos(feedPhotos.value, localPhotosByDate));
const vscoUsername = resolveVscoUsername(useRuntimeConfig().public.vscoUser);
const vscoGalleryUrl = `https://vsco.co/${encodeURIComponent(vscoUsername)}/gallery`;
const shouldShowSkeleton = computed(() => feed.state.value.tag === "idle" || feed.state.value.tag === "pending");
const showGallery = computed(() => feed.state.value.tag === "success" && photos.value.length > 0);
const imageState = (url: string): ImageState => imageStates.value[url] ?? initialImageState;
const sendImageMessage = (url: string, type: "load" | "error"): void => {
    if (!photos.value.some((photo) => photo.photo_url === url)) return;
    imageStates.value[url] = transitionImage(imageState(url), { type });
};
const openModal = (photoUrl: string): void => {
    if (!photos.value.some((photo) => photo.photo_url === photoUrl) || imageState(photoUrl).tag !== "loaded") return;
    galleryState.value = transitionGallery(galleryState.value, { type: "open", photoUrl });
};
const closeModalHandler = (): void => {
    galleryState.value = transitionGallery(galleryState.value, { type: "close" });
};
const isModalOpen = computed(() => galleryState.value.tag === "open");
const modalImageSrc = computed(() => galleryState.value.tag === "open" ? galleryState.value.photoUrl : "");
const hasFailedPhotos = computed(() => photos.value.some((photo) => imageState(photo.photo_url).tag === "failed"));

watch(photos, (currentPhotos) => {
    imageStates.value = retainCurrentImageStates(
        currentPhotos.map((photo) => photo.photo_url),
        imageStates.value,
    );
}, { immediate: true });

let disposeGalleryResources: (() => void) | undefined;
watch(isModalOpen, (isOpen, _previous, onCleanup) => {
    if (!isOpen || import.meta.server) return;
    disposeGalleryResources = acquireGalleryResources(document, closeModalHandler);
    onCleanup(() => {
        disposeGalleryResources?.();
        disposeGalleryResources = undefined;
    });
});
onScopeDispose(() => disposeGalleryResources?.());

const formatImageDate = (date: number): string => dayjs(date).format("YYYY/MM/DD HH:mm");

// SEO Setup
setPageSeo({
    type: "website",
    title: "Photo Gallery",
    description: "Explore my photography collection capturing moments...",
    keywords: [
        "photography",
        "gallery",
        "photos",
        "visual art",
        "creative",
        "portfolio",
    ],
    url: "https://gokay.biz/photos",
    canonical: "/photos",
    image: {
        url: "/og-photos.png",
        alt: "Gökay Biz Photo Gallery - Photography Portfolio",
        width: 1200,
        height: 630,
    },
});
</script>

<template>
    <div class="route-page photos-page">
        <section class="photography">
            <header class="title">
                <div class="row-title">
                    <h1>Photo <em>gallery</em></h1>
                    <hr />
                    <span class="tiny exposures" aria-live="polite">{{ String(photos.length).padStart(2, "0") }} frames</span>
                </div>
            </header>
            <div v-if="shouldShowSkeleton" class="album">
                <div v-for="i in SKELETON_COUNT" :key="`skeleton-${i}`" class="photo-skeleton frame-skeleton" aria-hidden="true" />
            </div>
            <div v-else-if="showGallery" class="album">
                <button
                    v-for="(img, index) in photos"
                    :key="img.photo_url"
                    type="button"
                    class="frame"
                    :disabled="imageState(img.photo_url).tag !== 'loaded'"
                    :aria-label="imageState(img.photo_url).tag === 'failed' ? `Photo ${index + 1} unavailable` : imageState(img.photo_url).tag === 'pending' ? `Photo ${index + 1} loading` : `Open photo ${index + 1} from ${formatImageDate(img.date)}`"
                    @click="openModal(img.photo_url)"
                >
                    <span class="frame-image">
                        <span v-if="imageState(img.photo_url).tag === 'pending'" class="photo-skeleton frame-loading" aria-hidden="true" />
                        <span v-else-if="imageState(img.photo_url).tag === 'failed'" class="photo-unavailable">Image unavailable</span>
                        <NuxtImg
                            :src="img.photo_url"
                            alt="Photography"
                            class="photo fade-in"
                            :class="{ 'photo-hidden': imageState(img.photo_url).tag !== 'loaded' }"
                            width="800"
                            height="600"
                            loading="lazy"
                            @load="sendImageMessage(img.photo_url, 'load')"
                            @error="sendImageMessage(img.photo_url, 'error')"
                        />
                    </span>
                    <span class="caption">
                        <span class="photo-id">{{ String(index + 1).padStart(2, "0") }}</span>
                        <span class="title-photo">{{ formatImageDate(img.date) }}</span>
                    </span>
                </button>
            </div>
            <p v-else-if="feed.state.value.tag === 'success' && photos.length === 0" class="empty-state">No photos found.</p>
            <p v-else-if="feed.state.value.tag === 'failure'" class="feed-error">Failed to load photos.</p>
            <a v-if="hasFailedPhotos" class="vsco-gallery-link" :href="vscoGalleryUrl" target="_blank" rel="noopener noreferrer">View gallery on VSCO</a>
        </section>

        <div
            v-if="isModalOpen"
            class="photo-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Photo preview"
            @click.self="closeModalHandler"
        >
            <div class="photo-modal">
                <NuxtImg :src="modalImageSrc" alt="Photography preview" class="photo-preview" />
                <button class="photo-modal-close" type="button" aria-label="Close photo preview" @click="closeModalHandler">×</button>
            </div>
        </div>
    </div>
</template>

<style scoped>
.fade-in {
  animation: fadeIn 0.4s ease-in-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

</style>
