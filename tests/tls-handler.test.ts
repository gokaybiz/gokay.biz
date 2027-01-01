import assert from "node:assert/strict";
import { createServer } from "node:http";
import { brotliCompressSync, deflateSync, gzipSync, zstdCompressSync } from "node:zlib";
import { test } from "node:test";
import { getGlobalDispatcher, MockAgent } from "undici";
import { tlsRequest } from "../server/services/utils/tlsHandler";

test("success responses with supported content encodings are decoded", async () => {
	const payload = JSON.stringify({ message: "hello", count: 2 });
	const decodedLength = Buffer.byteLength(payload);
	const cases = [
		{ path: "/gzip", encoding: "gzip", compress: (body: Buffer) => gzipSync(body) },
		{ path: "/deflate", encoding: "deflate", compress: (body: Buffer) => deflateSync(body) },
		{ path: "/br", encoding: "br", compress: (body: Buffer) => brotliCompressSync(body) },
		{ path: "/zstd", encoding: "zstd", compress: (body: Buffer) => zstdCompressSync(body) },
		{ path: "/stacked", encoding: "gzip, br", compress: (body: Buffer) => brotliCompressSync(gzipSync(body)) },
	];
	const server = createServer((request, response) => {
		const encoded = cases.find(({ path }) => path === request.url);
		if (encoded) {
			const { encoding, compress } = encoded;
			const compressed = compress(Buffer.from(payload));
			response.writeHead(200, {
				"content-type": "application/json",
				"content-encoding": encoding,
				"content-length": compressed.byteLength,
			});
			response.end(compressed);
			return;
		}
		response.writeHead(200, {
			"content-type": "application/json",
			"content-length": decodedLength,
		});
		response.end(payload);
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	assert.ok(address && typeof address !== "string");
	const baseUrl = `http://127.0.0.1:${address.port}`;
	try {
		const plain = await tlsRequest(`${baseUrl}/plain`);
		assert.deepEqual(await plain.body.json(), { message: "hello", count: 2 });
		assert.equal(plain.headers["content-length"], String(decodedLength));
		assert.equal(plain.headers["content-encoding"], undefined);

		for (const { path, encoding } of cases) {
			const compressed = await tlsRequest(`${baseUrl}${path}`);
			assert.deepEqual(await compressed.body.json(), { message: "hello", count: 2 }, encoding);
			assert.equal(compressed.headers["content-encoding"], undefined, encoding);
			assert.equal(compressed.headers["content-length"], undefined, encoding);
		}
	} finally {
		await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
	}
});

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
