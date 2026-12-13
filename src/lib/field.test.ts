// @vitest-environment node
import fs from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { autoMap, normalizeTable } from './import'
import { parseBuffer } from './parseTable'
import { PASSWORD, ensureFixtures } from '../../scripts/fixtures.mjs'

const opts = { timezone: 'UTC+3' as const, sourceLabel: 'test' }

let files: { xlsx: string; encrypted: string; pdf: string }

beforeAll(async () => {
  files = await ensureFixtures()
})

function buffer(file: string): ArrayBuffer {
  const data = fs.readFileSync(file)
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
}

describe('üretilen test verisi', () => {
  it('Excel dosyasını okur', async () => {
    const table = await parseBuffer(buffer(files.xlsx), 'test-verisi.xlsx', '')
    const out = normalizeTable(table, autoMap(table.headers), opts)
    expect(out.records).toHaveLength(380)
    expect(out.records[0].msisdn).toBe('05000002001')
    expect(out.records[0].durationSec).toBe(582)
  })

  it('şifreli Excel dosyasını parola ile okur', async () => {
    const table = await parseBuffer(buffer(files.encrypted), 'test-verisi-sifreli.xlsx', '', { password: PASSWORD })
    const out = normalizeTable(table, autoMap(table.headers), opts)
    expect(out.records).toHaveLength(380)
  })
})
