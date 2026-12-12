import type { CommunicationRecord } from '../types'
import { summarize } from '../lib/analyze'
import {
  LONGEST_CALL_COUNT,
  NIGHT_EXCLUDE_TOP,
  NIGHT_TOP_COUNT,
  bulguCounts,
  fmtHour,
  longestCallRows,
  topCounterpartRows,
  topNightRows,
  type ReportCriteria
} from '../lib/criteria'
import { groupBySourceFile, groupLine } from '../lib/group'
import { fmtDate, fmtDateTime, fmtDuration, fmtNumber } from '../lib/util'
import { Heatmap } from './Heatmap'
import { Card, DataTable, Notice } from './ui'

interface Props {
  records: CommunicationRecord[]
  criteria: ReportCriteria
  timezone: 'UTC' | 'UTC+3'
  onBack: () => void
}

export function Findings(props: Props) {
  const tz = props.timezone === 'UTC+3' ? 'Europe/Istanbul' : 'UTC'
  const groups = groupBySourceFile(props.records)
  const summary = summarize(props.records)

  if (!props.records.length) {
    return (
      <Card title="Bulgular" hint="Yüklediğiniz dosyaların analizi burada görünür.">
        <Notice kind="info">
          Henüz dosya yok. <button className="link" onClick={props.onBack}>Başla</button> ekranından dosya bırakın;
          analiz bu sayfada otomatik oluşur.
        </Notice>
      </Card>
    )
  }

  return (
    <div className="grid">
      <Notice kind="info">
        Bu sayfa yalnızca gösterim içindir; rapor indirmek için <button className="link" onClick={props.onBack}>Başla</button> ekranını kullanın.
        Saatler {props.timezone === 'UTC+3' ? 'Türkiye saatine' : 'UTC saatine'} göredir.
      </Notice>

      {groups.length > 1 && (
        <Card title="Genel özet" hint={`${fmtNumber(groups.length)} dosya · ${fmtNumber(summary.total)} kayıt`}>
          <DataTable
            headers={['Toplam kayıt', 'Arama', 'SMS', 'Veri', 'Toplam süre', 'Tarih aralığı']}
            rows={[[
              fmtNumber(summary.total),
              fmtNumber(summary.voice),
              fmtNumber(summary.sms),
              fmtNumber(summary.data),
              fmtDuration(summary.totalDuration),
              `${summary.first ? fmtDateTime(summary.first, tz) : '—'} – ${summary.last ? fmtDateTime(summary.last, tz) : '—'}`
            ]]}
          />
        </Card>
      )}

      {groups.map((group, index) => {
        const counts = bulguCounts(group.records, props.criteria, tz)
        const fileSummary = summarize(group.records)
        const counterpartRows = topCounterpartRows(group.records, props.criteria, tz)
        const nightRows = topNightRows(group.records, props.criteria, tz)
        const longestRows = longestCallRows(group.records)

        return (
          <Card
            key={group.name}
            title={`${groups.length > 1 ? `${index + 1}. ` : ''}${groupLine(group)}`}
            hint={`Kaynak dosya: ${group.name}`}
          >
            <DataTable
              headers={['Toplam kayıt', 'Arama', 'SMS', 'Veri', 'Gece', `Uzun (> ${fmtNumber(props.criteria.longCallSec)} sn)`]}
              rows={[[
                fmtNumber(counts.total),
                fmtNumber(counts.voice),
                fmtNumber(counts.sms),
                fmtNumber(counts.data),
                fmtNumber(counts.night),
                fmtNumber(counts.long)
              ]]}
            />
            <p className="small" style={{ margin: '10px 0 0' }}>
              Gece: {fmtHour(props.criteria.nightStart)}–{fmtHour(props.criteria.nightEnd)} aralığındaki arama ve SMS sayısı.
              Uzun: süresi {fmtDuration(props.criteria.longCallSec)} değerini aşan sesli arama sayısı.
              Tarih aralığı {fileSummary.first ? fmtDateTime(fileSummary.first, tz) : '—'} –{' '}
              {fileSummary.last ? fmtDateTime(fileSummary.last, tz) : '—'}; toplam süre {fmtDuration(fileSummary.totalDuration)};
              giden/gelen {fmtNumber(fileSummary.mo)}/{fmtNumber(fileSummary.mt)}.
            </p>

            <Heatmap records={group.records} timezone={props.timezone} />

            <h3 style={{ marginTop: 22 }}>En çok görüşülen numaralar</h3>
            <p className="small" style={{ margin: '0 0 8px' }}>
              En sık görüşülen {fmtNumber(props.criteria.topCount)} numara · gece {fmtHour(props.criteria.nightStart)}–
              {fmtHour(props.criteria.nightEnd)} · uzun görüşme eşiği {fmtDuration(props.criteria.longCallSec)} üzeri.
            </p>
            <DataTable
              headers={['Numara', 'Arama', 'SMS', 'Toplam sn', 'Gece', 'Uzun', 'İlk', 'Son']}
              rows={counterpartRows.map((row) => [
                row.number,
                fmtNumber(row.callCount),
                fmtNumber(row.smsCount),
                fmtNumber(row.totalDuration),
                fmtNumber(row.nightCount),
                fmtNumber(row.longCount),
                fmtDate(row.first, tz),
                fmtDate(row.last, tz)
              ])}
            />

            <h3 style={{ marginTop: 22 }}>Gece görüşmeleri (ilk 5 numara hariç)</h3>
            <p className="small" style={{ margin: '0 0 8px' }}>
              Gece {fmtHour(props.criteria.nightStart)}–{fmtHour(props.criteria.nightEnd)} aralığındaki arama ve SMS toplamına göre
              sıralanan numaralar (en fazla {fmtNumber(NIGHT_TOP_COUNT)}; en çok görüşülen ilk {fmtNumber(NIGHT_EXCLUDE_TOP)} numara hariç).
            </p>
            <DataTable
              headers={['Numara', 'Arama', 'SMS', 'Toplam sn']}
              rows={nightRows.map((row) => [
                row.number,
                fmtNumber(row.callCount),
                fmtNumber(row.smsCount),
                fmtNumber(row.totalDuration)
              ])}
              empty="İlk 5 numara dışında gece görüşmesi bulunmuyor."
            />

            <h3 style={{ marginTop: 22 }}>En çok konuşma süresi olan 10 kayıt</h3>
            <p className="small" style={{ margin: '0 0 8px' }}>
              Konuşma süresine göre en uzun {fmtNumber(Math.min(LONGEST_CALL_COUNT, longestRows.length))} sesli arama.
            </p>
            <DataTable
              headers={['Numara', 'Başlangıç', 'Süre (sn)']}
              rows={longestRows.map((row) => [row.number || '—', fmtDateTime(row.start, tz), fmtNumber(row.durationSec)])}
            />
          </Card>
        )
      })}
    </div>
  )
}
