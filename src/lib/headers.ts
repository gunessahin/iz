import type { ImportMapping } from '../types'
import { normalizeHeader } from './util'

/**
 * Operatör dosyalarında görülen başlık adları. Anahtar uzunluğu 3 veya daha
 * az olanlar yalnızca tam eşleşir; böylece "ip", "tip", "hat" gibi kısa
 * adlar başka sütunlarla karışmaz.
 */
export const HEADER_KEYS: Record<keyof ImportMapping, string[]> = {
  msisdn: ['hatno', 'msisdn', 'arayan', 'arayannumara', 'aparti', 'abone', 'aboneno', 'numara', 'telefon', 'anumar', 'hat'],
  counterpart: ['karsihat', 'karsitaraf', 'aranan', 'aranannumara', 'bparti', 'karsi', 'hedef', 'karsinumar', 'digernumara', 'bnumar'],
  date: ['tarih', 'islemtarihi', 'kayittarihi', 'date', 'zaman', 'tarihsaat', 'tarihzaman', 'baslangic'],
  time: ['saat', 'islemsaati', 'time'],
  duration: ['sure', 'konusmasuresi', 'duration', 'suresn', 'saniye', 'suresaniye', 'sureler'],
  direction: ['yon', 'yonu', 'cagriyonu', 'direction', 'moc', 'mtc', 'mocmtc'],
  type: ['tur', 'tip', 'cagritipi', 'type', 'islem', 'servis', 'iletisimturu', 'kayitturu'],
  cellId: ['cellid', 'cid', 'hucre', 'hucreid', 'bazid', 'bazistasyonu', 'baz', 'site', 'siteadi', 'lokasyon', 'cell'],
  lac: ['lac', 'locationarea', 'lacno'],
  imei: ['imei', 'cihaz', 'cihazid'],
  imsi: ['imsi', 'sim', 'simid'],
  ip: ['ip', 'ipadresi', 'ipv4'],
  port: ['port', 'portno']
}

const ORDER: Array<keyof ImportMapping> = [
  'counterpart', 'msisdn', 'date', 'time', 'duration', 'direction', 'type',
  'cellId', 'lac', 'imei', 'imsi', 'ip', 'port'
]

export function scoreHeader(header: string, target: keyof ImportMapping): number {
  const h = normalizeHeader(header)
  if (!h) return 0
  let best = 0
  for (const key of HEADER_KEYS[target]) {
    if (h === key) best = Math.max(best, 100)
    else if (key.length <= 4) continue
    else if (h.startsWith(key)) best = Math.max(best, 60)
    else if (h.includes(key)) best = Math.max(best, 30)
  }
  if (target === 'cellId' && ['hucre', 'hucreid', 'cellid', 'cid', 'cell'].includes(h)) best = Math.max(best, 120)
  if (target === 'msisdn' && h.includes('karsi')) best -= 50
  if (target === 'counterpart' && (h === 'hatno' || h === 'msisdn')) best -= 50
  if (target === 'date' && h.includes('saat') && !h.includes('tarih')) best -= 20
  return Math.max(0, best)
}

export function autoMap(headers: string[]): ImportMapping {
  const map = {} as ImportMapping
  const used = new Set<number>()
  for (const target of ORDER) {
    let bestIdx = -1
    let bestScore = 0
    headers.forEach((h, i) => {
      if (used.has(i)) return
      const s = scoreHeader(h, target)
      if (s > bestScore) {
        bestScore = s
        bestIdx = i
      }
    })
    if (bestIdx >= 0 && bestScore > 0) {
      map[target] = headers[bestIdx]
      used.add(bestIdx)
    } else {
      map[target] = ''
    }
  }
  return map
}

export interface HeaderRowScore {
  mapped: number
  valid: boolean
  map: ImportMapping
}

export function scoreHeaderRow(row: string[]): HeaderRowScore {
  const headers = row.map((cell, i) => (cell || '').trim() || `Sütun ${i + 1}`)
  const map = autoMap(headers)
  const mapped = Object.values(map).filter(Boolean).length
  const hasDate = Boolean(map.date || map.time)
  const hasParty = Boolean(map.msisdn || map.counterpart)
  return { mapped, valid: mapped >= 3 && hasDate && hasParty, map }
}

/**
 * İlk 60 satır içinde en çok alan eşleşen satırı başlık kabul eder. Operatör
 * dosyalarındaki "ARAMA NO", "TARİH ARALIĞI" gibi ön bilgi satırları böylece
 * atlanır. Geçerli başlık bulunamazsa ilk dolu satır döner.
 */
export function detectHeaderRow(rows: string[][], maxScan = 60): number {
  let bestIdx = -1
  let bestScore = -1
  const limit = Math.min(rows.length, maxScan)
  for (let i = 0; i < limit; i++) {
    const row = rows[i]
    if (!row || !row.some((cell) => cell && cell.trim())) continue
    const { mapped, valid } = scoreHeaderRow(row)
    const score = valid ? mapped + 10 : mapped
    if (score > bestScore) {
      bestScore = score
      bestIdx = i
    }
  }
  if (bestIdx >= 0) return bestIdx
  return rows.findIndex((row) => row.some((cell) => cell && cell.trim()))
}
