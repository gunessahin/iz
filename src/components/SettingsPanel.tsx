import { useState } from 'react'
import { fmtDateTime, fmtNumber } from '../lib/util'
import { APP_VERSION } from '../lib/version'
import { Card, Notice } from './ui'

interface Props {
  timezone: 'UTC' | 'UTC+3'
  setTimezone: (t: 'UTC' | 'UTC+3') => void
  onSave: () => Promise<void> | void
  onClear: () => Promise<void> | void
  lastSaved: string
  recordCount: number
  evidenceCount: number
}

export function SettingsPanel(props: Props) {
  const [msg, setMsg] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)

  async function save() {
    await props.onSave()
    setMsg('Kaydedildi.')
  }
  async function clear() {
    await props.onClear()
    setConfirmClear(false)
    setMsg('Tüm veriler bu cihazdan silindi.')
  }

  return (
    <div className="grid">
      {msg && <Notice kind="info">{msg}</Notice>}

      <Card title="Saat dilimi" hint="Kaynak verinin saat dilimi. Yanlış seçim zamanları kaydırır.">
        <div className="field" style={{ maxWidth: 320 }}>
          <label>Kaynak saat dilimi</label>
          <select className="select" aria-label="Kaynak saat dilimi" value={props.timezone}
            onChange={(e) => props.setTimezone(e.target.value as 'UTC' | 'UTC+3')}>
            <option value="UTC+3">UTC+3 (Türkiye saati)</option>
            <option value="UTC">UTC</option>
          </select>
          <span className="help">Emin değilseniz dosyanın üretildiği saati esas alın.</span>
        </div>
      </Card>

      <Card title="Veriler" hint="Yalnızca bu cihazda saklanır.">
        <div className="row">
          <button className="btn btn-primary" onClick={() => void save()}>Kaydet</button>
          <button className="btn btn-danger" onClick={() => setConfirmClear(true)}>Tüm verileri sil</button>
        </div>
        {confirmClear && (
          <div style={{ marginTop: 12 }}>
            <Notice kind="danger">
              Tüm dosyalar ve kayıtlar silinecek. Emin misiniz?
              <div className="row" style={{ marginTop: 10 }}>
                <button className="btn btn-danger" onClick={() => void clear()}>Evet, sil</button>
                <button className="btn" onClick={() => setConfirmClear(false)}>Vazgeç</button>
              </div>
            </Notice>
          </div>
        )}
      </Card>

      <Card title="Özet">
        <dl className="kv">
          <dt>Kayıt sayısı</dt><dd>{fmtNumber(props.recordCount)}</dd>
          <dt>Dosya sayısı</dt><dd>{fmtNumber(props.evidenceCount)}</dd>
          <dt>Son kayıt</dt><dd>{props.lastSaved ? fmtDateTime(props.lastSaved) : '—'}</dd>
          <dt>Sürüm</dt><dd>{APP_VERSION}</dd>
        </dl>
      </Card>
    </div>
  )
}
