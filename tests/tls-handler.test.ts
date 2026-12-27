import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { getGlobalDispatcher, MockAgent } from "undici";
import { tlsRequest } from "../server/services/utils/tlsHandler";

test("explicit dispatcher takes precedence over the HTTP/1.1 opt-out", async () => {
	const dispatcher = new MockAgent();
	dispatcher.disableNetConnect();
	dispatcher.get("http://dispatcher.test").intercept({ path: "/" }).reply(200, "mocked");
	try {
		const response = await tlsRequest("http://dispatcher.test/", { dispatcher }, { useH2: false });
		assert.equal(response.statusCode, 200);
		assert.equal(await response.body.text(), "mocked");
	} finally {
		await dispatcher.close();
	}
});

test("the HTTP/1.1 opt-out uses a separate pool and leaves the global dispatcher intact", async () => {
	const server = createServer((_request, response) => response.end("default-agent"));
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	assert.ok(address && typeof address !== "string");
	const url = `http://127.0.0.1:${address.port}/`;
	const dispatcher = getGlobalDispatcher();
	let connections = 0;
	const onConnect = () => { connections++; };
	dispatcher.on("connect", onConnect);
	try {
		const optOut = await tlsRequest(url, {}, { useH2: false });
		assert.equal(await optOut.body.text(), "default-agent");
		assert.equal(connections, 0);
		assert.equal(getGlobalDispatcher(), dispatcher);
		const ordinary = await tlsRequest(url);
		assert.equal(await ordinary.body.text(), "default-agent");
		assert.equal(connections, 1);
	} finally {
		dispatcher.off("connect", onConnect);
		await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
});
