import { useRef, useState } from 'react'
import type { CaseInfo, EvidenceMeta, ExpertProfile, CommunicationRecord, SkippedRow, PageStat } from '../types'
import { autoMap, normalizeTable, parseFile } from '../lib/import'
import { extractPdf, ocrImage } from '../lib/pdf'
import { isEncryptedFileError } from '../lib/parseTable'
import { parseTextTable } from '../lib/textTable'
import {
  downloadDuplicateList,
  downloadCoverLetter,
  downloadDetailReport,
  downloadSimpleReport,
  downloadAnonymizedReportBundle
} from '../lib/reportFiles'
import { MAX_TOP_COUNT, dedupeActive, fmtHour, type ReportCriteria } from '../lib/criteria'
import { duplicateRecordCount } from '../lib/group'
import { downloadBlob, fmtDateTime, fmtNumber, newId, sha256Hex } from '../lib/util'
import { Badge, Card, Field, Notice } from './ui'

interface Props {
  profile: ExpertProfile
  setProfile: (profile: ExpertProfile) => void
  caseInfo: CaseInfo
  setCaseInfo: (caseInfo: CaseInfo) => void
  records: CommunicationRecord[]
  evidence: EvidenceMeta[]
  timezone: 'UTC' | 'UTC+3'
  criteria: ReportCriteria
  setCriteria: (criteria: ReportCriteria) => void
  operators: Record<string, string>
  onImport: (records: CommunicationRecord[], meta: EvidenceMeta) => Promise<void> | void
  onRemoveEvidence: (evidenceId: string) => Promise<void> | void
  onOpenFindings: () => void
}

function kindOf(name: string): string {
  const ext = name.split('.').pop()?.toUpperCase() || 'DOSYA'
  return ['JPG', 'JPEG', 'PNG', 'WEBP', 'BMP'].includes(ext) ? 'GÖRSEL' : ext
}

