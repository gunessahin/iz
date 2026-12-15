import { Fragment, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { CaseInfo, CommunicationRecord, EvidenceMeta, ExpertProfile } from '../types'
import { summarize } from '../lib/analyze'
import {
  NIGHT_EXCLUDE_TOP,
  NIGHT_TOP_COUNT,
  LONGEST_TOP_COUNT,
  MAX_TOP_COUNT,
  allCounterpartRows,
  bulguCounts,
  fmtHour,
  isNightRecord,
  longestVoiceRecords,
  nightCounterpartRows,
  dedupeActive,
  type CounterpartRow,
  type ReportCriteria
} from '../lib/criteria'
import { groupBySourceFile, groupHat, groupLine } from '../lib/group'
import { directionLabel, typeLabel } from '../lib/labels'
import { formatMsisdn } from '../lib/operator'
import { downloadBlob, fmtDate, fmtDateTime, fmtDuration, fmtNumber, fmtRange, fmtTime } from '../lib/util'
import { DATE_SHIFT_DAYS, anonymizedTable, anonymizedWorkbook } from '../lib/anonymize'
import { rawWorkbook } from '../lib/exportRaw'
import { dedupeRecords, duplicateGroups } from '../lib/importCheck'
import {
  downloadDuplicateList,
  downloadCoverLetter,
  downloadDetailReport,
  downloadSimpleReport
} from '../lib/reportFiles'
import { Heatmap } from './Heatmap'
import { Card, DataTable, Notice } from './ui'

const ROW_PAGE = 200
const GROUP_PAGE = 10
const OPERATORS = ['Turkcell', 'Vodafone', 'Türk Telekom', 'Diğer']

type TabKey = 'records' | 'heat' | 'top' | 'topRecords' | 'night' | 'longest'

function tabsFor(topCount: number): Array<{ key: TabKey; label: string }> {
  return [
    { key: 'records', label: 'Tüm kayıtlar' },
    { key: 'heat', label: 'Isı haritası' },
    { key: 'top', label: `En çok görüşülen ${topCount} numara` },
    { key: 'topRecords', label: `Bu ${topCount} numaranın görüşmeleri` },
    { key: 'night', label: 'Gece iletişimi' },
    { key: 'longest', label: `En uzun ${LONGEST_TOP_COUNT} görüşme` }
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
  const groups = useMemo(() => groupBySourceFile(analysisRecords), [analysisRecords])
  const [fileIndex, setFileIndex] = useState(0)
  const [tab, setTab] = useState<TabKey>('records')
  const [reportBusy, setReportBusy] = useState<'report' | 'detail' | 'cover' | null>(null)
  const [reportMessage, setReportMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [checkMessage, setCheckMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [visible, setVisible] = useState(ROW_PAGE)
  const [groupsVisible, setGroupsVisible] = useState(GROUP_PAGE)
  const [anonymizedOpen, setAnonymizedOpen] = useState(false)

  useEffect(() => {
    setVisible(ROW_PAGE)
    setGroupsVisible(GROUP_PAGE)
  }, [fileIndex, tab])

  useEffect(() => {
    if (fileIndex > groups.length - 1) setFileIndex(0)
  }, [fileIndex, groups.length])

  const group = useMemo(
    () => groups[Math.min(fileIndex, Math.max(groups.length - 1, 0))],
    [groups, fileIndex]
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
      return {
        item,
        read: own.length,
        declared,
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
    if (!group) return null
    const criteria = props.criteria
    const counterparts = allCounterpartRows(group.records, criteria, tz)
    const topNumbers = counterparts.slice(0, topCount)
    const topSet = new Set(topNumbers.map((row) => row.number))
    const busiest = new Set(counterparts.slice(0, NIGHT_EXCLUDE_TOP).map((row) => row.number))
    const nightNumbers = nightCounterpartRows(group.records, criteria, tz).filter(
      (row) => !busiest.has(row.number)
    )
    const nightTopNumbers = nightNumbers.slice(0, NIGHT_TOP_COUNT)
    const nightSet = new Set(nightNumbers.map((row) => row.number))
    const byStart = (a: CommunicationRecord, b: CommunicationRecord) => a.start.localeCompare(b.start)

    return {
      counts: bulguCounts(group.records, criteria, tz),
      topNumbers,
      topRecords: group.records.filter((record) => topSet.has(record.counterpart)).sort(byStart),
      nightNumbers,
      nightTopNumbers,
      nightRecords: group.records
        .filter((record) => nightSet.has(record.counterpart) && isNightRecord(record, criteria, tz))
        .sort(byStart),
      longestRecords: longestVoiceRecords(group.records),
      records: [...group.records].sort(byStart)
    }
  }, [group, props.criteria, tz, topCount])

  if (!props.records.length || !group || !data) {
    return (
      <Card title="Bulgular" hint="Yüklediğiniz dosyaların analizi burada görünür.">
        <Notice kind="info">
          Henüz dosya yok. <button className="link" onClick={props.onBack}>Başla</button> ekranından dosya bırakın;
          analiz bu sayfada otomatik oluşur.
        </Notice>
      </Card>
    )
  }

  async function downloadReport(kind: 'report' | 'detail' | 'cover') {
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
      } else if (kind === 'cover') {
        await downloadCoverLetter({ profile: props.profile, caseInfo: props.caseInfo, records: props.records })
        setReportMessage({ kind: 'ok', text: 'Üstyazı indirildi. Mahkemeye sunacağınız yazıya ekleyebilirsiniz.' })
      } else {
        await downloadDetailReport(input)
        setReportMessage({ kind: 'ok', text: 'Ayrıntılı döküm indirildi. Ana raporun eki olarak kullanabilirsiniz.' })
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

  async function downloadCheck() {
    setCheckMessage(null)
    try {
      await downloadDuplicateList({
        profile: props.profile,
        caseInfo: props.caseInfo,
        records: props.records,
        evidence: props.evidence,
        timezone: props.timezone,
        operators: props.operators
      })
      setCheckMessage({ kind: 'ok', text: 'Mükerrer kayıt listesi indirildi.' })
    } catch (e) {
      setCheckMessage({ kind: 'error', text: e instanceof Error ? e.message : 'Mükerrer kayıt listesi üretilemedi.' })
    }
  }

  async function downloadRaw() {
    const all = props.records.filter(
      (record) => record.evidenceId === group.id || (!record.evidenceId && record.sourceFile === group.name)
    )
    const blob = await rawWorkbook(all, { timeZone: tz })
    const base = (group.name || 'kayitlar').replace(/\.[^.]+$/, '')
    downloadBlob(blob, `Ham-Veri-${base}.xlsx`)
  }

  const autoOperator = groupHat(group)?.operator || 'Bilinmiyor'
  const chosen = props.operators[group.id] || props.operators[group.name] || ''
  const fileSummary = useMemo(() => (group ? summarize(group.records) : null), [group])
  const reportReady = Boolean(props.profile.fullName.trim())

  return (
    <div className="grid">
      <Notice kind="info">
        Bu sayfa analiz içindir; raporu buradan da indirebilirsiniz. Eksik bilgi varsa{' '}
        <button className="link" onClick={props.onBack}>Başla</button> ekranına dönün. Saatler{' '}
        {props.timezone === 'UTC+3' ? 'Türkiye saatine' : 'UTC saatine'} göredir.
      </Notice>

      <Card
        title="Rapor indir"
        hint="Başla ekranındaki bilirkişi, dosya ve ölçüt bilgileriyle aynı rapor üretilir."
        actions={
          <>
            <button className="btn" disabled={reportBusy !== null || !reportReady} onClick={() => void downloadReport('report')}>
              {reportBusy === 'report' ? 'Hazırlanıyor…' : 'Raporu indir (DOCX)'}
            </button>
            <button className="btn" disabled={reportBusy !== null || !reportReady} onClick={() => void downloadReport('detail')}>
              {reportBusy === 'detail' ? 'Hazırlanıyor…' : 'Ayrıntılı döküm indir (DOCX)'}
            </button>
            <button className="btn" disabled={reportBusy !== null || !reportReady} onClick={() => void downloadReport('cover')}>
              {reportBusy === 'cover' ? 'Hazırlanıyor…' : 'Üstyazı indir (DOCX)'}
            </button>
          </>
        }
      >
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
        hint={`${fmtNumber(groups.length)} dosya · ${fmtNumber(summary.total)} kayıt`}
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
        {groups.length > 1 && (
          <div className="tabs" role="tablist" aria-label="Dosyalar">
            {groups.map((item, index) => (
              <button
                key={item.id}
                role="tab"
                aria-selected={index === fileIndex}
                className={`tab${index === fileIndex ? ' active' : ''}`}
                onClick={() => setFileIndex(index)}
              >
                {index + 1}. {groupLine(item, props.operators[item.id] || props.operators[item.name] || undefined)}
              </button>
            ))}
          </div>
        )}
        <div className="row" style={{ marginBottom: 10 }}>
          <div style={{ minWidth: 0 }}>
            <h3>{groupLine(group, chosen || undefined)}</h3>
            <p className="hint" style={{ margin: '4px 0 0' }}>Kaynak dosya: {group.name}</p>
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
              onChange={(event) => props.setOperator(group.id, event.target.value)}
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
              fmtNumber(fileIndex + 1),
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
              {fileSummary?.first ? fmtDateTime(fileSummary.first, tz) : '—'} –{' '}
              {fileSummary?.last ? fmtDateTime(fileSummary.last, tz) : '—'}.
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
            <Heatmap records={group.records} timezone={props.timezone} />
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
              sayısına göre. En çok görüşülen {NIGHT_EXCLUDE_TOP} numara bu listeye dahil edilmedi;{' '}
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

        {tab === 'longest' && (
          <>
            <p className="small" style={{ margin: '0 0 10px' }}>
              Süresi en uzun {LONGEST_TOP_COUNT} sesli görüşme. SMS ve veri kayıtları bu listeye girmez.
            </p>
            <DataTable
              headers={['#', 'Numara', 'Tarih', 'Saat', 'Süre (sn)', 'Görüşme aralığı']}
              rows={data.longestRecords.map((record, index) => [
                fmtNumber(index + 1),
                formatMsisdn(record.counterpart || '—'),
                fmtDate(record.start, tz),
                fmtTime(record.start, tz),
                fmtNumber(record.durationSec),
                fmtRange(record.start, record.durationSec, tz)
              ])}
              empty="Sesli görüşme bulunmuyor."
            />
          </>
        )}
      </Card>

      <Card
        title="Mükerrer kayıt listesi"
        hint="Dosyada okunamayan ya da iki kez yazılmış satırlar"
        collapsible
        actions={
          <button className="btn" onClick={downloadCheck}>
            Mükerrer kayıt listesini indir (DOCX)
          </button>
        }
      >
        {checkMessage && (
          <div style={{ marginBottom: 8 }}>
            <Notice kind={checkMessage.kind === 'ok' ? 'info' : 'danger'}>{checkMessage.text}</Notice>
          </div>
        )}
        <p className="small" style={{ margin: '0 0 6px' }}>
          Sayımlar:{' '}
          {dedupeActive(props.criteria)
            ? 'birebir aynı satırlar tek kayıt sayılıyor.'
            : 'dosyadaki tüm satırlar sayılıyor.'}{' '}
          Değiştirmek için Başla ekranındaki “Rapor ölçütleri” kartını kullanın.
        </p>

        {check.files.map((file) => (
          <p className="small" key={file.item.id} style={{ margin: '0 0 6px' }}>
            <strong>{file.item.name}</strong> · bildirilen {file.declared ? fmtNumber(file.declared) : '—'}
            {file.text !== null && <> · metinde {fmtNumber(file.text)} veri satırı</>} · okunan {fmtNumber(file.read)}
            {file.usedOcr && <> · <span className="cell-long">OCR ile okundu</span></>}
            {file.lost > 0 && (
              <>
                {' '}
                · <span className="cell-long">{fmtNumber(file.lost)} satır tabloya aktarılamadı</span>
              </>
            )}
            {file.declaredGap > 0 && (
              <> · dosya bildirimi {fmtNumber(file.declaredGap)} fazla</>
            )}
          </p>
        ))}

        {check.duplicates.length > 0 ? (
          <>
            <p className="small" style={{ margin: '10px 0 6px' }}>
              {fmtNumber(check.extra)} satır birebir tekrar ediyor ({fmtNumber(check.duplicates.length)} grup). En çok
              tekrar edenler:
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
          <p className="small" style={{ margin: '10px 0 0' }}>Birebir tekrar eden satır yok.</p>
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
