import { loadPhotos } from "./liveFeeds";

export const resolveVscoUsername = (...candidates: Array<string | undefined | null>): string =>
	candidates.map((candidate) => candidate?.trim()).find((candidate) => candidate) ?? "gokaybiz";

export interface VscoConfig {
	readonly username: string;
}

export const createVscoService = ({ username }: VscoConfig) => {
	const siteIdCache: { value?: number } = {};
	return {
		getImages: () => loadPhotos(username, siteIdCache),
	};
};
