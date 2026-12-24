// Emmaus relay: lets the browser app reach BT Servant, which sends no CORS headers.
// It forwards the caller's own key and body, stores nothing and logs nothing.

interface Env {
  ALLOWED_ORIGINS: string
}

const UPSTREAM = 'https://api.btservant.ai'
const PATHS = new Set(['/api/v1/chat', '/api/v1/chat/stream'])
const MAX_BODY = 512 * 1024

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Expose-Headers': 'Retry-After',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

/** Reads the body, giving up as soon as it passes the cap. */
async function readCapped(request: Request): Promise<Uint8Array | null> {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) return null
  if (!request.body) return new Uint8Array()
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = request.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BODY) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin') ?? ''
    const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
    if (!origin || !allowed.includes(origin)) {
      return Response.json({ error: 'Origin not allowed' }, { status: 403 })
    }
    const cors = corsHeaders(origin)
    const fail = (status: number, error: string) =>
      Response.json({ error }, { status, headers: cors })

    const { pathname } = new URL(request.url)
    if (!PATHS.has(pathname)) return fail(404, 'Not found')
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'POST') return fail(405, 'Method not allowed')

    const authorization = request.headers.get('Authorization')
    if (!authorization) return fail(401, 'Missing BT Servant key')
    const body = await readCapped(request)
    if (!body) return fail(413, 'Request too large')

    let upstream: Response
    try {
      upstream = await fetch(UPSTREAM + pathname, {
        method: 'POST',
        headers: { Authorization: authorization, 'Content-Type': 'application/json' },
        body: body as BodyInit,
        signal: request.signal,
      })
    } catch {
      return fail(502, 'BT Servant could not be reached')
    }
    const headers = new Headers(cors)
    headers.set('Content-Type', upstream.headers.get('Content-Type') ?? 'application/json')
    headers.set('Cache-Control', 'no-store')
    const retry = upstream.headers.get('Retry-After')
    if (retry) headers.set('Retry-After', retry)
    return new Response(upstream.body, { status: upstream.status, headers })
  },
}
