<script setup lang="ts">
import type { VscoImage } from "~/types/vsco";
import { useDayjs, useSeo } from "#imports";
import { computed, onScopeDispose, ref, watch } from "vue";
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
const imageStates = ref<Record<string, ImageState>>({});
const feed = useLiveFeed("/api/photos");
const photos = computed(() => feed.state.value.tag === "success" ? feed.state.value.data : []);
const shouldShowSkeleton = computed(() => feed.state.value.tag === "idle" || feed.state.value.tag === "pending");
const showGallery = computed(() => feed.state.value.tag === "success" && photos.value.length > 0);
const imageState = (url: string): ImageState => imageStates.value[url] ?? initialImageState;
const sendImageMessage = (url: string, type: "load" | "error"): void => {
    if (!photos.value.some((photo) => photo.photo_url === url)) return;
    imageStates.value[url] = transitionImage(imageState(url), { type });
};
const openModal = (photoUrl: string): void => {
    galleryState.value = transitionGallery(galleryState.value, { type: "open", photoUrl });
};
const closeModalHandler = (): void => {
    galleryState.value = transitionGallery(galleryState.value, { type: "close" });
};
const isModalOpen = computed(() => galleryState.value.tag === "open");
const modalImageSrc = computed(() => galleryState.value.tag === "open" ? galleryState.value.photoUrl : "");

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
    <div class="responsive-screen doodle">
        <fieldset
            class="doodle-border p-6 bg-white dark:bg-gray-900"
            v-if="feed.state.value.tag !== 'failure'"
        >
            <legend class="px-4">
                <h1
                    class="text-4xl font-caveat font-bold text-[#3c3c3c] dark:text-white"
                >
                    Photo Gallery
                </h1>
            </legend>

            <div class="mt-6">
                <!-- Skeleton state -->
                <div
                    v-if="shouldShowSkeleton"
                    class="columns-1 sm:columns-2 md:columns-3 gap-4 space-y-8 md:space-y-4"
                >
                    <div
                        v-for="i in SKELETON_COUNT"
                        :key="`skeleton-${i}`"
                        class="break-inside-avoid rounded-lg bg-gray-100 dark:bg-gray-800 h-96 animate-pulse"
                    />
                </div>

                <!-- Gallery state -->
                <div
                    v-else-if="showGallery"
                    class="columns-1 sm:columns-2 md:columns-3 gap-4 space-y-8 md:space-y-4"
                >
                    <div
                        v-for="img in photos"
                        :key="img.photo_url"
                        class="break-inside-avoid relative group cursor-pointer mb-4 mx-auto"
                        @click="openModal(img.photo_url)"
                    >
                        <div class="image-container relative min-h-64">
                            <div
                                v-if="imageState(img.photo_url).tag === 'pending'"
                                class="absolute inset-0 h-64 rounded-lg bg-gray-100 dark:bg-gray-800 animate-pulse"
                            />
                            <div
                                v-else-if="imageState(img.photo_url).tag === 'failed'"
                                class="h-64 rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-500"
                            >Image unavailable</div>
                            <NuxtImg
                                :src="img.photo_url"
                                alt="Photography"
                                class="w-full rounded-lg shadow-md transition-transform duration-300 group-hover:scale-105 fade-in"
                                :class="{ 'opacity-0': imageState(img.photo_url).tag !== 'loaded' }"
                                width="800"
                                height="600"
                                loading="lazy"
                                @load="sendImageMessage(img.photo_url, 'load')"
                                @error="sendImageMessage(img.photo_url, 'error')"
                            />
                            <div
                                class="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 rounded-lg group-hover:scale-103 transition-[opacity,transform] duration-150 pointer-events-none"
                            />
                            <span
                                class="absolute bottom-2 right-3 text-xs bg-white/80 dark:bg-black/60 dark:text-white/60 px-2 py-1 rounded font-mono"
                            >{{ formatImageDate(img.date) }}</span>
                        </div>
                    </div>
                </div>

                <!-- Empty state -->
                <div v-else class="text-center text-gray-400 py-12">
                    No photos found.
                </div>
            </div>
        </fieldset>

        <!-- Modal for image preview -->
        <div
            v-if="isModalOpen"
            class="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-70"
            @click.self="closeModalHandler"
        >
            <NuxtImg
                :src="modalImageSrc"
                class="max-h-[90vh] max-w-[90vw] rounded-lg shadow-2xl border-4 border-white"
            />
            <button
                class="absolute top-6 right-6 text-white text-3xl font-bold cursor-pointer"
                @click="closeModalHandler"
            >
                ×
            </button>
        </div>
        <div v-if="feed.state.value.tag === 'failure'" class="p-10 text-center text-red-500">
            Failed to load photos.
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

.image-container {
  overflow: hidden;
}
</style>
