import test from 'node:test';
import assert from 'node:assert/strict';
import { chat, listModels } from './assistant-provider.mjs';

const input = (extra = {}) => ({ provider: 'openai', model: 'test-model', key: 'secret', messages: [{ role: 'user', content: 'hello' }], ...extra });
function stream(chunks) {
  let i = 0;
  return new ReadableStream({ pull(c) { if (i < chunks.length) c.enqueue(new TextEncoder().encode(chunks[i++])); else c.close(); } });
}
const completion = (...events) => new Response(stream([...events, 'data: [DONE]\n\n']));
async function collect(iterable) { const result = []; for await (const item of iterable) result.push(item); return result; }

test('streams text deltas and sends fixed OpenAI destination with Bearer key', async () => {
  let called;
  const out = await collect(chat(input(), { fetchImpl: async (url, options) => {
    called = { url, options };
    return completion('data: {"choices":[{"delta":{"content":"Hi "}}]}\n\n', 'data: {"choices":[{"delta":{"content":"there"},"finish_reason":"stop"}]}\n\n');
  } }));
  assert.deepEqual(out, [{ text: 'Hi ' }, { text: 'there' }]);
  assert.equal(called.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(called.options.headers.Authorization, 'Bearer secret');
  assert.equal(called.options.redirect, 'error');
  assert.equal(called.options.body.includes('hello'), true);
});

test('search is one isolated Firecrawl request and yields safe sources before text', async () => {
  const calls = [];
  const out = await collect(chat(input({ search: { query: 'only this', key: 'search-secret' } }), { fetchImpl: async (url, opts) => {
    calls.push({ url, opts });
    if (url.includes('firecrawl')) return new Response(JSON.stringify({ data: [
      { title: 'Result', url: 'https://example.test/a', description: 'snippet' },
      { title: 'Bad', url: 'javascript:alert(1)' },
    ] }));
    return completion('data: {"choices":[{"delta":{"content":"answer"},"finish_reason":"stop"}]}\n\n');
  } }));
  assert.deepEqual(out[0], { sources: [{ title: 'Result', url: 'https://example.test/a' }] });
  assert.deepEqual(out[1], { text: 'answer' });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://api.firecrawl.dev/v2/search');
  assert.equal(calls[0].opts.body, JSON.stringify({ query: 'only this', limit: 5 }));
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer search-secret');
  assert.equal(calls[0].opts.body.includes('hello'), false);
  assert.equal(calls[1].opts.headers.Authorization, 'Bearer secret');
});

test('attachments are only encoded into final user message and entry prompt is constrained', async () => {
  let body;
  const payload = input({ messages: [{ role: 'assistant', content: 'prior' }, { role: 'user', content: 'question' }],
    attachments: [{ name: 'note.txt', type: 'text/plain', data: 'plain data' }, { name: 'x.png', type: 'image/png', data: 'aGVsbG8=' }],
    entry: { collection: 'posts', fields: [{ path: 'body', label: 'Body', type: 'markdown', value: '**draft**' }] } });
  await collect(chat(payload, { fetchImpl: async (_url, opts) => { body = JSON.parse(opts.body); return completion('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\n'); } }));
  assert.equal(body.messages[1].content, 'prior');
  assert.equal(body.messages[2].content[1].text.includes('plain data'), true);
  assert.equal(body.messages[2].content[2].image_url.url, 'data:image/png;base64,aGVsbG8=');
  assert.match(body.messages[0].content, /```changes/);
});

test('provider destinations are fixed, localhost keyless, and custom local port is parent supplied', async () => {
  for (const [provider, expected, key] of [
    ['ollama', 'http://127.0.0.1:11434/v1/chat/completions', undefined],
    ['local', 'http://127.0.0.1:4567/v1/chat/completions', 'optional'],
    ['openrouter', 'https://openrouter.ai/api/v1/chat/completions', 'secret'],
    ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'secret'],
    ['anthropic', 'https://api.anthropic.com/v1/chat/completions', 'secret'],
    ['mistral', 'https://api.mistral.ai/openai/v1/chat/completions', 'secret'],
    ['deepseek', 'https://api.deepseek.com/chat/completions', 'secret'],
  ]) {
    let got;
    const p = input({ provider, ...(key ? { key } : {}) });
    await collect(chat(p, { localPort: 4567, fetchImpl: async (url, opts) => { got = { url, opts }; return completion('data: {"choices":[{"delta":{"content":"x"},"finish_reason":"stop"}]}\n\n'); } }));
    assert.equal(got.url, expected);
    assert.equal(got.opts.headers.Authorization, key && provider !== 'ollama' ? `Bearer ${key}` : undefined);
  }
});

test('model discovery stays local and accepts only a startup port', async () => {
  const calls = [];
  const options = { localPort: 4321, signal: new AbortController().signal, fetchImpl: async (url, opts) => {
    calls.push({ url, opts });
    return Response.json({ data: [{ id: 'my-model' }, { id: 'my-model' }, { id: 8 }] });
  } };
  const out = await collect(listModels({ provider: 'local', localPort: 123, key: 'local-token' }, options));
  assert.deepEqual(out, [{ models: ['my-model'] }]);
  assert.equal(calls[0].url, 'http://127.0.0.1:4321/v1/models');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer local-token');
  assert.equal(calls[0].opts.redirect, 'error');
  await assert.rejects(collect(listModels({ provider: 'openai' }, options)));
  assert.equal(calls.length, 1);
});

test('handles split UTF-8/SSE framing and rejects malformed, failed, and incomplete streams', async () => {
  const encoded = new TextEncoder().encode('data: {"choices":[{"delta":{"content":"café"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  const split = new ReadableStream({ start(c) { for (const byte of encoded) c.enqueue(Uint8Array.of(byte)); c.close(); } });
  assert.deepEqual(await collect(chat(input(), { fetchImpl: async () => new Response(split) })), [{ text: 'café' }]);
  await assert.rejects(collect(chat(input(), { fetchImpl: async () => new Response(stream(['data: {bad}\n\n'])) })), /Assistant request failed/);
  await assert.rejects(collect(chat(input(), { fetchImpl: async () => new Response(stream(['data: {"choices":[{"delta":{"content":"x"},"finish_reason":"stop"}]}\n\n'])) })), /Assistant request failed/);
  await assert.rejects(collect(chat(input(), { fetchImpl: async () => new Response('oops', { status: 500 }) })), /Assistant request failed/);
  await assert.rejects(collect(chat(input(), { fetchImpl: async () => completion('data: {"choices":[{"delta":{"content":"partial"},"finish_reason":"length"}]}\n\n') })), /cut the response short/);
});

test('cancellation aborts fetch and returns only a fixed cancellation error', async () => {
  const controller = new AbortController(); let observedSignal;
  const promise = collect(chat(input(), { signal: controller.signal, fetchImpl: (_url, opts) => {
    observedSignal = opts.signal;
    return new Promise((_resolve, reject) => opts.signal.addEventListener('abort', () => reject(new Error('secret details')), { once: true }));
  } }));
  setTimeout(() => controller.abort(), 5);
  await assert.rejects(promise, error => error.message === 'Assistant request cancelled.');
  assert.equal(observedSignal.aborted, true);
});

test('validates bounded requests and sanitizes provider exceptions', async () => {
  await assert.rejects(collect(chat(input({ provider: 'https://evil.test' }), { fetchImpl: async () => assert.fail() })), /Invalid assistant request/);
  await assert.rejects(collect(chat(input({ messages: [{ role: 'user', content: 'x'.repeat(12_001) }] }), { fetchImpl: async () => assert.fail() })), /Invalid assistant request/);
  await assert.rejects(collect(chat(input(), { fetchImpl: async () => { throw new Error('key leaked'); } })), error => error.message === 'Assistant request failed. Check the provider settings and try again.');
});
