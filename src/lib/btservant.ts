import type { LangCode } from './types'

export interface AskOptions {
  key: string
  relayUrl: string
  userId: string
  message: string
  lang: LangCode
  signal?: AbortSignal
  onStatus?: (message: string) => void
}

type StreamEvent =
  | { type: 'status'; message?: string }
  | { type: 'progress'; text?: string }
  | { type: 'complete'; response?: { responses?: string[] } }
  | { type: 'error'; error?: string }

export class KeyNeeded extends Error {}

/** Longest silence tolerated before giving up. */
const IDLE_MS = 120_000

/** Accepts https addresses, and http only on this computer. Returns null if unusable. */
export function relayBase(address: string): string | null {
  try {
    const url = new URL(address)
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return null
    return url.href.replace(/\/+$/, '')
  } catch {
    return null
  }
}

/** Turns raw stream chunks into the JSON payloads of "data:" frames. */
export function createSseParser(onEvent: (event: StreamEvent) => void) {
  let buffer = ''
  const frame = (block: string) => {
    const data = block
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).replace(/^ /, ''))
      .join('\n')
    if (!data) return
    let event: StreamEvent
    try {
      event = JSON.parse(data) as StreamEvent
    } catch {
      return
    }
    onEvent(event)
  }
  return {
    push(chunk: string) {
      buffer = (buffer + chunk).replace(/\r\n/g, '\n')
      let end: number
      while ((end = buffer.indexOf('\n\n')) >= 0) {
        frame(buffer.slice(0, end))
        buffer = buffer.slice(end + 2)
      }
    },
    end() {
      if (buffer.trim()) frame(buffer)
      buffer = ''
    },
  }
}

function errorFor(status: number): Error {
  if (status === 401 || status === 403)
    return new KeyNeeded('BT Servant did not accept the key. Check it in Settings.')
  if (status === 429) return new Error('BT Servant is busy. Wait a moment and try again.')
  if (status === 413) return new Error('This passage is too long to send. Choose fewer verses.')
  if (status >= 500) return new Error('BT Servant is not available right now. Try again shortly.')
  return new Error(`BT Servant answered with an error (${status}).`)
}

// BT Servant works on one request per user at a time, so requests wait their turn.
let queue: Promise<unknown> = Promise.resolve()

export function ask(options: AskOptions): Promise<string> {
  const run = queue.then(() => {
    options.signal?.throwIfAborted()
    return send(options)
  })
  queue = run.catch(() => undefined)
  return run
}

async function send({ key, relayUrl, userId, message, lang, signal, onStatus }: AskOptions) {
  if (!key) throw new KeyNeeded('Add your BT Servant key in Settings to use the finders.')
  const base = relayBase(relayUrl)
  if (!base) throw new Error('The relay address in Settings is not valid. It must start with https://')
  const idle = new AbortController()
  let timer = setTimeout(() => idle.abort(), IDLE_MS)
  const touch = () => {
    clearTimeout(timer)
    timer = setTimeout(() => idle.abort(), IDLE_MS)
  }
  const combined = signal ? AbortSignal.any([signal, idle.signal]) : idle.signal
  try {
    const res = await fetch(`${base}/api/v1/chat/stream`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: 'emmaus',
        user_id: userId,
        message_type: 'text',
        message,
        history: [],
        suppress_welcome: true,
        suppress_memory: true,
        response_language_hint: lang,
      }),
      signal: combined,
    })
    if (!res.ok || !res.body) throw errorFor(res.status)

    let reply: string | null = null
    let streamed = ''
    let failure: string | null = null
    const parser = createSseParser((event) => {
      if (event.type === 'status' && event.message) onStatus?.(event.message)
      else if (event.type === 'progress') streamed += event.text ?? ''
      else if (event.type === 'complete') reply = (event.response?.responses ?? []).join('\n\n')
      else if (event.type === 'error') failure = event.error || 'Unknown error'
    })
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    // Stop at the final event; the connection itself may linger or drop afterwards.
    while (reply === null && failure === null) {
      const { done, value } = await reader.read()
      if (done) break
      touch()
      parser.push(value)
    }
    parser.end()
    void reader.cancel().catch(() => undefined)
    if (failure) throw new Error(`BT Servant could not finish: ${failure}`)
    if (reply === null) throw new Error('The connection to BT Servant ended early. Try again.')
    const text = (reply as string).trim() || streamed.trim()
    if (!text) throw new Error('BT Servant sent an empty reply. Try again.')
    return text
  } catch (error) {
    if (signal?.aborted) throw signal.reason
    if (idle.signal.aborted) throw new Error('BT Servant took too long to answer. Try again.', { cause: error })
    if (error instanceof TypeError)
      throw new Error('BT Servant could not be reached. Check your internet connection.', { cause: error })
    throw error
  } finally {
    clearTimeout(timer)
  }
}
