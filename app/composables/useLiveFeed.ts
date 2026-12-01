import { computed } from "vue";
import { useLazyFetch } from "#imports";
import {
    projectFeedState,
    type FeedData,
    type FeedViewState,
    type LiveFeedEndpoint,
} from "~/lib/feeds/live-feed";

export const useLiveFeed = <Endpoint extends LiveFeedEndpoint>(endpoint: Endpoint) => {
    const { data, error, status } = useLazyFetch<FeedData<Endpoint>>(endpoint, {
        server: !import.meta.prerender,
    });
    const state = computed(() =>
        projectFeedState({
            status: status.value,
            data: data.value,
            error: error.value,
        }),
    );
    return { state };
};
