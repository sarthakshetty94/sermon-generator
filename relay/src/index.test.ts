import { afterEach, describe, expect, it, vi } from 'vitest'
import relay from './index'

const env = { ALLOWED_ORIGINS: 'https://ok.example' }
const call = (path: string, init: RequestInit = {}, origin = 'https://ok.example') =>
  relay.fetch(new Request('https://relay' + path, { ...init, headers: { Origin: origin, ...init.headers } }), env)
const auth = { Authorization: 'Bearer test' }

afterEach(() => vi.unstubAllGlobals())

describe('relay', () => {
  it('answers preflight only for allowed origins and paths', async () => {
    const ok = await call('/api/v1/chat/stream', { method: 'OPTIONS' })
    expect(ok.status).toBe(204)
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://ok.example')
    expect((await call('/api/v1/chat', { method: 'OPTIONS' }, 'https://bad.example')).status).toBe(403)
    expect((await call('/api/v1/admin/api-keys', { method: 'OPTIONS' })).status).toBe(404)
  })
  it('refuses other methods, missing keys and large bodies', async () => {
    expect((await call('/api/v1/chat')).status).toBe(405)
    expect((await call('/api/v1/chat', { method: 'POST', body: '{}' })).status).toBe(401)
    const big = await call('/api/v1/chat', { method: 'POST', headers: auth, body: 'x'.repeat(512 * 1024 + 1) })
    expect(big.status).toBe(413)
  })
  it('forwards key and body and passes the stream back', async () => {
    const upstream = vi.fn().mockResolvedValue(
      new Response('data: 1\n\n', { headers: { 'Content-Type': 'text/event-stream', 'Set-Cookie': 'a=b' } }),
    )
    vi.stubGlobal('fetch', upstream)
    const res = await call('/api/v1/chat/stream', { method: 'POST', headers: auth, body: '{"a":1}' })
    expect(await res.text()).toBe('data: 1\n\n')
    expect(res.headers.get('Content-Type')).toBe('text/event-stream')
    expect(res.headers.get('Set-Cookie')).toBeNull()
    const [url, init] = upstream.mock.calls[0]
    expect(url).toBe('https://api.btservant.ai/api/v1/chat/stream')
    expect(init.headers.Authorization).toBe('Bearer test')
    expect(new TextDecoder().decode(init.body)).toBe('{"a":1}')
  })
})
