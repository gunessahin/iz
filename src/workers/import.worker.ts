/// <reference lib="webworker" />
import { parseBuffer } from '../lib/parseTable'

const ctx = self as unknown as DedicatedWorkerGlobalScope

ctx.onmessage = async (
  e: MessageEvent<{ id: string; buffer: ArrayBuffer; name: string; type: string; password?: string }>
) => {
  const { id, buffer, name, type, password } = e.data
  try {
    const table = await parseBuffer(buffer, name, type, { password })
    ctx.postMessage({ id, ok: true, table })
  } catch (err) {
    ctx.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Dosya okunamadı.'
    })
  }
}
