import { LiveFeedError } from "./liveFeedTransport";

const userAgent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";

export const vscoApiHeaders = (username: string): Record<string, string> => ({
	Accept: "application/json, text/plain, */*",
	"Accept-Language": "en-US,en;q=0.9",
	"User-Agent": userAgent,
	Origin: "https://vsco.co",
	Referer: `https://vsco.co/${encodeURIComponent(username)}/gallery`,
	"X-Client-Platform": "web",
	"X-Client-Build": "1",
	"Sec-Fetch-Dest": "empty",
	"Sec-Fetch-Mode": "cors",
	"Sec-Fetch-Site": "same-origin",
});

export const vscoMediaHeaders: Record<string, string> = {
	Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
	"Accept-Language": "en-US,en;q=0.9",
	"User-Agent": userAgent,
	Referer: "https://vsco.co/",
	"Sec-Fetch-Dest": "image",
	"Sec-Fetch-Mode": "no-cors",
	"Sec-Fetch-Site": "same-site",
};

export const normalizeVscoMediaUrl = (value: string): string => {
	const input = value.trim();
	if (input.length === 0) throw new LiveFeedError({ message: "Invalid VSCO media URL" });
	const candidate = input.startsWith("//") ? `https:${input}` : /^[a-z][a-z\d+.-]*:/i.test(input) ? input : `https://${input}`;
	let url: URL;
	try {
		url = new URL(candidate);
	} catch {
		throw new LiveFeedError({ message: "Invalid VSCO media URL" });
	}
	if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname) {
		throw new LiveFeedError({ message: "Invalid VSCO media URL" });
	}
	return url.toString();
};
