import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import XLSX from 'xlsx'
import officecrypto from 'officecrypto-tool'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

export const FIXTURE_DIR = path.join(os.tmpdir(), 'iz-test-verisi')
export const XLSX_NAME = 'test-verisi.xlsx'
export const ENCRYPTED_NAME = 'test-verisi-sifreli.xlsx'
export const PDF_NAME = 'test-verisi.pdf'
export const DUPLICATES_NAME = 'test-verisi-mukerrer.xlsx'
export const PASSWORD = '1234'

export const ROW_COUNT = 380
export const PRIMARY = '05000002001'
export const TOP = '05000003001'

const CALLEES = [
  [TOP, 120],
  ['05000003002', 80],
  ['05000003003', 60],
  ['05000003004', 40],
  ['05000003005', 30],
  ['05000004001', 20],
  ['05000004002', 15],
  ['05000004003', 15]
]

function rng(seed) {
  let state = seed
  return () => {
    state |= 0
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pad = (value) => String(value).padStart(2, '0')

function spreadCallees() {
  const list = []
  for (const [number, count] of CALLEES) for (let i = 0; i < count; i++) list.push(number)
  return list.slice(0, ROW_COUNT)
}

/** 17.09.2023 – 17.09.2025 aralığında, ilk satır sabit, gece aramaları ilk 5 numarada. */
export function buildRows() {
  const random = rng(20260917)
  const callees = spreadCallees()
  const start = Date.UTC(2023, 8, 17, 5, 34, 49)
  const span = Date.UTC(2025, 8, 17, 19, 33, 24) - start
  const topFive = new Set(CALLEES.slice(0, 5).map(([number]) => number))
  const rows = []
  for (let i = 0; i < ROW_COUNT; i++) {
    const callee = callees[i % callees.length]
    const sms = i % 9 === 8
    const night = topFive.has(callee) && i % 7 === 3
    let at = start + Math.floor((span * (i + 0.5)) / ROW_COUNT)
    const day = new Date(at)
    // Gece görüşmeleri yalnızca ilk 5 numarada; diğerleri 09:00–21:59 arasında.
    day.setUTCHours(night ? 1 + (i % 4) : 9 + (i % 13), (i * 7) % 60, (i * 13) % 60, 0)
    at = day.getTime()
    const date = new Date(at)
    const stamp =
      `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()} ` +
      `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
    const duration = i === 0 ? 582 : sms ? 0 : 5 + Math.floor(random() * 1500)
    rows.push({
      sira: i + 1,
      tip: sms ? 90 : 14,
      arayan: PRIMARY,
      aranan: callee,
      stamp,
      duration
    })
  }
  return rows
}

function aoa() {
  const rows = buildRows()
  const out = [
    ['ARAMA NO :', Number(PRIMARY)],
    ['TARİH ARALIĞI :', '17/09/2023', '17/09/2025'],
    [],
    ['Sıra', 'Tip', 'Arayan', 'Aranan', 'Tarih-zaman', 'Süre']
  ]
  for (const row of rows) out.push([row.sira, row.tip, Number(row.arayan), Number(row.aranan), row.stamp, row.duration])
  out.push(['TİP kolonunda 10 ve 30 telefon, 80 ve 90 SMS kayıtlarını göstermektedir.'])
  return out
}

/** 12 mükerrer grup (her biri iki kez) ve üç normal satır; rapor eşiği 10 grubu aşar. */
function duplicatesAoa() {
  const rows = []
  for (let i = 0; i < 12; i++) {
    const row = [
      rows.length + 1,
      14,
      Number(PRIMARY),
      Number(`05559000${String(i + 1).padStart(3, '0')}`),
      `${pad(i + 1)}/12/2026 09:${pad(i)}:00`,
      60
    ]
    rows.push(row, [...row])
  }
  rows.push([rows.length + 1, 14, Number(PRIMARY), 5551112233, '05/12/2026 10:00:00', 45])
  rows.push([rows.length + 1, 14, Number(PRIMARY), 5551112244, '06/12/2026 11:00:00', 30])
  rows.push([rows.length + 1, 14, Number(PRIMARY), 5551112255, '07/12/2026 12:00:00', 15])
  const out = [
    ['ARAMA NO :', Number(PRIMARY)],
    ['TARİH ARALIĞI :', '01/12/2026', '09/12/2026'],
    [],
    ['Sıra', 'Tip', 'Arayan', 'Aranan', 'Tarih-zaman', 'Süre']
  ]
  for (const row of rows) out.push(row)
  out.push(['TİP kolonunda 10 ve 30 telefon, 80 ve 90 SMS kayıtlarını göstermektedir.'])
  return out
}

function writeXlsx(file, password) {
  const workbook = XLSX.utils.book_new()
  const sheet = XLSX.utils.aoa_to_sheet(aoa())
  XLSX.utils.book_append_sheet(workbook, sheet, 'Kayitlar')
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' })
  const data = password ? Buffer.from(officecrypto.encrypt(buffer, { password })) : buffer
  fs.writeFileSync(file, data)
}

async function writePdf(file) {
  const rows = buildRows().slice(0, 3)
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([595, 842])
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const text = (value, x, y, size = 8) =>
    page.drawText(value, { x, y, size, font, color: rgb(0, 0, 0) })

  text('ARAMA DEGERI:', 60, 800)
  text('MSISDN', 140, 800)
  text('ARAMA KRITERI:', 60, 790)
  text(PRIMARY, 140, 790)
  text('SORGULANAN TARIH ARALIGI', 60, 780)
  text('17/09/2023 00:00:00 - 17/09/2025 23:59:59', 200, 780)
  text('TESPIT EDILEN KAYIT SAYISI', 60, 770)
  text(String(rows.length), 200, 770)

  const columns = [
    ['TIP', 83],
    ['ARAYAN', 217],
    ['ARANAN', 357],
    ['YONLENDIRME', 416],
    ['TARIH/SAAT', 469],
    ['SURE', 515]
  ]
  for (const [label, x] of columns) text(label, x, 700)

  rows.forEach((row, index) => {
    const y = 686 - index * 13
    text(String(row.tip), 84, y, 7)
    text(row.arayan, 211, y, 7)
    text(row.aranan, 348, y, 7)
    text(row.stamp, 433, y, 7)
    text(String(row.duration), 533, y, 7)
  })

  const legend = [
    'TIP kolonunda 10 ve 30 telefon, 80 ve 90 SMS, 25 ve 35 uluslararasi dolasim, 40 yonlendirme,',
    '11 odemeli arama, 23 - 33 video arama, 12 Konus gonder arama, 24-34 videogonder kayitlarini',
    'gostermektedir. TIP kolonunda 50-55 MMS, 138 alfanumerik SMS kayitlaridir.'
  ]
  legend.forEach((line, index) => text(line, 40, 600 - index * 10, 7))
  text('Sayfa 1', 280, 40, 7)
  fs.writeFileSync(file, await pdf.save())
}

export async function ensureFixtures() {
  fs.mkdirSync(FIXTURE_DIR, { recursive: true })
  const xlsx = path.join(FIXTURE_DIR, XLSX_NAME)
  const encrypted = path.join(FIXTURE_DIR, ENCRYPTED_NAME)
  const pdf = path.join(FIXTURE_DIR, PDF_NAME)
  const duplicates = path.join(FIXTURE_DIR, DUPLICATES_NAME)
  writeXlsx(xlsx)
  writeXlsx(encrypted, PASSWORD)
  await writePdf(pdf)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(duplicatesAoa()), 'Kayitlar')
  fs.writeFileSync(duplicates, XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }))
  return { dir: FIXTURE_DIR, xlsx, encrypted, pdf, duplicates }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = await ensureFixtures()
  console.log(files)
}
