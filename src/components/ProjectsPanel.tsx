import { useCallback, useEffect, useState } from 'react'
import { listProjects, type ProjectSummary } from '../lib/db'
import { fmtDateTime, fmtNumber } from '../lib/util'
import { Card, DataTable, Notice } from './ui'

interface Props {
  currentId: string
  currentName: string
  recordCount: number
  onRename: (name: string) => void
  onSave: () => Promise<void> | void
  onNew: () => Promise<void> | void
  onOpen: (id: string) => Promise<void> | void
  onDelete: (id: string) => Promise<void> | void
}

export function ProjectsPanel(props: Props) {
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const refresh = useCallback(async () => { setProjects(await listProjects()) }, [])
  useEffect(() => { void refresh() }, [refresh, props.currentId, props.recordCount])

  async function save() {
    setBusy(true)
    try { await props.onSave(); setMsg('Dosya kaydedildi.'); await refresh() } finally { setBusy(false) }
  }
  async function create() {
    setBusy(true)
    try { await props.onNew(); await refresh(); setMsg('Yeni dosya oluşturuldu.') } finally { setBusy(false) }
  }
  async function open(id: string) {
    setBusy(true)
    try { await props.onOpen(id) } finally { setBusy(false) }
  }
  async function remove(id: string, name: string) {
    if (!window.confirm(`"${name}" silinsin mi? Bu işlem geri alınamaz.`)) return
    setBusy(true)
    try { await props.onDelete(id); await refresh(); setMsg('Dosya silindi.') } finally { setBusy(false) }
  }

  return (
    <div className="grid">
      {msg && <Notice kind="info">{msg}</Notice>}

      <Card title="Aktif dosya" hint="Dosya adı yalnızca bu cihazda saklanır.">
        <div className="row">
          <input className="input" style={{ maxWidth: 420 }} aria-label="Dosya adı"
            value={props.currentName} onChange={(e) => props.onRename(e.target.value)} placeholder="Dosya adı" />
          <button className="btn btn-primary" onClick={() => void save()} disabled={busy}>Kaydet</button>
          <button className="btn" onClick={() => void create()} disabled={busy}>Yeni dosya</button>
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <span className="small">{fmtNumber(props.recordCount)} kayıt</span>
        </div>
      </Card>

      <Card title="Kayıtlı dosyalar" hint="Aynı cihazda birden fazla dosya saklayabilirsiniz.">
        <DataTable
          headers={['Dosya', 'Son kayıt', 'Kayıt sayısı', 'İşlem']}
          rows={projects.map((p) => [
            <span>{p.name}{p.id === props.currentId ? ' · aktif' : ''}</span>,
            fmtDateTime(p.updatedAt),
            fmtNumber(p.recordCount),
            <span className="row" style={{ gap: 6 }}>
              <button className="btn btn-sm" onClick={() => void open(p.id)} disabled={busy || p.id === props.currentId}>Aç</button>
              <button className="btn btn-sm btn-danger" onClick={() => void remove(p.id, p.name)} disabled={busy}>Sil</button>
            </span>
          ])}
          empty="Henüz kayıtlı dosya yok."
        />
      </Card>

      <Notice kind="info">
        Veriler yalnızca bu cihazda (tarayıcı deposu) tutulur. Başka bir dosya açmadan önce mevcut dosya otomatik kaydedilir.
      </Notice>
    </div>
  )
}
