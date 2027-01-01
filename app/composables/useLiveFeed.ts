import { computed } from "vue";
import { useLazyAsyncData, useNuxtApp, useRequestFetch } from "#imports";
import { isFresh, readFeedSnapshot, type FeedData, type FeedSnapshot, type LiveFeedEndpoint } from "~/lib/feeds/live-feed";

export const useLiveFeed = <E extends LiveFeedEndpoint>(endpoint: E) => {
    type Snapshot = FeedSnapshot<FeedData<E>>;
    const key = `live-feed:${endpoint}`;
    const nuxtApp = useNuxtApp();
    const request = useRequestFetch();
    const lastGood = (): Snapshot | undefined => nuxtApp.payload.data[key];

    const { data: snapshot, status, refresh } = useLazyAsyncData(key, async (_app, { signal }): Promise<Snapshot> => {
        const response = await request.raw<FeedData<LiveFeedEndpoint>>(endpoint, {
            signal, retry: 0, cache: "no-store",
            // Netlify functions live at /api/* even if the static site is
            // under a subpath. For Nitro SSR/dev keep Nuxt’s configured base.
            ...(nuxtApp.payload.prerenderedAt ? { baseURL: "/" } : {}),
        });
        return readFeedSnapshot(endpoint, response._data, response.headers, lastGood());
    }, {
        server: !import.meta.prerender,
        dedupe: "defer",
        deep: false,
        timeout: 30_000,
        // Nuxt retains one successful payload per key and aborts work when the
        // last consumer leaves. On errors it resets the ref to this default.
        default: lastGood,
        getCachedData(_key, app, { cause }) {
            if (cause !== "initial") return;
            const cached = lastGood();
            if (cached && (app.isHydrating || isFresh(endpoint, cached.updatedAt, Date.now()))) return cached;
        },
    });

    return {
        data: computed(() => snapshot.value?.data),
        pending: computed(() => status.value === "pending" || (status.value === "idle" && !snapshot.value)),
        failed: computed(() => status.value === "error"),
        savedList: computed(() => snapshot.value?.savedList === true),
        refresh: () => refresh(),
    };
};
