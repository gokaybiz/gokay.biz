import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { readVscoIndex } from "../netlify/utils/vscoIndex";
import { LiveFeedError, LiveFeedTransport } from "../server/services/liveFeedTransport";
import { createVscoService, resolveVscoUsername } from "../server/services/vsco";

const username = resolveVscoUsername(process.env.NUXT_PUBLIC_VSCO_USER, process.env.VSCO_USER);
const directory = fileURLToPath(new URL("../netlify/", import.meta.url));

try {
	// Use the raw service: an unavailable feed must never look like an empty one.
	const photos = await Effect.runPromise(
		createVscoService({ username }).getImages().pipe(Effect.provide(LiveFeedTransport.live)),
		{ signal: AbortSignal.timeout(60_000) },
	);
	const index = readVscoIndex({ username, photos });
	if (!index) throw new LiveFeedError({ message: "Invalid VSCO index", kind: "invalid-schema" });

	const temp = await mkdtemp(join(directory, ".vsco-"));
	try {
		const file = join(temp, "index.json");
		await writeFile(file, JSON.stringify(index, null, 2) + "\n");
		await rename(file, join(directory, "vsco-photos.json"));
	} finally {
		await rm(temp, { recursive: true, force: true }).catch(() => {
			console.warn("Could not remove the temporary VSCO sync directory.");
		});
	}
	console.log(`Synced ${index.photos.length} VSCO photos for ${username} to netlify/vsco-photos.json (URLs and dates only).`);
} catch (error) {
	const reason = error instanceof LiveFeedError
		? `${error.stage ?? "photo list"}: ${error.status ?? error.kind ?? "upstream error"}`
		: "check the connection and file permissions";
	console.error(`Could not sync the VSCO list (${reason}).`);
	process.exitCode = 1;
}
