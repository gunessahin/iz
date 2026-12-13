import { describe, expect, it } from 'vitest'
import { pageText } from './pdf'

const item = (str: string, x: number, y: number) => ({ str, transform: [1, 0, 0, 1, x, y] })

interface Row {
  tip: string
  caller: string
  callee: string
  date: string
  duration: string
  y: number
  /** Numaralar tarihten kaç punto aşağı/yukarı yazılmış. */
  offset?: number
}

const HEADER = 'TİP\tARAYAN\tARANAN\tYÖNLENDİRME\tTARİH/SAAT\tSÜRE'

function hatPdf(rows: Row[]) {
  const items = [
    item('ARAMA DEĞERİ:', 60, 780),
    item('MSISDN', 122, 780),
    item('5009999999', 122, 774),
    item('SORGULANAN TARİH ARALIĞI', 60, 768),
    item('17/09/2023 00:00:00 - 17/09/2025 23:59:59', 122, 768),
    item('TESPİT EDİLEN KAYIT SAYISI', 60, 762),
    item('1916', 122, 762),
    item('TİP', 83, 700),
    item('ARAYAN', 217, 700),
    item('ARANAN', 357, 700),
    item('YÖNLENDİRME', 416, 700),
    item('TARİH/SAAT', 469, 700),
    item('SÜRE', 515, 700)
  ]
  for (const row of rows) {
    items.push(item(row.tip, 84, row.y), item(row.date, 466, row.y), item(row.duration, 518, row.y))
    const numberY = row.y - (row.offset ?? 0)
    items.push(item(row.caller, 211, numberY), item(row.callee, 348, numberY))
  }
  return items
}

describe('pageText', () => {
  it('sütunları başlığa göre kurar, üst bilgi satırlarından sütun açmaz', () => {
    const text = pageText({
      items: hatPdf([
        { tip: '14', caller: '5001234567', callee: '901234567890', date: '17/09/2023 08:34:49', duration: '37', y: 694 },
        { tip: '16', caller: '5001234567', callee: '901234567890', date: '17/09/2023 16:28:19', duration: '53', y: 686 }
      ])
    })
    const lines = text.split('\n')
    const header = lines.indexOf(HEADER)
    expect(header).toBeGreaterThan(0)
    expect(lines[header + 1]).toBe('14\t5001234567\t901234567890\t\t17/09/2023 08:34:49\t37')
    const meta = lines.filter((line) => line.includes('5009999999'))
    expect(meta).toHaveLength(1)
    expect(meta[0].split('\t')).toHaveLength(1)
  })

  it('numarası tarihten ayrı yazılmış satırı tek kayda birleştirir', () => {
    const text = pageText({
      items: hatPdf([
        { tip: '14', caller: '5001234567', callee: '901234567890', date: '17/09/2023 08:34:49', duration: '37', y: 694 },
        { tip: '16', caller: '5001234567', callee: '901234567890', date: '17/09/2023 16:28:19', duration: '53', y: 686, offset: 3 },
        { tip: '14', caller: '5001234567', callee: '901234567890', date: '17/09/2023 18:03:41', duration: '38', y: 678 }
      ])
    })
    const lines = text.split('\n').filter((line) => line.startsWith('16'))
    expect(lines).toEqual(['16\t5001234567\t901234567890\t\t17/09/2023 16:28:19\t53'])
  })

  it('numarası tarihten yukarı yazılmış satırı da birleştirir', () => {
    const text = pageText({
      items: hatPdf([
        { tip: '14', caller: '5001234567', callee: '901234567890', date: '17/09/2023 08:34:49', duration: '37', y: 694 },
        { tip: '16', caller: '5001234567', callee: '901234567890', date: '17/09/2023 16:28:19', duration: '53', y: 686, offset: -3 },
        { tip: '14', caller: '5001234567', callee: '901234567890', date: '17/09/2023 18:03:41', duration: '38', y: 678 }
      ])
    })
    const lines = text.split('\n').filter((line) => line.startsWith('16'))
    expect(lines).toEqual(['16\t5001234567\t901234567890\t\t17/09/2023 16:28:19\t53'])
  })
})

describe('pageText — birleşik kayıtlar', () => {
  it('aynı hizada yazılmış iki kaydı iki satıra ayırır', () => {
    const text = pageText({
      items: hatPdf([
        { tip: '14', caller: '5001234567', callee: '055512345678', date: '07/10/2023 12:15:12', duration: '20', y: 600 },
        { tip: '14', caller: '5001234567', callee: '055598765432', date: '07/10/2023 12:15:13', duration: '21', y: 598.4 }
      ])
    })
    const lines = text.split('\n').filter((line) => line.includes('5001234567'))
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('055512345678')
    expect(lines[1]).toContain('055598765432')
  })
})

describe('pageText — aynı hizada tekrar eden kayıt', () => {
  it('aynı y ve aynı içerikli iki satırı iki kayıt olarak verir', () => {
    const text = pageText({
      items: hatPdf([
        { tip: '14', caller: '5001234567', callee: '055512345678', date: '07/10/2023 12:15:12', duration: '20', y: 600 },
        { tip: '14', caller: '5001234567', callee: '055512345678', date: '07/10/2023 12:15:12', duration: '20', y: 600 }
      ])
    })
    expect(text.split('\n').filter((line) => line.includes('5001234567'))).toHaveLength(2)
  })
})
