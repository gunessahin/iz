import { describe, expect, it } from 'vitest'
import {
  fmtDuration, normalizeHeader, parseDateTime, parseDirection, parseDuration, parseRecordType, sha256Hex
} from './util'

describe('parseDateTime', () => {
  it('DD.MM.YYYY + saat, UTC+3', () => {
    expect(parseDateTime('01.12.2026', '07:07:43', 'UTC+3').iso).toBe('2026-12-01T04:07:43.000Z')
  })
  it('DD.MM.YYYY + saat, UTC', () => {
    expect(parseDateTime('01.12.2026', '07:07:43', 'UTC').iso).toBe('2026-12-01T07:07:43.000Z')
  })
  it('birleşik tarih-saat', () => {
    expect(parseDateTime('2026-12-01 07:07:43', '', 'UTC+3').iso).toBe('2026-12-01T04:07:43.000Z')
  })
  it('iki haneli yıl', () => {
    expect(parseDateTime('1/12/26', '', 'UTC+3').iso).toBe('2026-11-30T21:00:00.000Z')
  })
  it('geçersiz tarih hata döndürür', () => {
    const r = parseDateTime('', '', 'UTC+3')
    expect(r.iso).toBe('')
    expect(r.error).toBeTruthy()
  })
})

describe('parseDuration', () => {
  it('saniye', () => expect(parseDuration('220')).toBe(220))
  it('ss:dd:ss', () => expect(parseDuration('00:05:20')).toBe(320))
  it('boş', () => expect(parseDuration('')).toBe(0))
})

describe('parseDirection / parseRecordType', () => {
  it('MO ve giden', () => {
    expect(parseDirection('MO')).toBe('MO')
    expect(parseDirection('Giden')).toBe('MO')
  })
  it('SMS-MO', () => expect(parseDirection('SMS-MO')).toBe('SMS-MO'))
  it('veri', () => expect(parseDirection('VERI')).toBe('DATA'))
  it('tür eşlemesi', () => {
    expect(parseRecordType('MO', 'SES')).toBe('VOICE')
    expect(parseRecordType('SMS-MO', 'SMS')).toBe('SMS')
    expect(parseRecordType('DATA', 'VERI')).toBe('DATA')
  })
})

describe('normalizeHeader', () => {
  it('Türkçe karakterleri sadeleştirir', () => {
    expect(normalizeHeader('Karşı Hat')).toBe('karsihat')
    expect(normalizeHeader('Süre (sn)')).toBe('suresn')
  })
})

describe('sha256Hex', () => {
  it('bilinen özet', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('fmtDuration', () => {
  it('biçimlendirir', () => {
    expect(fmtDuration(0)).toBe('0 sn')
    expect(fmtDuration(65)).toBe('1 dk 5 sn')
  })
})
