import { test } from 'node:test'
import assert from 'node:assert/strict'
import { complete, aiRoutes } from '../server/ai.mjs'
import express from 'express'
import { installApi } from '../server/services.mjs'
import { once } from 'node:events'
const ai = { provider: 'OpenAI', key: 'test-value', model: 'test-model' }

test('three providers send credentials only in headers and parse text and images', async (t) => {
  for (const [provider, host] of [
    ['OpenAI', 'api.openai.com'],
    ['OpenRouter', 'openrouter.ai'],
    ['Anthropic', 'api.anthropic.com'],
  ]) {
    const anthropic = provider === 'Anthropic'
    const mock = t.mock.method(globalThis, 'fetch', async (url, options) => {
      assert.equal(new URL(url).hostname, host)
      assert.equal(options.redirect, 'error')
      assert.ok(!options.body.includes(ai.key))
      assert.ok(options.body.includes('aGVsbG8='))
      assert.equal(
        options.headers[anthropic ? 'x-api-key' : 'Authorization'],
        (anthropic ? '' : 'Bearer ') + ai.key,
      )
      return Response.json(
        anthropic
          ? { content: [{ type: 'text', text: 'answer' }] }
          : { choices: [{ message: { content: 'answer' } }] },
      )
    })
    assert.equal(
      await complete(
        { ...ai, provider },
        'test',
        [{ role: 'user', content: 'test' }],
        'data:image/jpeg;base64,aGVsbG8=',
      ),
      'answer',
    )
    mock.mock.restore()
  }
})
test('AI errors redact upstream text and unknown providers and invalid geometry are rejected', async (t) => {
  const routes = {}
  aiRoutes(
    (name, schema, handle) => (routes[name] = { schema, handle }),
    async () => ({}),
  )
  const data = { ai, photo: 'data:image/jpeg;base64,YQ==' }
  assert.equal(
    routes.layout.schema.safeParse({ ...data, ai: { ...ai, provider: 'https://example.org' } }).success,
    false,
  )
  const mock = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('Upstream error includes ' + ai.key, { status: 401 }),
  )
  await assert.rejects(
    routes.layout.handle(data),
    (e) => !e.message.includes(ai.key) && e.message.includes('declined'),
  )
  mock.mock.mockImplementation(async () =>
    Response.json({ choices: [{ message: { content: '{"items":[{"type":"tree","x":4}]}' } }] }),
  )
  await assert.rejects(routes.layout.handle(data), /incomplete data/)
})
test('API rejects cross-site writes and requires login when Supabase is configured', async () => {
  const app = express()
  process.env.SUPABASE_URL = 'https://example.supabase.co'
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_example'
  installApi(app, false)
  const server = app.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const url = 'http://127.0.0.1:' + server.address().port + '/api/'
    const post = (headers) =>
      fetch(url + 'forecast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: '{}',
      })
    assert.equal((await post({ 'sec-fetch-site': 'cross-site' })).status, 403)
    assert.equal((await post({})).status, 401)
    assert.equal((await fetch(url + 'config')).headers.get('cache-control'), 'no-store')
  } finally {
    server.close()
  }
})
