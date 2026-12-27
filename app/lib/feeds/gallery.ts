import type { VscoImage } from "~/types/vsco";

export const resolveGalleryPhotos = (
    photos: readonly VscoImage[],
    localByDate: Readonly<Record<string, string>>,
): VscoImage[] => photos.map((photo) => ({
    ...photo,
    photo_url: localByDate[String(photo.date)] ?? photo.photo_url,
}));

export type GalleryState =
    | { readonly tag: "closed" }
    | { readonly tag: "open"; readonly photoUrl: string };

export type ImageState =
    | { readonly tag: "pending" }
    | { readonly tag: "loaded" }
    | { readonly tag: "failed" };

export type GalleryMessage =
    | { readonly type: "open"; readonly photoUrl: string }
    | { readonly type: "close" };

export type ImageMessage = { readonly type: "load" } | { readonly type: "error" };

export const initialGalleryState: GalleryState = { tag: "closed" };
export const initialImageState: ImageState = { tag: "pending" };

export const transitionGallery = (
    state: GalleryState,
    message: GalleryMessage,
): GalleryState => {
    switch (message.type) {
        case "open":
            return { tag: "open", photoUrl: message.photoUrl };
        case "close":
            return initialGalleryState;
    }
};

export const transitionImage = (
    _state: ImageState,
    message: ImageMessage,
): ImageState =>
    message.type === "load" ? { tag: "loaded" } : { tag: "failed" };

export const retainCurrentImageStates = (
    currentUrls: readonly string[],
    previous: Readonly<Record<string, ImageState>>,
): Record<string, ImageState> => {
    const retained: Record<string, ImageState> = {};
    for (const url of currentUrls) {
        const state = previous[url];
        if (state) retained[url] = state;
    }
    return retained;
};

export interface GalleryResourceTarget {
    readonly body: { readonly style: { overflow: string } };
    addEventListener(type: "keydown", listener: (event: { key: string }) => void): void;
    removeEventListener(type: "keydown", listener: (event: { key: string }) => void): void;
}

/** Acquire the modal's body-scroll lock and Escape listener as one disposable resource. */
export const acquireGalleryResources = (
    target: GalleryResourceTarget,
    close: () => void,
): (() => void) => {
    const previousOverflow = target.body.style.overflow;
    const onKeydown = (event: { key: string }): void => {
        if (event.key === "Escape") close();
    };
    target.body.style.overflow = "hidden";
    target.addEventListener("keydown", onKeydown);
    let disposed = false;
    return () => {
        if (disposed) return;
        disposed = true;
        target.removeEventListener("keydown", onKeydown);
        target.body.style.overflow = previousOverflow;
    };
};
