import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { autoMap, normalizeTable } from './import'
import { parseBuffer } from './parseTable'

const opts = { timezone: 'UTC+3' as const, sourceLabel: 'test' }

function sample(name: string): ArrayBuffer {
  const buffer = fs.readFileSync(path.join(process.cwd(), 'public/samples', name))
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer
}

describe('örnek veri', () => {
  it('Excel dosyasını okur', async () => {
    const table = await parseBuffer(sample('ornek-veri.xlsx'), 'ornek-veri.xlsx', '')
    const out = normalizeTable(table, autoMap(table.headers), opts)
    expect(out.records).toHaveLength(380)
    expect(out.records[0].msisdn).toBe('05000002001')
    expect(out.records[0].durationSec).toBe(582)
  })

  it('şifreli Excel dosyasını parola ile okur', async () => {
    const table = await parseBuffer(sample('ornek-veri-sifreli.xlsx'), 'ornek-veri-sifreli.xlsx', '', { password: '1234' })
    const out = normalizeTable(table, autoMap(table.headers), opts)
    expect(out.records).toHaveLength(380)
  })
})
