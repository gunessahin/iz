import { Fragment, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { CaseInfo, CommunicationRecord, EvidenceMeta, ExpertProfile } from '../types'
import { summarize } from '../lib/analyze'
import {
  NIGHT_TOP_COUNT,
  MAX_TOP_COUNT,
  allCounterpartRows,
  bulguCounts,
  fmtHour,
  isNightRecord,
  nightCounterpartRows,
  dedupeActive,
  type CounterpartRow,
  type ReportCriteria
} from '../lib/criteria'
import { reportSections } from '../lib/group'
import { directionLabel, typeLabel } from '../lib/labels'
import { formatMsisdn, operatorOf } from '../lib/operator'
import { downloadBlob, fmtDate, fmtDateTime, fmtDuration, fmtNumber, fmtRange, fmtTime } from '../lib/util'
import { DATE_SHIFT_DAYS, anonymizedTable, anonymizedWorkbook } from '../lib/anonymize'
import { rawWorkbook } from '../lib/exportRaw'
import { dedupeRecords, duplicateGroups } from '../lib/importCheck'
import {
  downloadDuplicateList,
  downloadCoverLetter,
  downloadDetailReport,
  downloadSimpleReport,
  downloadAnonymizedReportBundle
} from '../lib/reportFiles'
import { Heatmap } from './Heatmap'
import { Card, DataTable, Notice } from './ui'

const ROW_PAGE = 200
const GROUP_PAGE = 10
const OPERATORS = ['Turkcell', 'Vodafone', 'Türk Telekom', 'Diğer']

type TabKey = 'records' | 'heat' | 'top' | 'topRecords' | 'night'

function tabsFor(topCount: number): Array<{ key: TabKey; label: string }> {
  return [
    { key: 'records', label: 'Tüm kayıtlar' },
    { key: 'heat', label: 'Isı haritası' },
    { key: 'top', label: `En çok görüşülen ${topCount} numara` },
    { key: 'topRecords', label: `Bu ${topCount} numaranın görüşmeleri` },
    { key: 'night', label: 'Gece iletişimi' }
  ]
}

interface Props {
  profile: ExpertProfile
  caseInfo: CaseInfo
  records: CommunicationRecord[]
  evidence: EvidenceMeta[]
  criteria: ReportCriteria
  timezone: 'UTC' | 'UTC+3'
  operators: Record<string, string>
  setOperator: (file: string, operator: string) => void
  onBack: () => void
}

function RecordList(props: {
  rows: CommunicationRecord[]
  timezone: 'UTC' | 'UTC+3'
  visible: number
  onMore: () => void
  empty: string
}) {
  const tz = props.timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const shown = props.rows.slice(0, props.visible)

  if (!props.rows.length) return <div className="empty">{props.empty}</div>

  return (
    <>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>{['Başlangıç', 'Yön', 'Tür', 'Numara', 'Süre (sn)'].map((header) => <th key={header}>{header}</th>)}</tr>
          </thead>
          <tbody>
            {shown.map((record) => (
              <tr key={record.id}>
                <td>{fmtDateTime(record.start, tz)}</td>
                <td>{directionLabel(record.direction)}</td>
                <td>{typeLabel(record.type)}</td>
                <td>{record.counterpart || '—'}</td>
                <td>{fmtNumber(record.durationSec)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <span className="small">
          {fmtNumber(Math.min(props.visible, props.rows.length))} / {fmtNumber(props.rows.length)} kayıt gösteriliyor
        </span>
        {props.rows.length > props.visible && (
          <button className="btn btn-sm" onClick={props.onMore}>Daha fazla göster</button>
        )}
      </div>
    </>
  )
}

function detailCells(record: CommunicationRecord, criteria: ReportCriteria, tz: string): ReactNode[] {
  const night = isNightRecord(record, criteria, tz)
  const long = record.type === 'VOICE' && criteria.longCallSec > 0 && record.durationSec > criteria.longCallSec
  const time = fmtTime(record.start, tz)

  return [
    record.counterpart || '—',
    typeLabel(record.type),
    fmtDate(record.start, tz),
    night ? <span className="cell-night">{time}</span> : time,
    long ? <span className="cell-long">{fmtNumber(record.durationSec)}</span> : fmtNumber(record.durationSec),
    fmtRange(record.start, record.durationSec, tz),
    night ? <span className="cell-night">Evet</span> : '',
    long ? <span className="cell-long">Evet</span> : ''
  ]
}

const DETAIL_HEADERS = [
  'Numara', 'Tür', 'Tarih', 'Saat', 'Süre (sn)', 'Görüşme aralığı', 'Gece', 'Uzun'
]

function GroupedRecords(props: {
  rows: CommunicationRecord[]
  numbers: CounterpartRow[]
  criteria: ReportCriteria
  tz: string
  unit: string
  visible: number
  onMore: () => void
  empty: string
}) {
  const byNumber = new Map<string, CommunicationRecord[]>()
  for (const record of props.rows) {
    const key = record.counterpart || '—'
    byNumber.set(key, [...(byNumber.get(key) || []), record])
  }

  const all = props.numbers.filter((row) => byNumber.has(row.number))
  if (!all.length) return <div className="empty">{props.empty}</div>
  const groups = all.slice(0, props.visible)

  return (
    <>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>{DETAIL_HEADERS.map((header) => <th key={header}>{header}</th>)}</tr>
          </thead>
          <tbody>
            {groups.map((row) => {
              const records = byNumber.get(row.number) || []
              return (
                <Fragment key={row.number}>
                  <tr className="group-row">
                    <td colSpan={DETAIL_HEADERS.length}>
                      {row.number} · {fmtNumber(records.length)} {props.unit}
                    </td>
                  </tr>
                  {records.map((record) => (
                    <tr key={record.id}>
                      {detailCells(record, props.criteria, props.tz).map((cell, index) => (
                        <td key={index}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <span className="small">
          {fmtNumber(groups.length)} / {fmtNumber(all.length)} numara gösteriliyor
        </span>
        {all.length > props.visible && (
          <button className="btn btn-sm" onClick={props.onMore}>Daha fazla numara göster</button>
        )}
      </div>
    </>
  )
}

export function Findings(props: Props) {
  const tz = props.timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const analysisRecords = useMemo(
    () => (dedupeActive(props.criteria) ? dedupeRecords(props.records) : props.records),
    [props.records, props.criteria.dedupeDuplicates]
  )
  const sections = useMemo(() => reportSections(analysisRecords, props.operators), [analysisRecords, props.operators])
  const fileCount = useMemo(() => new Set(sections.map((section) => section.fileId)).size, [sections])
  const hatCount = useMemo(() => new Set(sections.map((section) => section.msisdn)).size, [sections])
  const [sectionIndex, setSectionIndex] = useState(0)
  const [tab, setTab] = useState<TabKey>('records')
  const [reportBusy, setReportBusy] = useState<'report' | 'detail' | 'duplicate' | 'cover' | 'anon' | null>(null)
  const [reportMessage, setReportMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [visible, setVisible] = useState(ROW_PAGE)
  const [groupsVisible, setGroupsVisible] = useState(GROUP_PAGE)
  const [anonymizedOpen, setAnonymizedOpen] = useState(false)

  useEffect(() => {
    setVisible(ROW_PAGE)
    setGroupsVisible(GROUP_PAGE)
  }, [sectionIndex, tab])

  useEffect(() => {
    if (sectionIndex > sections.length - 1) setSectionIndex(0)
  }, [sectionIndex, sections.length])

  const section = useMemo(
    () => sections[Math.min(sectionIndex, Math.max(sections.length - 1, 0))],
    [sections, sectionIndex]
  )
  const summary = useMemo(() => summarize(analysisRecords), [analysisRecords])

  const check = useMemo(() => {
    const duplicates = duplicateGroups(props.records)
    const files = props.evidence.map((item) => {
      const own = props.records.filter(
        (record) => record.evidenceId === item.id || (!record.evidenceId && record.sourceFile === item.name)
      )
      const declared = item.declaredCount || 0
      const text = item.textRows ?? null
      const repeated = duplicateGroups(own).reduce((sum, group) => sum + group.count - 1, 0)
      return {
        item,
        read: own.length,
        declared,
        repeated,
        text,
        declaredGap: declared > (text ?? own.length) ? declared - (text ?? own.length) : 0,
        lost: text !== null && text > own.length ? text - own.length : 0,
        skipped: item.skippedRows || [],
        usedOcr: Boolean(item.usedOcr)
      }
    })
    return {
      duplicates,
      extra: duplicates.reduce((sum, group) => sum + group.count - 1, 0),
      files,
      skipped: files.reduce((sum, file) => sum + file.skipped.length, 0),
      pages: props.evidence.flatMap((item) => (item.pageStats || []).map((page) => ({ file: item.name, ...page }))),
      noTime: props.records.filter((record) => fmtTime(record.start, tz).startsWith('00:00:00')),
      zeroVoice: props.records.filter((record) => record.type === 'VOICE' && !record.durationSec)
    }
  }, [props.records, props.evidence, tz])

  const [anonymized, setAnonymized] = useState<Awaited<ReturnType<typeof anonymizedTable>> | null>(null)
  useEffect(() => {
    if (!anonymizedOpen) return
    let alive = true
    anonymizedTable(props.records, { timeZone: tz })
      .then((table) => alive && setAnonymized(table))
      .catch(() => alive && setAnonymized(null))
    return () => {
      alive = false
    }
  }, [anonymizedOpen, props.records, tz])

  const topCount = Math.max(1, Math.min(MAX_TOP_COUNT, props.criteria.topCount || 1))
  const tabs = useMemo(() => tabsFor(topCount), [topCount])

  const data = useMemo(() => {
    if (!section) return null
    const criteria = props.criteria
    const counterparts = allCounterpartRows(section.records, criteria, tz)
    const topNumbers = counterparts.slice(0, topCount)
    const topSet = new Set(topNumbers.map((row) => row.number))
    const nightNumbers = nightCounterpartRows(section.records, criteria, tz).filter(
      (row) => !topSet.has(row.number)
    )
    const nightTopNumbers = nightNumbers.slice(0, NIGHT_TOP_COUNT)
    const nightSet = new Set(nightNumbers.map((row) => row.number))
    const byStart = (a: CommunicationRecord, b: CommunicationRecord) => a.start.localeCompare(b.start)

    return {
      counts: bulguCounts(section.records, criteria, tz),
      topNumbers,
      topRecords: section.records.filter((record) => topSet.has(record.counterpart)).sort(byStart),
      nightNumbers,
      nightTopNumbers,
      nightRecords: section.records
        .filter((record) => nightSet.has(record.counterpart) && isNightRecord(record, criteria, tz))
        .sort(byStart),
      records: [...section.records].sort(byStart)
    }
  }, [section, props.criteria, tz, topCount])

  if (!props.records.length || !section || !data) {
    return (
      <Card title="Bulgular" hint="Yüklediğiniz dosyaların analizi burada görünür.">
        <Notice kind="info">
          Henüz dosya yok. <button className="link" onClick={props.onBack}>Başla</button> ekranından dosya bırakın;
          analiz bu sayfada otomatik oluşur.
        </Notice>
      </Card>
    )
  }

  async function downloadReport(kind: 'report' | 'detail' | 'duplicate' | 'cover' | 'anon') {
    setReportBusy(kind)
    setReportMessage(null)
    try {
      const input = {
        profile: props.profile,
        caseInfo: props.caseInfo,
        records: props.records,
        timezone: props.timezone,
        criteria: props.criteria,
        operators: props.operators
      }
      if (kind === 'report') {
        await downloadSimpleReport({ ...input, evidence: props.evidence })
        setReportMessage({ kind: 'ok', text: 'Rapor indirildi. Açıp gözden geçirin ve imzalayın.' })
      } else if (kind === 'detail') {
        await downloadDetailReport({ ...input, evidence: props.evidence })
        setReportMessage({ kind: 'ok', text: 'Ayrıntılı liste indirildi. Ana raporun eki olarak kullanabilirsiniz.' })
      } else if (kind === 'duplicate') {
        await downloadDuplicateList({ ...input, evidence: props.evidence })
        setReportMessage({ kind: 'ok', text: 'Mükerrer kayıt listesi indirildi.' })
      } else if (kind === 'anon') {
        await downloadAnonymizedReportBundle({ ...input, evidence: props.evidence })
        setReportMessage({
          kind: 'ok',
          text: 'Anonim rapor ve ekleri ZIP olarak indirildi. Kişi adları, numaralar ve dosya adları gizlendi.'
        })
      } else {
        await downloadCoverLetter({ profile: props.profile, caseInfo: props.caseInfo, records: props.records })
        setReportMessage({ kind: 'ok', text: 'Üstyazı indirildi. Mahkemeye sunacağınız yazıya ekleyebilirsiniz.' })
      }
    } catch (e) {
      setReportMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Rapor üretilemedi.' })
    } finally {
      setReportBusy(null)
    }
  }

  async function downloadAnonymized() {
    const [blob, preview] = await Promise.all([
      anonymizedWorkbook(props.records, { timeZone: tz }),
      anonymizedTable(props.records, { timeZone: tz })
    ])
    setAnonymized(preview)
    const stamp = new Date().toISOString().slice(0, 10)
    downloadBlob(blob, `Anonim-Kayitlar-${stamp}.xlsx`)
  }

  async function downloadRaw() {
    const all = props.records.filter((record) => {
      const sameFile =
        record.evidenceId === section.fileId || (!record.evidenceId && record.sourceFile === section.fileName)
      const sameHat = section.msisdn === '—' ? !record.msisdn : record.msisdn === section.msisdn
      return sameFile && sameHat
    })
    const blob = await rawWorkbook(all, { timeZone: tz })
    const base = (section.fileName || 'kayitlar').replace(/\.[^.]+$/, '')
    const hat = section.msisdn === '—' ? '' : `-${section.msisdn.replace(/\D/g, '')}`
    downloadBlob(blob, `Ham-Veri-${base}${hat}.xlsx`)
  }

  const autoOperator = section.msisdn === '—' ? 'Bilinmiyor' : operatorOf(section.msisdn)
  const chosen = props.operators[section.fileId] || props.operators[section.fileName] || ''
  const sectionSummary = useMemo(() => (section ? summarize(section.records) : null), [section])
  const reportReady = Boolean(props.profile.fullName.trim())

  return (
    <div className="grid">
      <Notice kind="info">
        Bu sayfa analiz içindir; raporu buradan da indirebilirsiniz. Eksik bilgi varsa{' '}
        <button className="link" onClick={props.onBack}>Başla</button> ekranına dönün. Saatler{' '}
        {props.timezone === 'UTC+3' ? 'Türkiye saatine' : 'UTC saatine'} göredir.
      </Notice>

      <Card
        title="Rapor ve ekleri indir"
        hint="Sıra: bilirkişi raporu, ayrıntılı liste, mükerrer kayıt listesi, üstyazı."
        actions={
          <>
            <button className="btn" disabled={reportBusy !== null || !reportReady} onClick={() => void downloadReport('report')}>
              {reportBusy === 'report' ? 'Hazırlanıyor…' : 'Raporu indir (DOCX)'}
            </button>
            <button className="btn" disabled={reportBusy !== null || !reportReady} onClick={() => void downloadReport('detail')}>
              {reportBusy === 'detail' ? 'Hazırlanıyor…' : 'Ayrıntılı listeyi indir (DOCX)'}
            </button>
            <button className="btn" disabled={reportBusy !== null || !reportReady} onClick={() => void downloadReport('duplicate')}>
              {reportBusy === 'duplicate' ? 'Hazırlanıyor…' : 'Mükerrer kayıt listesini indir (DOCX)'}
            </button>
            <button className="btn" disabled={reportBusy !== null || !reportReady} onClick={() => void downloadReport('cover')}>
              {reportBusy === 'cover' ? 'Hazırlanıyor…' : 'Üstyazıyı indir (DOCX)'}
            </button>
            <button className="btn" disabled={reportBusy !== null || !reportReady} onClick={() => void downloadReport('anon')}>
              {reportBusy === 'anon' ? 'Anonimleştiriliyor…' : 'Anonim raporu ve eklerini indir (ZIP)'}
            </button>
          </>
        }
      >
        <p className="small" style={{ margin: 0 }}>
          Anonim ZIP, rapor ile EK-1 ve EK-2’yi birlikte verir; kişi adları, numaralar ve dosya adları gizlenir.
        </p>
        {!reportReady && (
          <Notice kind="warn">
            Rapor için bilirkişi adı soyadı gerekir. <button className="link" onClick={props.onBack}>Başla</button>{' '}
            ekranından tamamlayın.
          </Notice>
        )}
        {reportMessage ? (
          <Notice kind={reportMessage.kind === 'ok' ? 'info' : 'danger'}>{reportMessage.text}</Notice>
        ) : reportReady ? (
          <p className="small" style={{ margin: 0 }}>
            Rapor, ölçütleri değiştirmek için Başla ekranındaki “4. Rapor ölçütleri” kartını kullanın.
          </p>
        ) : null}
      </Card>

      <Card
        title="Genel özet"
        hint={`${fmtNumber(fileCount)} dosya · ${fmtNumber(hatCount)} hat · ${fmtNumber(summary.total)} kayıt`}
        collapsible
        defaultOpen
      >
        <DataTable
            headers={['Toplam kayıt', 'Arama', 'SMS', 'Veri', 'Diğer', 'Toplam süre', 'Tarih aralığı']}
            rows={[[
              fmtNumber(summary.total),
              fmtNumber(summary.voice),
              fmtNumber(summary.sms),
              fmtNumber(summary.data),
              fmtNumber(summary.other),
              fmtDuration(summary.totalDuration),
              `${summary.first ? fmtDateTime(summary.first, tz) : '—'} – ${summary.last ? fmtDateTime(summary.last, tz) : '—'}`
            ]]}
          />
      </Card>

      <Card
        title="Telefon bazında döküm"
        hint="Hat seçin; kayıtlar, ısı haritası ve numara listeleri burada."
        collapsible
        defaultOpen
      >
        {sections.length > 1 && (
          <div className="tabs" role="tablist" aria-label="Dosyalar ve hatlar">
            {sections.map((item, index) => (
              <button
                key={item.id}
                role="tab"
                title={`${item.fileName} · ${item.number}`}
                aria-selected={index === sectionIndex}
                className={`tab${index === sectionIndex ? ' active' : ''}`}
                onClick={() => setSectionIndex(index)}
              >
                {index + 1}. {item.number} — {item.operator}
              </button>
            ))}
          </div>
        )}
        <div className="row" style={{ marginBottom: 10 }}>
          <div style={{ minWidth: 0 }}>
            <h3>{section.number} — {section.operator}</h3>
            <p className="hint" style={{ margin: '4px 0 0' }}>Kaynak dosya: {section.fileName}</p>
          </div>
          <div className="spacer" />
          <label className="row" style={{ gap: 8 }}>
            <button className="btn" onClick={() => void downloadRaw()}>
              Ham veriyi indir (XLSX)
            </button>
            <span className="small">Operatör</span>
            <select
              className="input"
              style={{ width: 'auto' }}
              value={chosen}
              onChange={(event) => props.setOperator(section.fileId, event.target.value)}
            >
              <option value="">Otomatik ({autoOperator})</option>
              {OPERATORS.map((operator) => (
                <option key={operator} value={operator}>{operator}</option>
              ))}
            </select>
          </label>
        </div>
        <p className="small" style={{ margin: '0 0 12px' }}>
          Numara taşıma nedeniyle operatör değişebilir; listeden seçerek düzeltebilirsiniz.
          Gece {fmtHour(props.criteria.nightStart)}–{fmtHour(props.criteria.nightEnd)}, uzun görüşme eşiği{' '}
          {fmtDuration(props.criteria.longCallSec)}.
        </p>

        <div style={{ marginBottom: 12 }}>
          <DataTable
            headers={[
              '#',
              'Toplam kayıt',
              'Arama',
              'SMS',
              'Veri',
              'Diğer',
              'Gece (Arama / SMS)',
              `Uzun (> ${fmtNumber(props.criteria.longCallSec)} sn)`
            ]}
            rows={[[
              fmtNumber(sectionIndex + 1),
              fmtNumber(data.counts.total),
              fmtNumber(data.counts.voice),
              fmtNumber(data.counts.sms),
              fmtNumber(data.counts.data),
              fmtNumber(data.counts.other),
              `${fmtNumber(data.counts.nightVoice)} / ${fmtNumber(data.counts.nightSms)}`,
              fmtNumber(data.counts.long)
            ]]}
          />
        </div>

        <div className="tabs subtabs" role="tablist" aria-label="Analiz sekmeleri">
          {tabs.map((item) => (
            <button
              key={item.key}
              role="tab"
              aria-selected={tab === item.key}
              className={`tab${tab === item.key ? ' active' : ''}`}
              onClick={() => setTab(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'records' && (
          <>
            <p className="small" style={{ margin: '0 0 10px' }}>
              Dosyadaki tüm kayıtlar (en eskiden yeniye). Tarih aralığı{' '}
              {sectionSummary?.first ? fmtDateTime(sectionSummary.first, tz) : '—'} –{' '}
              {sectionSummary?.last ? fmtDateTime(sectionSummary.last, tz) : '—'}.
            </p>
            <RecordList
              rows={data.records}
              timezone={props.timezone}
              visible={visible}
              onMore={() => setVisible((value) => value + ROW_PAGE)}
              empty="Bu dosyada kayıt yok."
            />
          </>
        )}

        {tab === 'heat' && (
          <>
            <Heatmap records={section.records} timezone={props.timezone} />
            <p className="small" style={{ marginTop: 10 }}>
              Koyu hücre, o gün ve saatte daha çok arama yapıldığını gösterir. Gece{' '}
              {fmtHour(props.criteria.nightStart)}–{fmtHour(props.criteria.nightEnd)} aralığındaki yoğunluk bu
              tabloda da görünür.
            </p>
          </>
        )}

        {tab === 'top' && (
          <>
            <p className="small" style={{ margin: '0 0 10px' }}>
              En çok görüşülen {topCount} numara (arama sayısına göre).
            </p>
            <DataTable
              headers={[
                'Numara',
                'Arama',
                'SMS',
                'Toplam sn',
                'Gece (Arama / SMS)',
                `Uzun (> ${fmtNumber(props.criteria.longCallSec)} sn)`,
                'İlk',
                'Son'
              ]}
              rows={data.topNumbers.map((row) => [
                formatMsisdn(row.number),
                fmtNumber(row.callCount),
                fmtNumber(row.smsCount),
                fmtNumber(row.totalDuration),
                `${fmtNumber(row.nightCallCount)} / ${fmtNumber(row.nightSmsCount)}`,
                fmtNumber(row.longCount),
                fmtDateTime(row.first, tz).slice(0, 10),
                fmtDateTime(row.last, tz).slice(0, 10)
              ])}
              empty="Numara bulunmuyor."
            />
          </>
        )}

        {tab === 'topRecords' && (
          <>
            <p className="small" style={{ margin: '0 0 6px' }}>
              Yukarıdaki {topCount} numarayla yapılan tüm görüşmeler, numaraya göre gruplandı.
            </p>
            <p className="legend">
              <span className="cell-night">Gece = Evet</span> gece saatine düşen görüşme ·{' '}
              <span className="cell-long">Uzun = Evet</span> {fmtNumber(props.criteria.longCallSec)} sn üzeri
            </p>
            <GroupedRecords
              rows={data.topRecords}
              numbers={data.topNumbers}
              criteria={props.criteria}
              tz={tz}
              unit="görüşme"
              visible={topCount}
              onMore={() => {}}
              empty={`Bu ${topCount} numarayla görüşme bulunmuyor.`}
            />
          </>
        )}

        {tab === 'night' && (
          <>
            <h3>
              {data.nightTopNumbers.length
                ? `Gece en çok iletişim kurulan ${Math.min(NIGHT_TOP_COUNT, data.nightTopNumbers.length)} numara`
                : 'Gece iletişimi bulunmuyor'}
            </h3>
            <p className="small" style={{ margin: '0 0 10px' }}>
              Gece {fmtHour(props.criteria.nightStart)}–{fmtHour(props.criteria.nightEnd)} aralığında arama veya SMS
              sayısına göre. En çok görüşülen {topCount} numara bu listeye dahil edilmedi;{' '}
              {fmtNumber(data.nightNumbers.length)} numaradan ilk {fmtNumber(data.nightTopNumbers.length)} tanesi
              gösteriliyor.
            </p>
            <DataTable
              headers={['Numara', 'Gece (Arama / SMS)', 'Gece toplam sn']}
              rows={data.nightTopNumbers.map((row) => [
                formatMsisdn(row.number),
                `${fmtNumber(row.nightCallCount)} / ${fmtNumber(row.nightSmsCount)}`,
                fmtNumber(row.nightDuration)
              ])}
              empty="Gece iletişimi bulunmuyor."
            />

            <h3 style={{ marginTop: 22 }}>Bu numaraların gece iletişimi</h3>
            <p className="small" style={{ margin: '0 0 10px' }}>
              Numaraya göre gruplandı; yalnızca gece saatine düşen kayıtlar.
            </p>
            <GroupedRecords
              rows={data.nightRecords}
              numbers={data.nightNumbers}
              criteria={props.criteria}
              tz={tz}
              unit="gece görüşmesi"
              visible={groupsVisible}
              onMore={() => setGroupsVisible((value) => value + GROUP_PAGE)}
              empty="Gece iletişimi bulunmuyor."
            />
          </>
        )}

      </Card>

      <Card
        title="Tekrar eden kayıtlar (mükerrer)"
        hint="Dosyada okunamayan veya aynı bilgilerle tekrar eden satırlar"
        collapsible
      >
        <p className="small" style={{ margin: '0 0 6px' }}>
          Sayımlar:{' '}
          {dedupeActive(props.criteria)
            ? 'birebir aynı satırlar tek kayıt sayılıyor.'
            : 'dosyadaki tüm satırlar sayılıyor.'}{' '}
          Değiştirmek için Başla ekranındaki “Rapor ölçütleri” kartını kullanın.
        </p>

        {check.files.map((file) => (
          <div key={file.item.id} style={{ margin: '0 0 12px' }}>
            <p className="small" style={{ margin: '0 0 2px' }}>
              <strong>{file.item.name}</strong>
            </p>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              <li>
                Dosyada yazan:{' '}
                {file.item.declaredCount === undefined ? 'Yazmıyor' : fmtNumber(file.item.declaredCount)}
              </li>
              <li>Okunan: {fmtNumber(file.read)} kayıt</li>
              <li>Tekrar eden: {file.repeated ? `${fmtNumber(file.repeated)} satır` : 'Yok'}</li>
              <li>Okunamayan: {file.skipped.length ? `${fmtNumber(file.skipped.length)} satır` : 'Yok'}</li>
            </ul>
            {file.declaredGap > 0 && (
              <p className="small" style={{ margin: '4px 0 0' }}>
                Dosyada yazan sayı, okunandan {fmtNumber(file.declaredGap)} fazla.
              </p>
            )}
            {(file.text !== null || file.lost > 0 || file.usedOcr) && (
              <details style={{ marginTop: 4 }}>
                <summary className="small" style={{ cursor: 'pointer' }}>
                  Ayrıntılar
                </summary>
                <p className="small" style={{ margin: '4px 0 0' }}>
                  {file.text !== null && <>Metinde {fmtNumber(file.text)} veri satırı var. </>}
                  {file.lost > 0 && <>{fmtNumber(file.lost)} satır tabloya aktarılamadı. </>}
                  {file.usedOcr && <>Belge OCR ile okundu; küçük okuma hataları olabilir.</>}
                </p>
              </details>
            )}
          </div>
        ))}

        {check.duplicates.length > 0 ? (
          <>
            <p className="small" style={{ margin: '10px 0 6px' }}>
              {fmtNumber(check.extra)} satır aynı bilgilerle tekrar ediyor. En çok tekrar edenler:
            </p>
            <DataTable
              headers={['Tarih/Saat', 'Yön', 'Tür', 'Arayan', 'Aranan', 'Süre (sn)', 'Adet']}
              rows={check.duplicates.slice(0, 5).map((group) => {
                const record = group.records[0]
                return [
                  fmtDateTime(record.start, tz),
                  directionLabel(record.direction),
                  typeLabel(record.type),
                  formatMsisdn(record.msisdn),
                  formatMsisdn(record.counterpart) || record.counterpart || '—',
                  fmtNumber(record.durationSec),
                  fmtNumber(group.count)
                ]
              })}
            />
            {check.duplicates.length > 5 && (
              <details style={{ marginTop: 8 }}>
                <summary className="small" style={{ cursor: 'pointer' }}>
                  Tüm tekrar gruplarını göster ({fmtNumber(check.duplicates.length)})
                </summary>
                <div className="table-wrap" style={{ marginTop: 8 }}>
                  <table className="data">
                    <thead>
                      <tr>{['Tarih/Saat', 'Yön', 'Tür', 'Arayan', 'Aranan', 'Süre (sn)', 'Adet'].map((header) => (
                        <th key={header}>{header}</th>
                      ))}</tr>
                    </thead>
                    <tbody>
                      {check.duplicates.map((group) => {
                        const record = group.records[0]
                        return (
                          <tr key={group.records[0].id}>
                            <td>{fmtDateTime(record.start, tz)}</td>
                            <td>{directionLabel(record.direction)}</td>
                            <td>{typeLabel(record.type)}</td>
                            <td>{formatMsisdn(record.msisdn)}</td>
                            <td>{formatMsisdn(record.counterpart) || record.counterpart || '—'}</td>
                            <td>{fmtNumber(record.durationSec)}</td>
                            <td>{fmtNumber(group.count)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
          </>
        ) : (
          <p className="small" style={{ margin: '10px 0 0' }}>Tekrar eden satır yok.</p>
        )}

        {check.skipped > 0 && (
          <details style={{ marginTop: 8 }}>
            <summary className="small" style={{ cursor: 'pointer' }}>
              Okunamayan satırları göster ({fmtNumber(check.skipped)})
            </summary>
            <ul className="small" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
              {check.files.flatMap((file) =>
                file.skipped.map((row) => (
                  <li key={`${file.item.id}-${row.row}`}>
                    <strong>{file.item.name}</strong> · Satır {fmtNumber(row.row)} · {row.reason}
                    {row.preview ? <span style={{ color: 'var(--muted)' }}> · {row.preview}</span> : null}
                  </li>
                ))
              )}
            </ul>
          </details>
        )}

        {(check.noTime.length > 0 || check.zeroVoice.length > 0) && (
          <p className="small" style={{ margin: '10px 0 0' }}>
            {check.noTime.length > 0 && (
              <>
                Saati 00:00 görünen {fmtNumber(check.noTime.length)} kayıt var (ilk satırlar:{' '}
                {check.noTime.slice(0, 5).map((record) => fmtNumber(record.sourceRow || 0)).join(', ')}).{' '}
              </>
            )}
            {check.zeroVoice.length > 0 && (
              <>
                Süresi 0 olan {fmtNumber(check.zeroVoice.length)} sesli arama var (ilk satırlar:{' '}
                {check.zeroVoice.slice(0, 5).map((record) => fmtNumber(record.sourceRow || 0)).join(', ')}).
              </>
            )}
          </p>
        )}

        {check.pages.length > 0 && (
          <details style={{ marginTop: 8 }}>
            <summary className="small" style={{ cursor: 'pointer' }}>
              Sayfa bazında okuma ({fmtNumber(check.pages.length)} sayfa)
            </summary>
            <div className="table-wrap" style={{ marginTop: 8 }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Dosya</th>
                    <th>Sayfa</th>
                    <th>Satır</th>
                    <th>Tarihli</th>
                    <th>Saatli</th>
                    <th>Veri satırı</th>
                    <th>Bilgi satırı</th>
                    <th>İlk kayıt</th>
                    <th>Son kayıt</th>
                  </tr>
                </thead>
                <tbody>
                  {check.pages.map((page) => (
                    <tr key={`${page.file}-${page.page}`}>
                      <td>{page.file}</td>
                      <td>{page.page}</td>
                      <td>{fmtNumber(page.lines)}</td>
                      <td>{fmtNumber(page.withDate)}</td>
                      <td className={page.withDate >= 3 && page.withTime < page.withDate / 2 ? 'cell-long' : ''}>
                        {fmtNumber(page.withTime)}
                      </td>
                      <td>{fmtNumber(page.dataLines)}</td>
                      <td>{fmtNumber(Math.max(0, page.withDate - page.dataLines))}</td>
                      <td>{page.first || '—'}</td>
                      <td>{page.last || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}

        {props.evidence.some((item) => item.rawText) && (
          <div style={{ marginTop: 8 }}>
            {props.evidence
              .filter((item) => item.rawText)
              .map((item) => (
                <button
                  key={item.id}
                  className="btn btn-sm"
                  style={{ marginRight: 8, marginBottom: 6 }}
                  onClick={() =>
                    downloadBlob(
                      new Blob([item.rawText || ''], { type: 'text/plain;charset=utf-8' }),
                      `${item.name.replace(/\.[^.]+$/, '')}-okunan-metin.txt`
                    )
                  }
                >
                  Okunan ham metni indir · {item.name}
                </button>
              ))}
          </div>
        )}

        {check.files.some((file) => file.lost > 0) && (
          <p className="small" style={{ margin: '10px 0 0' }}>
            Metinde görünen satırın tabloya aktarılamaması, sütunların kaydığı satırlarda olur. Ham metni indirip o
            satırı arayın.
          </p>
        )}
        {check.files.some((file) => file.declaredGap > 0) && (
          <p className="small" style={{ margin: '10px 0 0' }}>
            “Dosya bildirimi fazla” demek: dosyanın kendi yazdığı kayıt sayısı, dosya metnindeki veri satırından
            fazla. Metinden okunamayan satır yok; fark dosyanın bildiriminden geliyor.
          </p>
        )}
      </Card>

      <Card
        title="Anonim örnek"
        hint="Paylaşmak için güvenli kopya"
        collapsible
        onOpenChange={setAnonymizedOpen}
        actions={
          <button className="btn" onClick={() => void downloadAnonymized()}>
            Anonim dosyayı indir (XLSX)
          </button>
        }
      >
        <p className="small" style={{ margin: 0 }}>
          Numaralar deterministik takma numaraya çevrilir: aynı numara her oturumda ve her dosyada aynı takma
          numarayı alır (kısa numaralar kısa kalır), tarihler {''}
          haftanın günü ve saati korunarak {DATE_SHIFT_DAYS} gün geriye kaydırılır, dosya adları
          “Dosya-1, Dosya-2…” olur. IMEI, IMSI, hücre ve IP alanları dosyaya yazılmaz. Aynı numara her
          yerde aynı takma numarayı alır; böylece tablolar birebir tekrar üretilebilir.
        </p>
        <div style={{ marginTop: 12 }}>
          <DataTable
            headers={anonymized?.headers || []}
            rows={(anonymized?.rows || []).slice(0, 5)}
            empty="Henüz kayıt yok."
          />
          <p className="small" style={{ margin: '8px 0 0' }}>
            Önizleme: ilk {Math.min(5, anonymized?.rows.length || 0)} satır ·{' '}
            {fmtNumber(anonymized?.rows.length || 0)} kayıt · {fmtNumber(anonymized?.numberCount || 0)} numara takma
            numaraya çevrildi.
          </p>
        </div>
      </Card>

    </div>
  )
}
