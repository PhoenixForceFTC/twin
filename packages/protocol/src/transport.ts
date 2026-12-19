import { MAX_REPLY } from './wire.ts'

// Loopback only. Never follow a redirect with the launch credential.
export function localTransport(token: string, port = 10100) {
  if (!/^[0-9a-f]{64}$/.test(token))
    throw Error('Enter the 64-character token from the Link terminal')
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid Link port')
  return async (body: string, timeout = 3000, limit = MAX_REPLY) => {
    const response = await fetch(`http://127.0.0.1:${port}/link`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body,
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(timeout),
    })
    const reader = response.body?.getReader()
    if (!reader) throw Error('Empty Link response')
    const bytes = new Uint8Array(limit)
    let size = 0
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      if (size + chunk.value.length > limit) {
        await reader.cancel()
        throw Error('Oversized Link response')
      }
      bytes.set(chunk.value, size)
      size += chunk.value.length
    }
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size))
    if (!response.ok) throw Error(`Link ${response.status} · ${text.slice(0, 256)}`)
    return text
  }
}
