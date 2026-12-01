import { loadSongs } from "./liveFeeds";

export interface LastfmConfig {
	readonly apiKey: string;
	readonly user: string;
}

export const createLastfmService = ({ apiKey, user }: LastfmConfig) => ({
	getListeningData: () => loadSongs(apiKey, user),
});
