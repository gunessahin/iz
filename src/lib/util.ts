export async function sha256Hex(input: ArrayBuffer | string): Promise<string> {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${timeZone}|${JSON.stringify(options)}`
  const known = formatters.get(key)
  if (known) return known
  const created = new Intl.DateTimeFormat('tr-TR', { timeZone, ...options })
  formatters.set(key, created)
  return created
}

export function fmtDateTime(iso: string, timeZone = 'Europe/Istanbul'): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return formatter(timeZone, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).format(d)
}

export function fmtDate(iso: string, timeZone = 'Europe/Istanbul'): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return formatter(timeZone, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
}

export function fmtTime(iso: string, timeZone = 'Europe/Istanbul'): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return formatter(timeZone, { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d)
}

export function fmtRange(iso: string, durationSec: number, timeZone = 'Europe/Istanbul'): string {
  const start = fmtDateTime(iso, timeZone)
  if (!iso || !(durationSec > 0)) return start
  const endIso = new Date(new Date(iso).getTime() + durationSec * 1000).toISOString()
  const sameDay = fmtDate(iso, timeZone) === fmtDate(endIso, timeZone)
  return `${start} – ${sameDay ? fmtTime(endIso, timeZone) : fmtDateTime(endIso, timeZone)}`
}

const numberFormatter = new Intl.NumberFormat('tr-TR')

export function fmtNumber(n: number): string {
  return numberFormatter.format(n)
}

export function fmtDuration(sec: number): string {
  if (!sec) return '0 sn'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  const parts: string[] = []
  if (h) parts.push(`${h} sa`)
  if (m) parts.push(`${m} dk`)
  if (s || parts.length === 0) parts.push(`${s} sn`)
  return parts.join(' ')
}

export function normalizeHeader(h: string): string {
  return h
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '')
}

/** "1.717" (binlik) ile "1,7" (ondalık) ayrımını yapar. */
function parseDecimal(raw: string): number {
  const v = raw.trim()
  const hasComma = v.includes(',')
  const hasDot = v.includes('.')
  if (hasComma && hasDot) {
    const decimalSep = v.lastIndexOf(',') > v.lastIndexOf('.') ? ',' : '.'
    const thousandsSep = decimalSep === ',' ? '.' : ','
    return Number(v.split(thousandsSep).join('').replace(decimalSep, '.'))
  }
  if (hasComma || hasDot) {
    const sep = hasComma ? ',' : '.'
    const parts = v.split(sep)
    const thousands = parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3)
    return Number(thousands ? parts.join('') : parts.join('.'))
  }
  return Number(v)
}

const UNIT_SECONDS: Array<[RegExp, number]> = [
  [/^(sa|saat|h)$/, 3600],
  [/^(dk|dakika|dak|min|m)$/, 60],
  [/^(sn|saniye|san|sec|s)$/, 1]
]

export function parseDuration(raw: string): number {
  const v = (raw || '').trim()
  if (!v) return 0
  const clock = v.match(/^(\d{1,3}):(\d{1,2})(?::(\d{1,2}))?([.,]\d+)?$/)
  if (clock) {
    const hours = Number(clock[1])
    const minutes = Number(clock[2])
    const seconds = clock[3] === undefined ? 0 : Number(clock[3])
    const fraction = clock[4] ? Number(clock[4].replace(',', '.')) : 0
    const base = clock[3] === undefined ? hours * 60 + minutes : hours * 3600 + minutes * 60 + seconds
    return Math.round(base + fraction)
  }
  const units = [...v.matchAll(/(\d+(?:[.,]\d+)?)\s*(saat|sa|h|dakika|dak|dk|min|m|saniye|san|sn|sec|s)(?![a-zçğıöşü])/gi)]
  if (units.length) {
    let total = 0
    for (const match of units) {
      const amount = parseDecimal(match[1])
      const unit = match[2].toLowerCase()
      total += amount * (UNIT_SECONDS.find(([pattern]) => pattern.test(unit))?.[1] ?? 1)
    }
    return Math.round(total)
  }
  if (/^\d[\d.,]*$/.test(v)) {
    const value = parseDecimal(v)
    return Number.isFinite(value) ? Math.round(value) : 0
  }
  return 0
}

export function normalizeMsisdn(raw: string): string {
  let digits = (raw || '').replace(/[^\d]/g, '')
  if (!digits) return ''
  if (digits.startsWith('0090')) digits = digits.slice(4)
  else if (digits.startsWith('90') && digits.length >= 12) digits = digits.slice(2)
  if (digits.length === 10) return '0' + digits
  if (digits.length === 11 && digits.startsWith('0')) return digits
  if (digits.length > 10) {
    const last = digits.slice(-10)
    return last.startsWith('0') ? last : '0' + last
  }
  return digits
}

type Direction = import('../types').Direction
type RecordType = import('../types').RecordType

interface OperatorCode {
  type: RecordType
  direction: Direction
}

const UNKNOWN: OperatorCode = { type: 'OTHER', direction: 'UNKNOWN' }

/**
 * Operatör "Tip" kodları (bilirkişinin verdiği operatör sözlüğü).
 * Yön bilgisi yalnızca sözlükte açıkça belirtilen kodlar için atanır.
 */
const OPERATOR_CODES: Record<string, OperatorCode> = {
  '01': { type: 'VOICE', direction: 'MO' },
  '02': { type: 'VOICE', direction: 'MT' },
  // Telefon
  '10': { type: 'VOICE', direction: 'UNKNOWN' },
  '30': { type: 'VOICE', direction: 'UNKNOWN' },
  // Ödemeli arama
  '11': { type: 'VOICE', direction: 'UNKNOWN' },
  // Konuş gönder
  '12': { type: 'VOICE', direction: 'UNKNOWN' },
  '32': { type: 'SMS', direction: 'UNKNOWN' },
  // 4.5G / VoWiFi ses ve video arama (MO) / aranma (MT)
  '14': { type: 'VOICE', direction: 'MO' },
  '16': { type: 'VOICE', direction: 'MO' },
  '17': { type: 'VOICE', direction: 'MO' },
  '18': { type: 'VOICE', direction: 'MT' },
  '19': { type: 'VOICE', direction: 'MT' },
  '20': { type: 'VOICE', direction: 'MT' },
  '21': { type: 'VOICE', direction: 'MT' },
  // Video arama
  '23': { type: 'VOICE', direction: 'UNKNOWN' },
  '33': { type: 'VOICE', direction: 'UNKNOWN' },
  // Video gönder
  '24': { type: 'SMS', direction: 'UNKNOWN' },
  '34': { type: 'SMS', direction: 'UNKNOWN' },
  // Uluslararası dolaşım
  '25': { type: 'VOICE', direction: 'UNKNOWN' },
  '35': { type: 'VOICE', direction: 'UNKNOWN' },
  // Yurt dışı SMS
  '26': { type: 'SMS', direction: 'SMS-MT' },
  '36': { type: 'SMS', direction: 'SMS-MO' },
  // Çağrı yönlendirme
  '40': { type: 'VOICE', direction: 'UNKNOWN' },
  '41': { type: 'VOICE', direction: 'UNKNOWN' },
  '43': { type: 'VOICE', direction: 'UNKNOWN' },
  // Rumara servisi
  '46': { type: 'OTHER', direction: 'UNKNOWN' },
  '56': { type: 'OTHER', direction: 'UNKNOWN' },
  // MMS
  '50': { type: 'SMS', direction: 'UNKNOWN' },
  '51': { type: 'SMS', direction: 'UNKNOWN' },
  '52': { type: 'SMS', direction: 'UNKNOWN' },
  '53': { type: 'SMS', direction: 'UNKNOWN' },
  '54': { type: 'SMS', direction: 'UNKNOWN' },
  '55': { type: 'SMS', direction: 'UNKNOWN' },
  // SMS ve uygulama mesajları
  '31': { type: 'SMS', direction: 'SMS-MO' },
  '80': { type: 'SMS', direction: 'UNKNOWN' },
  '90': { type: 'SMS', direction: 'UNKNOWN' },
  '81': { type: 'SMS', direction: 'UNKNOWN' },
  '86': { type: 'SMS', direction: 'UNKNOWN' },
  '95': { type: 'SMS', direction: 'UNKNOWN' },
  '96': { type: 'SMS', direction: 'UNKNOWN' },
  '120': { type: 'SMS', direction: 'UNKNOWN' },
  '136': { type: 'SMS', direction: 'UNKNOWN' },
  '138': { type: 'SMS', direction: 'UNKNOWN' },
  // Uygulama hizmetleri
  '91': { type: 'OTHER', direction: 'UNKNOWN' },
  '92': { type: 'VOICE', direction: 'UNKNOWN' },
  '100': { type: 'OTHER', direction: 'UNKNOWN' },
  '110': { type: 'VOICE', direction: 'UNKNOWN' }
}

const OPERATOR_TEXT: Record<string, OperatorCode> = {
  moc: { type: 'VOICE', direction: 'MO' },
  mtc: { type: 'VOICE', direction: 'MT' },
  mo: { type: 'VOICE', direction: 'MO' },
  mt: { type: 'VOICE', direction: 'MT' },
  smsmo: { type: 'SMS', direction: 'SMS-MO' },
  smsmt: { type: 'SMS', direction: 'SMS-MT' },
  ses: { type: 'VOICE', direction: 'UNKNOWN' },
  arama: { type: 'VOICE', direction: 'UNKNOWN' },
  sms: { type: 'SMS', direction: 'UNKNOWN' },
  mms: { type: 'SMS', direction: 'UNKNOWN' },
  mesaj: { type: 'SMS', direction: 'UNKNOWN' },
  gprs: { type: 'DATA', direction: 'DATA' },
  data: { type: 'DATA', direction: 'DATA' },
  wap: { type: 'DATA', direction: 'DATA' },
  veri: { type: 'DATA', direction: 'DATA' }
}

export function classifyOperatorCode(raw: string): OperatorCode | null {
  const v = normalizeHeader(raw)
  if (!v) return null
  if (/^\d{1,3}$/.test(v)) {
    const code = v.length === 1 ? '0' + v : v
    return OPERATOR_CODES[code] ?? OPERATOR_CODES[v] ?? null
  }
  return OPERATOR_TEXT[v] ?? null
}

export function parseDirection(raw: string): Direction {
  const v = normalizeHeader(raw)
  if (!v) return 'UNKNOWN'
  const code = classifyOperatorCode(raw)
  if (code) return code.direction
  if (v.includes('giden') || v.includes('outgoing')) return 'MO'
  if (v.includes('gelen') || v.includes('incoming')) return 'MT'
  return UNKNOWN.direction
}

export function parseRecordType(direction: string, rawType: string): RecordType {
  const fromType = classifyOperatorCode(rawType)
  if (fromType) return fromType.type
  const fromDirection = classifyOperatorCode(direction)
  if (fromDirection) return fromDirection.type
  const d = normalizeHeader(direction)
  const t = normalizeHeader(rawType)
  if (d.startsWith('sms') || t.includes('sms') || t.includes('mesaj')) return 'SMS'
  if (d === 'data' || t.includes('veri') || t.includes('data') || t.includes('gprs') || t.includes('internet')) return 'DATA'
  if (
    t.includes('ses') || t.includes('arama') || t.includes('voice') ||
    d === 'mo' || d === 'mt' || d.includes('gelen') || d.includes('giden')
  ) return 'VOICE'
  return 'OTHER'
}

const MONTHS: Record<string, number> = {
  ocak: 1, subat: 2, mart: 3, nisan: 4, mayis: 5, haziran: 6,
  temmuz: 7, agustos: 8, eylul: 9, ekim: 10, kasim: 11, aralik: 12
}

/** Yerel duvar saatini, verilen saat diliminin o günkü UTC karşılığına çevirir. */
function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string
): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second)
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  })
  const offsetAt = (value: number): number => {
    const parts = formatter.formatToParts(new Date(value))
    const get = (type: string) => Number(parts.find((part) => part.type === type)?.value || 0)
    return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - value
  }
  let utc = guess - offsetAt(guess)
  utc = guess - offsetAt(utc)
  return utc
}

export function parseDateTime(
  dateRaw: string,
  timeRaw: string,
  timezone: 'UTC' | 'UTC+3'
): { iso: string; error?: string } {
  const dRaw = (dateRaw || '').trim()
  const tRaw = (timeRaw || '').trim()
  if (!dRaw && !tRaw) return { iso: '', error: 'Tarih ve saat boş.' }

  let y = 0, mo = 0, da = 0, hh = 0, mi = 0, ss = 0
  const dtMatch = dRaw.match(/^(\d{1,4})[.\/-](\d{1,2})[.\/-](\d{1,4})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/)
  if (dtMatch) {
    const a = Number(dtMatch[1])
    const b = Number(dtMatch[2])
    const c = Number(dtMatch[3])
    if (dtMatch[1].length === 4) { y = a; mo = b; da = c } else { da = a; mo = b; y = c < 100 ? c + 2000 : c }
    if (dtMatch[4]) { hh = Number(dtMatch[4]); mi = Number(dtMatch[5]); ss = Number(dtMatch[6] || 0) }
  } else {
    const t = normalizeHeader(dRaw).match(/^(\d{1,2})?([a-z]+)(\d{4})$/)
    if (t && MONTHS[t[2]]) {
      da = Number(t[1] || 1); mo = MONTHS[t[2]]; y = Number(t[3])
    } else if (/^\d+(\.\d+)?$/.test(dRaw)) {
      // Excel seri tarihi; ondalık kısım gün içi saati taşır.
      const serial = Number(dRaw)
      if (serial > 20000 && serial < 80000) {
        const whole = Math.floor(serial)
        const fraction = serial - whole
        const ms = Math.round((whole - 25569) * 86400 * 1000)
        const d = new Date(ms)
        y = d.getUTCFullYear(); mo = d.getUTCMonth() + 1; da = d.getUTCDate()
        const totalSeconds = Math.round(fraction * 86400)
        hh = Math.floor(totalSeconds / 3600)
        mi = Math.floor((totalSeconds % 3600) / 60)
        ss = totalSeconds % 60
      }
    }
  }

  if (tRaw) {
    const tm = tRaw.match(/^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/)
    if (tm) {
      hh = Number(tm[1]); mi = Number(tm[2]); ss = Number(tm[3] || 0)
    } else if (/^0?\.\d+$/.test(tRaw)) {
      const totalSeconds = Math.round(Number(tRaw) * 86400)
      hh = Math.floor(totalSeconds / 3600)
      mi = Math.floor((totalSeconds % 3600) / 60)
      ss = totalSeconds % 60
    }
  }

  if (!y || !mo || !da) return { iso: '', error: `Tarih çözümlenemedi: "${dRaw}"` }
  if (mo < 1 || mo > 12 || da < 1 || da > 31 || hh > 23 || mi > 59 || ss > 59) {
    return { iso: '', error: `Geçersiz tarih/saat: "${dRaw} ${tRaw}"` }
  }

  const utcMs = timezone === 'UTC+3'
    ? zonedTimeToUtc(y, mo, da, hh, mi, ss, 'Europe/Istanbul')
    : Date.UTC(y, mo - 1, da, hh, mi, ss)
  return { iso: new Date(utcMs).toISOString() }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function newId(): string {
  const c = globalThis.crypto as Crypto | undefined
  if (c && typeof c.randomUUID === "function") return c.randomUUID()
  return "id-" + Math.random().toString(36).slice(2) + "-" + Date.now().toString(36)
}

const ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz']
const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan']
const VOWELS = 'aeıioöuü'

/** Sayının okunuşundaki son sözcük ("517" → "yedi", "1000" → "bin"). */
function lastNumberWord(value: number): string {
  const ones = value % 10
  if (ones) return ONES[ones]
  const tens = value % 100
  if (tens) return TENS[tens / 10]
  if (value % 1000 >= 100) return 'yüz'
  if (value > 0 && value % 1000 === 0) return value % 1_000_000 === 0 ? 'milyon' : 'bin'
  return 'sıfır'
}

/**
 * Sayıdan sonra gelen iyelik eki: "517'sinin", "201'inin", "1.866'sının".
 * Ek, sayının okunuşundaki son sözcüğün ünlüsüne göre seçilir.
 */
export type SuffixKind = 'poss' | 'acc'

const SUFFIX_FORMS: Record<SuffixKind, Record<string, string>> = {
  poss: { a: 'ı', ı: 'ı', e: 'i', i: 'i', o: 'u', u: 'u', ö: 'ü', ü: 'ü' },
  acc: { a: 'ını', ı: 'ını', e: 'ini', i: 'ini', o: 'unu', u: 'unu', ö: 'ünü', ü: 'ünü' }
}

/** Sayıdan sonra gelen iyelik ("%18'i") veya belirtme ("%9'unu") eki. */
export function countSuffix(value: number, kind: SuffixKind): string {
  const word = lastNumberWord(Math.abs(Math.trunc(value)))
  const vowel = [...word].reverse().find((char) => VOWELS.includes(char)) || 'i'
  const buffer = VOWELS.includes(word[word.length - 1]) ? 's' : ''
  return `'${buffer}${SUFFIX_FORMS[kind][vowel]}`
}

export function possessiveSuffix(value: number): string {
  const word = lastNumberWord(Math.abs(Math.trunc(value)))
  const vowel = [...word].reverse().find((char) => VOWELS.includes(char)) || 'i'
  const harmony = vowel === 'a' || vowel === 'ı' ? 'ının' : vowel === 'e' || vowel === 'i' ? 'inin' : vowel === 'o' || vowel === 'u' ? 'unun' : 'ünün'
  const buffer = VOWELS.includes(word[word.length - 1]) ? 's' : ''
  return `'${buffer}${harmony}`
}
