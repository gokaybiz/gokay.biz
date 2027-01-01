import { Effect } from "effect";
import { setHeader, type H3Event } from "h3";
import { LiveFeedTransport } from "./liveFeedTransport";

/** Stop upstream work when the client goes away, not when its GET body ends. */
export async function runNitroFeed<A>(
	event: H3Event,
	present: (unavailable: () => void) => Effect.Effect<A, never, LiveFeedTransport>,
) {
	const { res } = event.node;
	if (res.destroyed) return;
	const controller = new AbortController();
	const cancel = () => controller.abort();
	res.once("close", cancel);
	try {
		const program = present(() => setHeader(event, "X-Feed-Status", "unavailable"));
		return await Effect.runPromise(program.pipe(Effect.provide(LiveFeedTransport.live)), { signal: controller.signal });
	} catch (error) {
		if (!controller.signal.aborted) throw error;
	} finally {
		res.off("close", cancel);
	}
}
