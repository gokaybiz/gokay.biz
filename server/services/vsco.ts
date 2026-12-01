import { loadPhotos } from "./liveFeeds";

export interface VscoConfig {
	readonly username: string;
}

export const createVscoService = ({ username }: VscoConfig) => {
	const siteIdCache: { value?: number } = {};
	return {
		getImages: () => loadPhotos(username, siteIdCache),
	};
};