export function SimpleFlow(props: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [imported, setImported] = useState<{
    name: string
    count: number
    warnings: string[]
    skipped: SkippedRow[]
    rawText?: string
    pages?: PageStat[]
  } | null>(null)
  const [passwordFile, setPasswordFile] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [reportBusy, setReportBusy] = useState(false)
  const [controlBusy, setControlBusy] = useState(false)
  const [controlError, setControlError] = useState('')
  const [controlDone, setControlDone] = useState('')
  const [reportDone, setReportDone] = useState('')
  const [reportError, setReportError] = useState('')
  const [detailBusy, setDetailBusy] = useState(false)
  const [detailDone, setDetailDone] = useState('')
  const [detailError, setDetailError] = useState('')
  const [coverBusy, setCoverBusy] = useState(false)
  const [coverDone, setCoverDone] = useState('')
  const [coverError, setCoverError] = useState('')
  const [anonBusy, setAnonBusy] = useState(false)
  const [anonDone, setAnonDone] = useState('')
  const [anonError, setAnonError] = useState('')

  const countByFile = props.records.reduce<Record<string, number>>((totals, record) => {
    const key = record.evidenceId || record.sourceFile || 'Dosya'
    totals[key] = (totals[key] || 0) + 1
    return totals
  }, {})
  const profileOk = Boolean(props.profile.fullName.trim())
  const ready = profileOk && props.records.length > 0

  async function processFile(file: File, pass?: string) {
    setBusy(true)
    setError('')
    setPasswordError('')
    setStatus('')
    setProgress(0)
    try {
      let table
      if (/\.pdf$/i.test(file.name) || file.type.includes('pdf')) {
        setStatus('PDF okunuyor…')
        const extracted = await extractPdf(file, setProgress)
        if (!extracted.text.trim()) {
          throw new Error('PDF içinden metin çıkarılamadı. Dosyayı Excel veya CSV olarak yükleyin.')
        }
        const parsed = parseTextTable(extracted.text, 'auto', file.name)
        table = {
          ...parsed,
          rawText: extracted.rawText,
          pageStats: extracted.pageStats,
          textRows: extracted.pageStats.reduce((sum, page) => sum + page.dataLines, 0),
          usedOcr: extracted.usedOcr
        }
      } else if (file.type.startsWith('image/')) {
        setStatus('Görsel okunuyor…')
        const extracted = await ocrImage(file, setProgress)
        if (!extracted.text.trim()) throw new Error('Görselden metin çıkarılamadı. Excel veya PDF deneyin.')
        const parsed = parseTextTable(extracted.text, 'auto', file.name)
        table = {
          ...parsed,
          rawText: extracted.rawText,
          pageStats: extracted.pageStats,
          textRows: extracted.pageStats.reduce((sum, page) => sum + page.dataLines, 0),
          usedOcr: true
        }
      } else {
        setStatus('Dosya okunuyor…')
        table = await parseFile(file, pass)
      }

      const evidenceId = newId()
      const result = normalizeTable(table, autoMap(table.headers), {
        timezone: props.timezone,
        sourceLabel: file.name,
        evidenceId
      })
      if (!result.records.length) {
        throw new Error(result.issues[0] || 'Dosyadan kayıt çıkarılamadı. Dosyayı kontrol edin.')
      }

      const sha256 = await sha256Hex(await file.arrayBuffer())
      const meta: EvidenceMeta = {
        id: evidenceId,
        name: file.name,
        size: file.size,
        sha256,
        importedAt: new Date().toISOString(),
        kind: kindOf(file.name),
        declaredCount: table.declaredCount,
        declaredRange: table.declaredRange,
        parsedRows: table.rows.length,
        skippedRows: result.skippedRows,
        pageStats: table.pageStats,
        textRows: table.textRows,
        rawText: table.rawText,
        usedOcr: table.usedOcr
      }
      await props.onImport(result.records, meta)
      const warnings: string[] = []
      const skipped = result.skippedRows || []
      const textRows = table.textRows
      if (table.declaredCount && table.declaredCount !== result.records.length) {
        warnings.push(
          `Dosya ${fmtNumber(table.declaredCount)} kayıt bildiriyor, ${fmtNumber(result.records.length)} kayıt okundu.`
        )
      }
      if (skipped.length) {
        warnings.push(`${fmtNumber(skipped.length)} satır okunamadı; nedeni aşağıdaki listede.`)
      }
      if (table.mergedRows) {
        warnings.push(
          `${fmtNumber(table.mergedRows)} kayıt iki satıra bölünmüştü (tarih ve numaralar ayrı satırlarda); birleştirildi.`
        )
      }
      if (table.usedOcr) {
        warnings.push('Metin OCR ile okundu; doğruluk taranmış belgenin kalitesine bağlıdır.')
      }
      if (textRows !== undefined && textRows > table.rows.length) {
        warnings.push(
          `Metinde ${fmtNumber(textRows)} veri satırı var, tabloya ${fmtNumber(table.rows.length)} satır aktarıldı; ` +
            `${fmtNumber(textRows - table.rows.length)} satır birleşmiş olabilir.`
        )
      }
      if (textRows !== undefined && table.declaredCount && table.declaredCount > textRows) {
        warnings.push(
          `Metinde ${fmtNumber(textRows)} veri satırı bulundu; dosya ${fmtNumber(table.declaredCount)} kayıt bildiriyor. ` +
            'Fark dosyanın kendi bildiriminden kaynaklanıyor; metinden okunamayan satır yok.'
        )
      }
      if (textRows === undefined && table.declaredCount && table.declaredCount > table.rows.length) {
        warnings.push(
          `Tabloda ${fmtNumber(table.rows.length)} veri satırı bulundu; ${fmtNumber(
            table.declaredCount - table.rows.length
          )} satır dosya metninden okunamadı (boş, bölünmüş ya da farklı sayfada olabilir).`
        )
      }
      const duplicates = duplicateRecordCount(result.records)
      if (duplicates > 0) {
        warnings.push(`${fmtNumber(duplicates)} satır birebir tekrar ediyor (aynı tarih, süre ve numaralar).`)
      }
      for (const page of table.pageStats || []) {
        if (!page.lines) {
          warnings.push(`Sayfa ${page.page}: metin okunamadı.`)
        } else if (page.doubleLines > 0) {
          warnings.push(
            `Sayfa ${page.page}: ${fmtNumber(page.doubleLines)} satırda iki tarih/saat var; kayıtlar ayrılamadı.`
          )
        } else if (page.withDate >= 3 && page.withTime < page.withDate / 2) {
          warnings.push(
            `Sayfa ${page.page}: ${fmtNumber(page.withDate)} tarihli satırın yalnızca ${fmtNumber(
              page.withTime
            )} tanesinde saat okundu.`
          )
        }
      }
      setImported({
        name: file.name,
        count: result.records.length,
        warnings,
        skipped,
        rawText: table.rawText,
        pages: table.pageStats
      })
      setPasswordFile(null)
      setPassword('')
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Dosya okunamadı.'
      if (isEncryptedFileError(message) && !pass) {
        setPasswordFile(file)
        setError(message)
      } else if (pass) {
        setPasswordError(message)
      } else {
        setError(message)
      }
    } finally {
      setBusy(false)
      setStatus('')
      setProgress(0)
    }
  }

  async function processFiles(files: File[]) {
    for (const file of files) await processFile(file)
  }

  async function openWithPassword() {
    if (!passwordFile) return
    if (!password.trim()) {
      setPasswordError('Dosya parolasını girin.')
      return
    }
    await processFile(passwordFile, password)
  }

  async function downloadReport() {
    setReportBusy(true)
    setReportError('')
    setReportDone('')
    try {
      await downloadSimpleReport({
        profile: props.profile,
        caseInfo: props.caseInfo,
        records: props.records,
        evidence: props.evidence,
        timezone: props.timezone,
        criteria: props.criteria,
        operators: props.operators
      })
      setReportDone('Rapor indirildi. Açıp gözden geçirin ve imzalayın.')
    } catch (e) {
      setReportError(e instanceof Error ? e.message : 'Rapor üretilemedi.')
    } finally {
      setReportBusy(false)
    }
  }

  async function downloadAnon() {
    setAnonBusy(true)
    setAnonError('')
    setAnonDone('')
    try {
      await downloadAnonymizedReportBundle({
        profile: props.profile,
        caseInfo: props.caseInfo,
        records: props.records,
        evidence: props.evidence,
        timezone: props.timezone,
        criteria: props.criteria,
        operators: props.operators
      })
      setAnonDone('Anonim rapor ve ekleri ZIP olarak indirildi. Kişi adları, numaralar ve dosya adları gizlendi.')
    } catch (e) {
      setAnonError(e instanceof Error ? e.message : 'Anonim rapor üretilemedi.')
    } finally {
      setAnonBusy(false)
    }
  }

  async function downloadCover() {
    setCoverBusy(true)
    setCoverError('')
    setCoverDone('')
    try {
      await downloadCoverLetter({ profile: props.profile, caseInfo: props.caseInfo, records: props.records })
      setCoverDone('Üstyazı indirildi. Mahkemeye sunacağınız yazıya ekleyebilirsiniz.')
    } catch (e) {
      setCoverError(e instanceof Error ? e.message : 'Üstyazı üretilemedi.')
    } finally {
      setCoverBusy(false)
    }
  }

  async function downloadControl() {
    setControlBusy(true)
    setControlError('')
    setControlDone('')
    try {
      await downloadDuplicateList({
        profile: props.profile,
        caseInfo: props.caseInfo,
        records: props.records,
        evidence: props.evidence,
        timezone: props.timezone,
        operators: props.operators
      })
      setControlDone(
        duplicateRecordCount(props.records) > 0
          ? 'Mükerrer kayıt listesi indirildi. Raporun EK-2’si olarak ekleyebilirsiniz.'
          : 'Mükerrer kayıt listesi indirildi. Tekrar eden satır bulunmadığı için bu liste kontrol amaçlıdır.'
      )
    } catch (e) {
      setControlError(e instanceof Error ? e.message : 'Mükerrer kayıt listesi üretilemedi.')
    } finally {
      setControlBusy(false)
    }
  }

  async function downloadDetail() {
    setDetailBusy(true)
    setDetailError('')
    setDetailDone('')
    try {
      await downloadDetailReport({
        profile: props.profile,
        caseInfo: props.caseInfo,
        records: props.records,
        evidence: props.evidence,
        timezone: props.timezone,
        criteria: props.criteria,
        operators: props.operators
      })
      setDetailDone('Ayrıntılı liste indirildi. Ana raporun eki olarak kullanabilirsiniz.')
    } catch (e) {
      setDetailError(e instanceof Error ? e.message : 'Ayrıntılı liste üretilemedi.')
    } finally {
      setDetailBusy(false)
    }
  }

  return (
    <div className="grid">
      <Notice kind="info">
        Sıra: <strong>bilgileri girin, dosyayı bırakın, ölçütleri seçin, raporu indirin.</strong> Verileriniz bu cihazdan çıkmaz.
      </Notice>

      <Card title="1. Bilirkişi" hint="Raporun sonunda imza bölümünde bu bilgiler yer alır.">
        <div className="grid cols-2">
          <Field label="Ad Soyad">
            <input className="input" placeholder="Ad Soyad" value={props.profile.fullName}
              onChange={(e) => props.setProfile({ ...props.profile, fullName: e.target.value })} />
          </Field>
          <Field label="Unvan">
            <input className="input" placeholder="Örn. Bilgisayar Mühendisi" value={props.profile.title}
              onChange={(e) => props.setProfile({ ...props.profile, title: e.target.value })} />
          </Field>
          <Field label="Sicil No">
            <input className="input" placeholder="Bilirkişi sicil numarası" value={props.profile.sicilNo}
              onChange={(e) => props.setProfile({ ...props.profile, sicilNo: e.target.value })} />
          </Field>
          <Field label="Ek alan">
            <input className="input" placeholder="Örn. Bilirkişi listesi / oda sicili" value={props.profile.field}
              onChange={(e) => props.setProfile({ ...props.profile, field: e.target.value })} />
          </Field>
        </div>
      </Card>

      <Card title="2. Dosya künyesi" hint="Raporun başında mahkeme adının altındaki künye bölümünde yer alır.">
        <div className="grid cols-2">
          <Field label="Mahkeme">
            <input className="input" placeholder="Örn. Ankara 5. Asliye Hukuk Mahkemesi" value={props.caseInfo.court}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, court: e.target.value })} />
          </Field>
          <Field label="Dosya No">
            <input className="input" placeholder="Örn. 2026/123" value={props.caseInfo.fileNo}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, fileNo: e.target.value })} />
          </Field>
          <Field label="Davacı">
            <input className="input" placeholder="Davacı" value={props.caseInfo.plaintiff}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, plaintiff: e.target.value })} />
          </Field>
          <Field label="Davacı Vekili">
            <input className="input" placeholder="Davacı vekili" value={props.caseInfo.plaintiffRep}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, plaintiffRep: e.target.value })} />
          </Field>
          <Field label="Davalı">
            <input className="input" placeholder="Davalı" value={props.caseInfo.defendant}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, defendant: e.target.value })} />
          </Field>
          <Field label="Davalı Vekili">
            <input className="input" placeholder="Davalı vekili" value={props.caseInfo.defendantRep}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, defendantRep: e.target.value })} />
          </Field>
          <Field label="Dava Tarihi">
            <input className="input" type="date" value={props.caseInfo.caseDate}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, caseDate: e.target.value })} />
          </Field>
          <Field label="Dava Konusu">
            <input className="input" placeholder="Dava konusu" value={props.caseInfo.caseSubject}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, caseSubject: e.target.value })} />
          </Field>
          <Field label="Görevlendirme Tarihi">
            <input className="input" type="date" value={props.caseInfo.assignmentDate}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, assignmentDate: e.target.value })} />
          </Field>
          <Field label="Verilen Süre">
            <input className="input" placeholder="Örn. 30 gün" value={props.caseInfo.deadline}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, deadline: e.target.value })} />
          </Field>
          <Field label="Rapor Tarihi">
            <input className="input" type="date" value={props.caseInfo.reportDate}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, reportDate: e.target.value })} />
          </Field>
        </div>
        <div className="grid" style={{ marginTop: 12 }}>
          <Field label="Görevlendirme konusu" help="Raporda 1. bölüm olarak yer alır.">
            <textarea className="input" rows={3} placeholder="Görevlendirme yazısındaki konu"
              value={props.caseInfo.assignmentSubject}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, assignmentSubject: e.target.value })} />
          </Field>
          <Field label="İnceleme materyali notu (varsa)" help="Dosyalar ve mühür bilgisi rapora kendiliğinden eklenir.">
            <textarea className="input" rows={2} placeholder="Örn. CD içindeki HTS kayıtları"
              value={props.caseInfo.material}
              onChange={(e) => props.setCaseInfo({ ...props.caseInfo, material: e.target.value })} />
          </Field>
        </div>
      </Card>

      <Card title="3. Dosyayı bırak" hint="Excel (.xlsx/.xls), CSV, PDF veya görsel. Birden fazla dosya bırakabilirsiniz; raporda her dosya ayrı bölüm olur.">
        <div
          className="file-drop simple-drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const files = [...(e.dataTransfer.files || [])]
            if (files.length) void processFiles(files)
          }}
        >
          <strong>Dosyayı buraya bırakın</strong>
          <div className="small">veya</div>
          <button className="btn btn-primary btn-lg" onClick={() => fileRef.current?.click()} disabled={busy}>
            Dosya seç
          </button>
          <div className="small">.xlsx · .xls · .csv · .pdf · görsel</div>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.xlsx,.xls,.pdf,image/*"
            multiple
            hidden
            onChange={(e) => {
              const files = [...(e.target.files || [])]
              e.currentTarget.value = ''
              if (files.length) void processFiles(files)
            }}
          />
        </div>

        {busy && (
          <div style={{ marginTop: 12 }}>
            <div className="small">{status || 'İşleniyor…'} %{Math.round(progress * 100)}</div>
            <div style={{ marginTop: 6, height: 6, background: '#e6ebf2', borderRadius: 999 }}>
              <div style={{ width: `${Math.max(4, Math.round(progress * 100))}%`, height: '100%', background: 'var(--navy-3)', borderRadius: 999 }} />
            </div>
          </div>
        )}

        {imported && (
          <div style={{ marginTop: 12 }}>
            <Notice kind="info">
              ✓ <strong>{imported.name}</strong> · {imported.count} kayıt alındı.
            </Notice>
            {imported.warnings.map((warning) => (
              <div key={warning} style={{ marginTop: 8 }}>
                <Notice kind="warn">{warning}</Notice>
              </div>
            ))}
            {imported.pages && imported.pages.length > 0 && (
              <details style={{ marginTop: 8 }}>
                <summary className="small" style={{ cursor: 'pointer' }}>
                  Sayfa bazında okuma ({fmtNumber(imported.pages.length)} sayfa)
                </summary>
                <div className="table-wrap" style={{ marginTop: 8 }}>
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Sayfa</th>
                        <th>Satır</th>
                        <th>Tarihli satır</th>
                        <th>Saatli satır</th>
                      </tr>
                    </thead>
                    <tbody>
                      {imported.pages.map((page) => (
                        <tr key={page.page}>
                          <td>{page.page}</td>
                          <td>{fmtNumber(page.lines)}</td>
                          <td>{fmtNumber(page.withDate)}</td>
                          <td className={page.withDate >= 3 && page.withTime < page.withDate / 2 ? 'cell-long' : ''}>
                            {fmtNumber(page.withTime)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="small" style={{ margin: '6px 0 0' }}>
                  Satır: sayfadan çıkan metin satırı. Tarihli/Saatli: içinde tarih (gg/aa/yyyy) ve saat (ss:dd)
                  bulunan satır sayısı. Saatli sayısı tarihli sayısının yarısından azsa o sayfada sütunlar kaymış
                  olabilir.
                </p>
              </details>
            )}
            {imported.rawText && (
              <div style={{ marginTop: 8 }}>
                <button
                  className="btn btn-sm"
                  onClick={() => downloadBlob(new Blob([imported.rawText || ''], { type: 'text/plain;charset=utf-8' }), `${imported.name.replace(/\.[^.]+$/, '')}-okunan-metin.txt`)}
                >
                  Dosyadan okunan ham metni indir (TXT)
                </button>
              </div>
            )}
            {imported.skipped.length > 0 && (
              <details style={{ marginTop: 8 }}>
                <summary className="small" style={{ cursor: 'pointer' }}>
                  Okunamayan satırları göster ({fmtNumber(imported.skipped.length)})
                </summary>
                <ul className="small" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                  {imported.skipped.map((item) => (
                    <li key={`${item.row}-${item.reason}`}>
                      <strong>Satır {fmtNumber(item.row)}</strong> · {item.reason}
                      {item.raw ? (
                        <div style={{ fontFamily: 'monospace', marginTop: 2 }}>{item.raw}</div>
                      ) : null}
                    </li>
                  ))}
                </ul>
                <p className="small" style={{ margin: '6px 0 0' }}>
                  Satır numarası, okunan tablodaki sıradır (başlık 1. satır). Dosyada bulmak için yanındaki
                  içeriği arayın.
                </p>
              </details>
            )}
          </div>
        )}

        {error && <div style={{ marginTop: 12 }}><Notice kind="danger">{error}</Notice></div>}
      </Card>

      <Card title="4. Rapor ölçütleri" hint="Raporda listelenecek numara sayısı ve sınır değerler.">
        <div className="grid cols-2">
          <Field label="En sık görüşülen numara sayısı">
            <input
              className="input"
              type="number"
              min={1}
              max={MAX_TOP_COUNT}
              value={props.criteria.topCount}
              onChange={(e) => {
                const value = Number(e.target.value)
                if (!Number.isFinite(value)) return
                props.setCriteria({ ...props.criteria, topCount: Math.min(MAX_TOP_COUNT, Math.max(1, Math.round(value))) })
              }}
            />
          </Field>
          <Field label="Uzun görüşme eşiği (saniye)">
            <input
              className="input"
              type="number"
              min={1}
              max={3600}
              step={10}
              value={props.criteria.longCallSec}
              onChange={(e) => {
                const value = Number(e.target.value)
                if (!Number.isFinite(value)) return
                props.setCriteria({ ...props.criteria, longCallSec: Math.min(3600, Math.max(1, Math.round(value))) })
              }}
            />
          </Field>
          <Field label="Gece başlangıcı" help="Bu saat dahil.">
            <select
              className="select"
              value={props.criteria.nightStart}
              onChange={(e) => props.setCriteria({ ...props.criteria, nightStart: Number(e.target.value) })}
            >
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>{fmtHour(hour)}</option>
              ))}
            </select>
          </Field>
          <Field label="Gece bitişi" help="Bu saat hariç; örn. 22:00–07:00 → 06:59’a kadar.">
            <select
              className="select"
              value={props.criteria.nightEnd}
              onChange={(e) => props.setCriteria({ ...props.criteria, nightEnd: Number(e.target.value) })}
            >
              {Array.from({ length: 24 }, (_, hour) => (
                <option key={hour} value={hour}>{fmtHour(hour)}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="field">
          <span className="field-label">Mükerrer satırlar</span>
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}>
              <input
                type="checkbox"
                checked={dedupeActive(props.criteria)}
                onChange={(e) => props.setCriteria({ ...props.criteria, dedupeDuplicates: e.target.checked })}
              />
              <span className="small">Birebir aynı satırları tek kayıt say</span>
            </label>
          </div>
          <span className="help">
            {props.criteria.dedupeDuplicates
              ? 'Tekrarlar tek kayıt sayılır; satır sayısı farkı raporda açıklanır ve tüm tekrarlar mükerrer kayıt listesinde yer alır.'
              : 'Dosyadaki tüm satırlar sayılır; tekrarlar yalnızca mükerrer kayıt listesinde gösterilir.'}
          </span>
        </div>
        <p className="small" style={{ margin: 0 }}>
          Gece sayımına sesli aramalar ve SMS’ler girer; uzun görüşme sayısı yalnızca sesli aramaları sayar.
          Başlangıç ve bitiş aynı seçilirse gece sayımı yapılmaz.
        </p>
      </Card>

      {passwordFile && (
        <Card title="Dosya parolası" hint="Şifreli Excel yalnızca bu işlem için açılır; parola saklanmaz.">
          <p className="small" style={{ marginTop: 0 }}>{passwordFile.name}</p>
          <div className="row">
            <div className="field" style={{ margin: 0, minWidth: 260 }}>
              <label>Parola</label>
              <input className="input" type="password" aria-label="Dosya parolası" value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') void openWithPassword() }} />
            </div>
            <button className="btn btn-primary" onClick={() => void openWithPassword()} disabled={busy}>Dosyayı aç</button>
          </div>
          {passwordError && <div style={{ marginTop: 10 }}><Notice kind="danger">{passwordError}</Notice></div>}
        </Card>
      )}

      <Card
        title="5. Rapor ve ekleri indir"
        hint="Sıra: bilirkişi raporu, ayrıntılı liste, mükerrer kayıt listesi, üstyazı."
      >
        <div className="row">
          <button className="btn btn-accent btn-lg" onClick={() => void downloadReport()} disabled={!ready || reportBusy}>
            {reportBusy ? 'Rapor hazırlanıyor…' : 'Raporu indir (DOCX)'}
          </button>
          <button className="btn" onClick={() => void downloadDetail()} disabled={!ready || detailBusy}>
            {detailBusy ? 'Liste hazırlanıyor…' : 'Ayrıntılı listeyi indir (DOCX)'}
          </button>
          <button className="btn" onClick={() => void downloadControl()} disabled={!ready || controlBusy}>
            {controlBusy ? 'Mükerrer liste hazırlanıyor…' : 'Mükerrer kayıt listesini indir (DOCX)'}
          </button>
          <button className="btn" onClick={() => void downloadCover()} disabled={!ready || coverBusy}>
            {coverBusy ? 'Üstyazı hazırlanıyor…' : 'Üstyazıyı indir (DOCX)'}
          </button>
          <button className="btn" onClick={() => void downloadAnon()} disabled={!ready || anonBusy}>
            {anonBusy ? 'Anonimleştiriliyor…' : 'Anonim raporu ve eklerini indir (ZIP)'}
          </button>
          <button className="btn" onClick={props.onOpenFindings} disabled={!props.records.length}>
            Bulguları gör
          </button>
          <Badge kind={props.records.length ? 'ok' : 'warn'}>{fmtNumber(props.records.length)} kayıt</Badge>
          <Badge kind={profileOk ? 'ok' : 'warn'}>{profileOk ? 'Bilgiler tamam' : 'Ad soyad gerekli'}</Badge>
        </div>
        <p className="small" style={{ marginTop: 8 }}>
          Anonim ZIP, rapor ile EK-1 ve EK-2’yi birlikte verir; kişi adları, numaralar ve dosya adları gizlenir.
        </p>
        {!ready && <p className="small" style={{ marginTop: 8 }}>Rapor için ad soyad ve en az bir dosya gerekir.</p>}
        {reportError && <div style={{ marginTop: 10 }}><Notice kind="danger">{reportError}</Notice></div>}
        {reportDone && <div style={{ marginTop: 10 }}><Notice kind="info">{reportDone}</Notice></div>}
        {detailError && <div style={{ marginTop: 10 }}><Notice kind="danger">{detailError}</Notice></div>}
        {detailDone && <div style={{ marginTop: 10 }}><Notice kind="info">{detailDone}</Notice></div>}
        {controlError && <div style={{ marginTop: 10 }}><Notice kind="danger">{controlError}</Notice></div>}
        {controlDone && <div style={{ marginTop: 10 }}><Notice kind="info">{controlDone}</Notice></div>}
        {coverError && <div style={{ marginTop: 10 }}><Notice kind="danger">{coverError}</Notice></div>}
        {coverDone && <div style={{ marginTop: 10 }}><Notice kind="info">{coverDone}</Notice></div>}
        {anonError && <div style={{ marginTop: 10 }}><Notice kind="danger">{anonError}</Notice></div>}
        {anonDone && <div style={{ marginTop: 10 }}><Notice kind="info">{anonDone}</Notice></div>}
      </Card>

      {props.evidence.length > 0 && (
        <Card title="Alınan dosyalar" hint="Her dosya SHA-256 ile mühürlenir. Yanlış dosya eklediyseniz kaldırabilirsiniz.">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {props.evidence.map((item) => (
              <div key={item.id} className="row" style={{ alignItems: 'center' }}>
                <Badge>{item.kind}</Badge>
                <span style={{ flex: 1 }}>{item.name}</span>
                <span className="small">{fmtNumber(countByFile[item.id] || countByFile[item.name] || 0)} kayıt</span>
                <span className="small">{fmtDateTime(item.importedAt)}</span>
                <span className="small" title={item.sha256}>{item.sha256.slice(0, 12)}…</span>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    const ok = window.confirm(`${item.name} dosyası ve bu dosyadan gelen kayıtlar silinsin mi?`)
                    if (ok) void props.onRemoveEvidence(item.id)
                  }}
                >
                  Kaldır
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
