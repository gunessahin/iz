import { describe, expect, it } from 'vitest'
import { countSuffix, fmtDuration, fmtRange, fmtTime, normalizeHeader, parseDateTime, parseDirection, parseDuration, parseRecordType, possessiveSuffix, sha256Hex } from './util'

describe('fmtRange', () => {
  it('aynı gün içindeki görüşme aralığını yazar', () => {
    expect(fmtRange('2026-12-01T09:00:00.000Z', 125)).toBe('01.12.2026 12:00:00 – 12:02:05')
  })
  it('gece yarısını geçen aralıkta bitişi tarihle yazar', () => {
    expect(fmtRange('2026-12-01T20:30:00.000Z', 3600)).toBe('01.12.2026 23:30:00 – 02.12.2026 00:30:00')
  })
  it('süresiz kayıtta yalnızca başlangıcı yazar', () => {
    expect(fmtRange('2026-12-01T09:00:00.000Z', 0)).toBe('01.12.2026 12:00:00')
  })
})

describe('fmtTime', () => {
  it('saati yazar', () => {
    expect(fmtTime('2026-12-01T21:30:00.000Z')).toBe('00:30:00')
  })
})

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
  it('dd:ss', () => expect(parseDuration('05:20')).toBe(320))
  it('boş', () => expect(parseDuration('')).toBe(0))
  it('binlik ayraçlı saniye', () => {
    expect(parseDuration('1.717')).toBe(1717)
    expect(parseDuration('1.717,00')).toBe(1717)
    expect(parseDuration('1,717.00')).toBe(1717)
  })
  it('ondalık ayraçlı saniye', () => {
    expect(parseDuration('582,00')).toBe(582)
    expect(parseDuration('582.00')).toBe(582)
  })
  it('birim yazılmış süre', () => {
    expect(parseDuration('582 sn')).toBe(582)
    expect(parseDuration('9 dk 42 sn')).toBe(582)
    expect(parseDuration('1 sa 5 dk 3 sn')).toBe(3903)
  })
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

describe('possessiveSuffix', () => {
  it('sayının okunuşuna göre ek verir', () => {
    expect(possessiveSuffix(517)).toBe("'sinin")
    expect(possessiveSuffix(201)).toBe("'inin")
    expect(possessiveSuffix(1866)).toBe("'sının")
    expect(possessiveSuffix(50)).toBe("'sinin")
    expect(possessiveSuffix(100)).toBe("'ünün")
    expect(possessiveSuffix(1)).toBe("'inin")
    expect(possessiveSuffix(2)).toBe("'sinin")
    expect(possessiveSuffix(3)).toBe("'ünün")
    expect(possessiveSuffix(10)).toBe("'unun")
    expect(possessiveSuffix(90)).toBe("'ının")
    expect(possessiveSuffix(1000)).toBe("'inin")
  })
})

describe('countSuffix', () => {
  it('yüzde ve adet eklerini sayının okunuşuna göre verir', () => {
    expect(countSuffix(18, 'poss')).toBe("'i")
    expect(countSuffix(16, 'poss')).toBe("'sı")
    expect(countSuffix(54, 'poss')).toBe("'ü")
    expect(countSuffix(50, 'poss')).toBe("'si")
    expect(countSuffix(9, 'acc')).toBe("'unu")
    expect(countSuffix(50, 'acc')).toBe("'sini")
    expect(countSuffix(100, 'acc')).toBe("'ünü")
  })
})
