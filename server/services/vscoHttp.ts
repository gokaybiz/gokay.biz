import { LiveFeedError } from "./liveFeedTransport";

// VSCO Android 508 (build 3036858). Keep the request profile distinct from a
// desktop browser: Cloudflare rejects mismatched browser metadata on /api/*.
const ANDROID_CLIENT_BUILD = "3036858";
const ANDROID_CLIENT_PLATFORM = "android";
const ANDROID_CLIENT_LOCALE = "en-US";
const ANDROID_USER_AGENT =
	"com.vsco.cam/3036858-508 Dalvik/2.1.0 (Linux; U; Android 15; Pixel 9 Build/AP4A.250205.002)";

export const vscoConnectionProfile = "android" as const;

export const vscoApiHeaders = (_username: string): Record<string, string> => ({
	Accept: "application/json",
	"Accept-Language": ANDROID_CLIENT_LOCALE,
	"User-Agent": ANDROID_USER_AGENT,
	"x-client-build": ANDROID_CLIENT_BUILD,
	"x-client-platform": ANDROID_CLIENT_PLATFORM,
	"x-client-locale": ANDROID_CLIENT_LOCALE,
});

export const vscoMediaHeaders: Record<string, string> = {
	Accept: "*/*",
	"Accept-Language": ANDROID_CLIENT_LOCALE,
	"User-Agent": ANDROID_USER_AGENT,
	"x-client-build": ANDROID_CLIENT_BUILD,
	"x-client-platform": ANDROID_CLIENT_PLATFORM,
	"x-client-locale": ANDROID_CLIENT_LOCALE,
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
