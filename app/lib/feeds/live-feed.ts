import type { LastfmResponse } from "~/types/lastfm";
import type { VscoImage } from "~/types/vsco";

export interface FeedContracts {
    readonly "/api/photos": VscoImage[];
    readonly "/api/songs": LastfmResponse;
}

export type LiveFeedEndpoint = keyof FeedContracts;
export type FeedData<Endpoint extends LiveFeedEndpoint> = FeedContracts[Endpoint];

export type FeedViewState<Data> =
    | { readonly tag: "idle" }
    | { readonly tag: "pending" }
    | { readonly tag: "failure"; readonly error: unknown }
    | { readonly tag: "success"; readonly data: Data };

export type NuxtFetchStatus = "idle" | "pending" | "success" | "error";

export const projectFeedState = <Data>(input: {
    readonly status: NuxtFetchStatus;
    readonly data: Data | null | undefined;
    readonly error: unknown | null | undefined;
}): FeedViewState<Data> => {
    if (input.error != null || input.status === "error") {
        return { tag: "failure", error: input.error };
    }
    if (input.status === "pending") return { tag: "pending" };
    if (input.status === "success" && input.data != null) {
        return { tag: "success", data: input.data };
    }
    return { tag: "idle" };
};
