export type Direction = 'MO' | 'MT' | 'SMS-MO' | 'SMS-MT' | 'DATA' | 'UNKNOWN'
export type RecordType = 'VOICE' | 'SMS' | 'DATA' | 'OTHER'

export interface CommunicationRecord {
  id: string
  msisdn: string
  counterpart: string
  direction: Direction
  type: RecordType
  start: string
  durationSec: number
  cellId: string
  lac: string
  mcc: string
  mnc: string
  imei: string
  imsi: string
  ip: string
  port: string
  roaming: boolean
  sourceRow: number
  sourceFile?: string
  /** Dosyadaki ham "Tip" kodu (ör. 14, 26). */
  tipCode?: string
}

export interface CellSite {
  cgi: string
  mcc: string
  mnc: string
  lac: string
  cid: string
  lat: number
  lon: number
  azimuth?: number
  name?: string
}

export interface CgnatRecord {
  id: string
  at: string
  publicIp: string
  port: string
  privateIp: string
  subscriber: string
}

export interface CgnatMatch {
  recordId: string
  cgnatId: string
  deltaSec: number
  privateIp: string
  subscriber: string
}

export interface ExpertProfile {
  fullName: string
  sicilNo: string
  title: string
  field: string
  institution: string
}

export interface CaseInfo {
  court: string
  fileNo: string
  plaintiff: string
  plaintiffRep: string
  defendant: string
  defendantRep: string
  caseDate: string
  caseSubject: string
  assignmentDate: string
  deadline: string
  reportDate: string
  assignmentSubject: string
  material: string
}

export interface EvidenceMeta {
  id: string
  name: string
  size: number
  sha256: string
  importedAt: string
  kind: string
  /** Dosyanın kendi bildirdiği kayıt sayısı (varsa). */
  declaredCount?: number
  /** Dosyadan okunabilen veri satırı sayısı. */
  parsedRows?: number
  /** Okunamayan satırlar; nedenleriyle birlikte. */
  skippedRows?: SkippedRow[]
  /** PDF sayfa bazında okuma sayıları. */
  pageStats?: PageStat[]
  /** Metinde bulunan veri satırı sayısı. */
  textRows?: number
  /** PDF'ten okunan ham metin (sayfa işaretli); yeniden yüklemede de indirilebilir. */
  rawText?: string
}

export interface ParsedTable {
  headers: string[]
  rows: string[][]
  fileName: string
  sheetName: string
  /** Dosyanın kendi bildirdiği kayıt sayısı (ör. PDF'teki "tespit edilen kayıt sayısı"). */
  declaredCount?: number
  /** PDF/OCR'den okunan ham metin (yalnızca PDF için). */
  rawText?: string
  /** PDF sayfa bazında okuma sayıları. */
  pageStats?: PageStat[]
  /** Metinde bulunan veri satırı sayısı (tabloya aktarılanla karşılaştırmak için). */
  textRows?: number
  /** İki satıra bölünmüş kayıtların birleştirilme sayısı. */
  mergedRows?: number
}

export interface ImportMapping {
  msisdn: string
  counterpart: string
  date: string
  time: string
  duration: string
  direction: string
  type: string
  cellId: string
  lac: string
  imei: string
  imsi: string
  ip: string
  port: string
}

export interface ImportOptions {
  timezone: 'UTC' | 'UTC+3'
  sourceLabel: string
}

export interface PageStat {
  page: number
  lines: number
  withDate: number
  withTime: number
  /** Veri satırı gibi görünen satır sayısı (tarih + saat, bilgi satırı değil). */
  dataLines: number
  /** Bir satırda iki tarih/saat olan (ayrılamamış birleşik) satır sayısı. */
  doubleLines: number
  /** Sayfadaki ilk ve son veri satırının tarih/saat metni. */
  first: string
  last: string
}

export interface SkippedRow {
  /** Tablodaki satır numarası (başlık 1. satır). */
  row: number
  reason: string
  /** Satırın okunabilen içeriği; dosyada bulmayı kolaylaştırır. */
  preview: string
  /** Satırın kesilmemiş ham içeriği (hücreler " · " ile ayrılmış). */
  raw?: string
}

export interface ImportResult {
  records: CommunicationRecord[]
  issues: string[]
  skippedRows: SkippedRow[]
}

export type ReportTemplate = 'ceza' | 'hukuk' | 'idare' | 'icra' | 'mutalaa'

export interface ReportCustomSection {
  id: string
  title: string
  body: string
}

export interface ReportPreset {
  id: string
  name: string
  template: ReportTemplate
  sections: ReportCustomSection[]
  createdAt: string
  updatedAt: string
}

export interface TransferProjectEntry {
  name: string
  snapshot: ProjectSnapshot
}

export interface TransferPayload {
  projects: TransferProjectEntry[]
  presets: ReportPreset[]
}

export interface AuditEntry {
  seq: number
  at: string
  action: string
  detail: string
  prevHash: string
  hash: string
}

export interface ProjectSnapshot {
  version: number
  operators?: Record<string, string>
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  cells: CellSite[]
  cgnat: CgnatRecord[]
  customSections: ReportCustomSection[]
  evidence: EvidenceMeta[]
  audit: AuditEntry[]
  savedAt: string
}
