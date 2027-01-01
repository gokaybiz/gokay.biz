import type { LastfmResponse } from "~/types/lastfm";
import type { VscoImage } from "~/types/vsco";

export interface FeedContracts {
    readonly "/api/photos": VscoImage[];
    readonly "/api/songs": LastfmResponse;
}

export type LiveFeedEndpoint = keyof FeedContracts;
export type FeedData<Endpoint extends LiveFeedEndpoint> = FeedContracts[Endpoint];
type FeedResponse = FeedData<LiveFeedEndpoint> | undefined;

export interface FeedSnapshot<Data> {
    readonly data: Data;
    readonly updatedAt: number;
    readonly savedList: boolean;
}

// Revalidate on the next visit, not on a background timer.
const freshFor = { "/api/songs": 60_000, "/api/photos": 5 * 60_000 };

export function isFresh(endpoint: LiveFeedEndpoint, updatedAt: number, now: number) {
    const age = now - updatedAt;
    return age >= 0 && age < freshFor[endpoint];
}

// A saved VSCO list can seed a cold visit, but even an empty live list is
// more authoritative. Treat a downgrade as a failed refresh so Nuxt retains it.
export function readFeedSnapshot<E extends LiveFeedEndpoint>(
    endpoint: E, data: FeedResponse, headers: Headers, previous?: FeedSnapshot<FeedData<E>>,
): FeedSnapshot<FeedData<E>> {
    const savedList = headers.get("X-Feed-Status") === "stale";
    if (savedList && (endpoint !== "/api/photos" || !Array.isArray(data) || !data.length || (previous && !previous.savedList))) {
        throw new Error("Feed temporarily unavailable");
    }
    return { data: readFeed(endpoint, data, headers), updatedAt: Date.now(), savedList };
}

// The API validates the upstream records. Also reject an unexpected document
// (e.g. a static HTML fallback) before replacing the last usable snapshot.
export function readFeed<E extends LiveFeedEndpoint>(endpoint: E, data: FeedResponse, headers: Headers): FeedData<E>;
export function readFeed(endpoint: LiveFeedEndpoint, data: FeedResponse, headers: Headers) {
    if (headers.get("X-Feed-Status") === "unavailable") throw new Error("Feed temporarily unavailable");
    if (data && endpoint === "/api/photos" && Array.isArray(data)) {
        const urls = new Set<string>();
        return data.filter(({ photo_url, date }) => {
            if (typeof photo_url !== "string" || !photo_url || !Number.isFinite(date)) throw new Error("Invalid photo");
            if (urls.has(photo_url)) return false;
            urls.add(photo_url);
            return true;
        });
    }
    if (data && endpoint === "/api/songs" && !Array.isArray(data)
        && Array.isArray(data.recentTracks) && Array.isArray(data.frequentRecent) && Array.isArray(data.topMonthly)
        && data.recentTracks.every(track => typeof track?.name === "string")
        && data.topMonthly.every(track => typeof track?.name === "string")
        && data.frequentRecent.every(track => typeof track?.name === "string")) return data;
    throw new Error("Invalid feed response");
}
