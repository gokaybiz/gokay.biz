<script setup lang="ts">
import type { VscoImage } from "~/types/vsco";
import { useDayjs, useSeo } from "#imports";
import { computed, ref, watch } from "vue";
import {
    acquireGalleryResources,
    initialGalleryState,
    initialImageState,
    retainCurrentImageStates,
    transitionGallery,
    transitionImage,
    type GalleryState,
    type ImageState,
} from "~/lib/feeds/gallery";
import { useLiveFeed } from "~/composables/useLiveFeed";

const SKELETON_COUNT = 6;
const dayjs = useDayjs();
const { setPageSeo } = useSeo();
const galleryState = ref<GalleryState>(initialGalleryState);
const previewFailed = ref(false);
const imageStates = ref<Record<string, ImageState>>({});
const imageAttempts = ref<Record<string, number>>({});
let nextImageAttempt = 0;
const { data, pending, failed, savedList, refresh } = useLiveFeed("/api/photos");
const photos = computed<readonly VscoImage[]>(() => data.value ?? []);
const photoUrls = computed(() => new Set(photos.value.map((photo) => photo.photo_url)));
const shouldShowSkeleton = computed(() => !data.value && pending.value);
const showGallery = computed(() => photos.value.length > 0);
const photoEntries = computed(() => photos.value.map((photo) => ({ photo, attempt: imageAttempt(photo.photo_url) })));
const imageState = (url: string): ImageState => imageStates.value[url] ?? initialImageState;
const imageAttempt = (url: string): number => imageAttempts.value[url] ?? 0;
const sendImageMessage = (url: string, attempt: number, type: "load" | "error"): void => {
    if (!photoUrls.value.has(url) || imageAttempt(url) !== attempt) return;
    imageStates.value[url] = transitionImage(imageState(url), { type });
};
const openModal = (photoUrl: string): void => {
    if (!photoUrls.value.has(photoUrl) || imageState(photoUrl).tag !== "loaded") return;
    previewFailed.value = false;
    galleryState.value = transitionGallery(galleryState.value, { type: "open", photoUrl });
};
const closeModalHandler = (): void => {
    galleryState.value = transitionGallery(galleryState.value, { type: "close" });
};
const isModalOpen = computed(() => galleryState.value.tag === "open");
const modalImageSrc = computed(() => galleryState.value.tag === "open" ? galleryState.value.photoUrl : "");

// The list and the image host can recover independently. Retry failed
// frames even when Nuxt retains our current list after a failed refresh.
watch([photos, failed], ([currentPhotos, didFail], [previousPhotos]) => {
    if (currentPhotos === previousPhotos && !didFail) return;
    const attempts: Record<string, number> = {};
    for (const { photo_url: url } of currentPhotos) {
        const previous = imageAttempts.value[url];
        attempts[url] = previous && imageState(url).tag !== "failed" ? previous : ++nextImageAttempt;
    }
    imageAttempts.value = attempts;
    imageStates.value = retainCurrentImageStates([...photoUrls.value], imageStates.value, true);
    if (galleryState.value.tag === "open" && !photoUrls.value.has(galleryState.value.photoUrl)) closeModalHandler();
}, { immediate: true });

watch(isModalOpen, (isOpen, _previous, onCleanup) => {
    if (isOpen && import.meta.client) onCleanup(acquireGalleryResources(document, closeModalHandler));
});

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
                    <span class="tiny exposures" aria-live="polite">{{ String(photos.length).padStart(2, "0") }} {{ photos.length === 1 ? "frame" : "frames" }}</span>
                    <FeedRefresh label="Refresh photos" :pending="pending" @refresh="refresh" />
                </div>
            </header>
            <div v-if="shouldShowSkeleton" class="album">
                <div v-for="i in SKELETON_COUNT" :key="`skeleton-${i}`" class="photo-skeleton frame-skeleton" aria-hidden="true" />
            </div>
            <div v-else-if="showGallery" class="album">
                <button
                    v-for="({ photo: img, attempt }, index) in photoEntries"
                    :key="`${img.photo_url}:${attempt}`"
                    type="button"
                    class="frame"
                    :disabled="imageState(img.photo_url).tag !== 'loaded'"
                    :aria-label="imageState(img.photo_url).tag === 'failed' ? `Photo ${index + 1} unavailable` : imageState(img.photo_url).tag === 'pending' ? `Photo ${index + 1} loading` : `Open photo ${index + 1} from ${formatImageDate(img.date)}`"
                    @click="openModal(img.photo_url)"
                >
                    <span class="frame-image">
                        <span v-if="imageState(img.photo_url).tag === 'pending'" class="photo-skeleton frame-loading" aria-hidden="true" />
                        <span v-else-if="imageState(img.photo_url).tag === 'failed'" class="photo-unavailable">Image unavailable</span>
                        <GalleryImage
                            :src="img.photo_url"
                            alt="Photography"
                            class="photo fade-in"
                            :class="{ 'photo-hidden': imageState(img.photo_url).tag !== 'loaded' }"
                            width="800"
                            height="600"
                            loading="lazy"
                            @load="sendImageMessage(img.photo_url, attempt, 'load')"
                            @error="sendImageMessage(img.photo_url, attempt, 'error')"
                        />
                    </span>
                    <span class="caption">
                        <span class="photo-id">{{ String(index + 1).padStart(2, "0") }}</span>
                        <span class="title-photo">{{ formatImageDate(img.date) }}</span>
                    </span>
                </button>
            </div>
            <p v-else-if="data && !failed" class="empty-state">No photos found.</p>
            <p v-if="savedList" class="empty-state" role="status">Showing a saved VSCO list. Recent changes may be missing.</p>
            <p v-else-if="failed" class="feed-error" role="status">{{ showGallery ? "Couldn’t refresh. Showing the last loaded photos." : "Failed to load photos. Try refreshing." }}</p>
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
                <p v-if="previewFailed" role="status" class="preview-error">Image unavailable</p>
                <GalleryImage v-else :key="modalImageSrc" :src="modalImageSrc" alt="Photography preview"
                    class="photo-preview" @error="previewFailed = true" />
                <button class="photo-modal-close" type="button" aria-label="Close photo preview" @click="closeModalHandler">×</button>
            </div>
        </div>
    </div>
</template>

<style scoped>
.preview-error {
  padding: 2rem;
}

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
