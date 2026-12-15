import { useCallback, useEffect, useRef, useState } from 'react'
import type { AuditEntry, CaseInfo, EvidenceMeta, ExpertProfile, CommunicationRecord, ProjectSnapshot } from './types'
import { clearAllProjects, deleteProject, loadProject, saveProject } from './lib/db'
import { DEFAULT_CRITERIA, type ReportCriteria } from './lib/criteria'
import { newId, sha256Hex } from './lib/util'
import { SimpleFlow } from './components/SimpleFlow'
import { Findings } from './components/Findings'
import { ProjectsPanel } from './components/ProjectsPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { UpdateBanner } from './components/UpdateBanner'
import { APP_VERSION } from './lib/version'

type NavKey = 'basla' | 'bulgular' | 'projeler' | 'ayarlar'

const NAV: Array<{ key: NavKey; label: string; icon: string }> = [
  { key: 'basla', label: 'Başla', icon: '▶' },
  { key: 'bulgular', label: 'Bulgular', icon: '▤' },
  { key: 'projeler', label: 'Projeler', icon: '▣' },
  { key: 'ayarlar', label: 'Ayarlar', icon: '⚙' }
]

const PAGE: Record<NavKey, { title: string; sub: string }> = {
  basla: { title: 'Başla', sub: 'Bilgilerinizi girin, dosyayı bırakın, raporu indirin' },
  bulgular: { title: 'Bulgular', sub: 'Yüklenen dosyaların analizi — rapor almadan görebilirsiniz' },
  projeler: { title: 'Projeler', sub: 'Dosyaları ayrı ayrı saklayın' },
  ayarlar: { title: 'Ayarlar', sub: 'Saat dilimi, kayıt ve gizlilik' }
}

const DEFAULT_PROFILE: ExpertProfile = {
  fullName: '',
  sicilNo: '',
  title: '',
  field: '',
  institution: ''
}

const DEFAULT_CASE: CaseInfo = {
  court: '',
  fileNo: '',
  plaintiff: '',
  plaintiffRep: '',
  defendant: '',
  defendantRep: '',
  caseDate: '',
  caseSubject: '',
  assignmentDate: '',
  deadline: '',
  reportDate: '',
  assignmentSubject: '',
  material: ''
}

const LEGACY_CASE_KEYS: Record<string, keyof CaseInfo> = {
  authority: 'court',
  parties: 'plaintiff',
  crimeDate: 'caseDate',
  deadlineDays: 'deadline',
  subject: 'assignmentSubject'
}

function normalizeCase(raw: unknown): CaseInfo {
  const source = { ...(raw as Record<string, string> | undefined) }
  for (const [legacy, key] of Object.entries(LEGACY_CASE_KEYS)) {
    if (source[key] === undefined && source[legacy] !== undefined) source[key] = source[legacy]
  }
  return { ...DEFAULT_CASE, ...source } as CaseInfo
}

const LS_PROFILE = 'rapor.profile'
const LS_CASE = 'rapor.case'
const LS_TZ = 'rapor.tz'
const LS_CRITERIA = 'rapor.criteria'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback
  } catch {
    return fallback
  }
}

async function appendAudit(prev: AuditEntry[], action: string, detail: string): Promise<AuditEntry[]> {
  const seq = prev.length + 1
  const at = new Date().toISOString()
  const prevHash = prev.length ? prev[prev.length - 1].hash : 'GENESIS'
  const hash = await sha256Hex(`${seq}|${at}|${action}|${detail}|${prevHash}`)
  return [...prev, { seq, at, action, detail, prevHash, hash }]
}

export function App() {
  const [nav, setNav] = useState<NavKey>('basla')
  const mainRef = useRef<HTMLElement>(null)
  const [projectId, setProjectId] = useState(() => localStorage.getItem('rapor.projectId') || '')
  const [projectName, setProjectName] = useState(() => localStorage.getItem('rapor.projectName') || 'Yeni Dosya')
  const [profile, setProfile] = useState<ExpertProfile>(() => readJson(LS_PROFILE, DEFAULT_PROFILE))
  const [caseInfo, setCaseInfo] = useState<CaseInfo>(() => normalizeCase(readJson(LS_CASE, DEFAULT_CASE)))
  const [timezone, setTimezone] = useState<'UTC' | 'UTC+3'>(() => (localStorage.getItem(LS_TZ) === 'UTC' ? 'UTC' : 'UTC+3'))
  const [criteria, setCriteria] = useState<ReportCriteria>(() => readJson(LS_CRITERIA, DEFAULT_CRITERIA))
  const [records, setRecords] = useState<CommunicationRecord[]>([])
  const [operators, setOperators] = useState<Record<string, string>>({})
  const [evidence, setEvidence] = useState<EvidenceMeta[]>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [lastSaved, setLastSaved] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)

  useEffect(() => { localStorage.setItem(LS_PROFILE, JSON.stringify(profile)) }, [profile])
  useEffect(() => { localStorage.setItem(LS_CASE, JSON.stringify(caseInfo)) }, [caseInfo])
  useEffect(() => { localStorage.setItem(LS_TZ, timezone) }, [timezone])
  useEffect(() => { localStorage.setItem(LS_CRITERIA, JSON.stringify(criteria)) }, [criteria])
  useEffect(() => { if (projectId) localStorage.setItem('rapor.projectId', projectId) }, [projectId])
  useEffect(() => { localStorage.setItem('rapor.projectName', projectName) }, [projectName])

  const applySnapshot = useCallback((snap: ProjectSnapshot) => {
    setProfile(snap.profile || DEFAULT_PROFILE)
    setCaseInfo(normalizeCase(snap.caseInfo))
    setRecords(snap.records || [])
    setOperators(snap.operators || {})
    setEvidence(snap.evidence || [])
    setAudit(snap.audit || [])
    if (snap.timezone) setTimezone(snap.timezone)
    if (snap.criteria) setCriteria({ ...DEFAULT_CRITERIA, ...snap.criteria })
    setLastSaved(snap.savedAt || '')
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const currentId = localStorage.getItem('rapor.projectId')
        if (currentId) {
          const row = await loadProject(currentId)
          if (row && !cancelled) {
            applySnapshot(row.data)
            setProjectId(row.id)
            setProjectName(row.name)
            setLoaded(true)
            return
          }
        }
        if (!cancelled) {
          const id = newId()
          setProjectId(id)
          localStorage.setItem('rapor.projectId', id)
          setLoaded(true)
        }
      } catch {
        if (!cancelled) setLoaded(true)
      }
    })()
    return () => { cancelled = true }
  }, [applySnapshot])

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  const navFocusReady = useRef(false)
  useEffect(() => {
    if (!navFocusReady.current) { navFocusReady.current = true; return }
    mainRef.current?.focus({ preventScroll: true })
  }, [nav])

  const saveNow = useCallback(async () => {
    if (!projectId) return
    const snap: ProjectSnapshot = {
      version: 1,
      operators,
      profile,
      caseInfo,
      records,
      evidence,
      audit,
      timezone,
      criteria,
      savedAt: new Date().toISOString()
    }
    await saveProject(projectId, projectName, snap)
    setLastSaved(snap.savedAt)
  }, [projectId, projectName, profile, caseInfo, records, evidence, audit, operators, timezone, criteria])

  useEffect(() => {
    if (!loaded) return
    const timer = setTimeout(() => { void saveNow() }, 1500)
    return () => clearTimeout(timer)
  }, [loaded, saveNow])

  const handleRemoveEvidence = useCallback(async (evidenceId: string) => {
    const removed = evidence.find((item) => item.id === evidenceId)
    setRecords((prev) =>
      prev.filter(
        (record) =>
          record.evidenceId !== evidenceId &&
          !(
            !record.evidenceId &&
            (record.sourceFile === evidenceId || (removed?.name && record.sourceFile === removed.name))
          )
      )
    )
    setEvidence((prev) => prev.filter((item) => item.id !== evidenceId))
    setOperators((prev) => {
      const next = { ...prev }
      delete next[evidenceId]
      const nameStillUsed = evidence.some((item) => item.id !== evidenceId && item.name === removed?.name)
      if (removed?.name && !nameStillUsed) delete next[removed.name]
      return next
    })
    const next = await appendAudit(audit, 'Dosya kaldırma', removed?.name || evidenceId)
    setAudit(next)
  }, [audit, evidence])

  const handleImport = useCallback(async (newRecords: CommunicationRecord[], meta: EvidenceMeta) => {
    setRecords((prev) => [...prev, ...newRecords.map((record) => ({ ...record, sourceFile: meta.name }))])
    setEvidence((prev) => [...prev, meta])
    const next = await appendAudit(audit, 'Dosya içe aktarma', `${meta.name} · ${newRecords.length} kayıt · SHA-256 ${meta.sha256.slice(0, 12)}…`)
    setAudit(next)
  }, [audit])

  const handleNewProject = useCallback(async () => {
    await saveNow()
    const id = newId()
    setProjectId(id)
    setProjectName('Yeni Dosya')
    localStorage.setItem('rapor.projectId', id)
    localStorage.setItem('rapor.projectName', 'Yeni Dosya')
    setCaseInfo(DEFAULT_CASE)
    setRecords([])
    setOperators({})
    setEvidence([])
    setAudit([])
    setLastSaved('')
    setNav('basla')
  }, [saveNow])

  const handleOpenProject = useCallback(async (id: string) => {
    if (id !== projectId) await saveNow()
    const row = await loadProject(id)
    if (!row) return
    applySnapshot(row.data)
    setProjectId(row.id)
    setProjectName(row.name)
    localStorage.setItem('rapor.projectId', row.id)
    localStorage.setItem('rapor.projectName', row.name)
    setNav('basla')
  }, [projectId, saveNow, applySnapshot])

  const handleDeleteProject = useCallback(async (id: string) => {
    await deleteProject(id)
    if (id !== projectId) return
    const nextId = newId()
    setProjectId(nextId)
    setProjectName('Yeni Dosya')
    localStorage.setItem('rapor.projectId', nextId)
    localStorage.setItem('rapor.projectName', 'Yeni Dosya')
    setCaseInfo(DEFAULT_CASE)
    setRecords([])
    setOperators({})
    setEvidence([])
    setAudit([])
    setLastSaved('')
  }, [projectId])

  const handleClear = useCallback(async () => {
    await clearAllProjects()
    const id = newId()
    setProjectId(id)
    setProjectName('Yeni Dosya')
    localStorage.setItem('rapor.projectId', id)
    localStorage.setItem('rapor.projectName', 'Yeni Dosya')
    setProfile(DEFAULT_PROFILE)
    setCaseInfo(DEFAULT_CASE)
    setRecords([])
    setOperators({})
    setEvidence([])
    setAudit([])
    setLastSaved('')
    localStorage.removeItem(LS_PROFILE)
    localStorage.removeItem(LS_CASE)
  }, [])

  const page = PAGE[nav]

  return (
    <div className="app">
      <UpdateBanner />
      <a className="skip-link" href="#main-content">İçeriğe geç</a>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">
            <svg width="26" height="26" viewBox="0 0 512 512" aria-hidden="true">
              <rect width="512" height="512" rx="96" fill="#ffffff" opacity="0.12" />
              <rect x="140" y="300" width="70" height="120" rx="16" fill="#ffffff" />
              <rect x="230" y="240" width="70" height="180" rx="16" fill="#ffffff" />
              <rect x="320" y="170" width="70" height="250" rx="16" fill="#ffffff" />
            </svg>
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">Rapor Asistanı</div>
            <div className="brand-sub">Bilirkişi çalışma alanı</div>
            <div className="brand-sub" title={projectName} style={{ marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {projectName}
            </div>
          </div>
        </div>

        <nav className="nav" aria-label="Ana menü">
          {NAV.map((item) => (
            <button key={item.key} className={nav === item.key ? 'active' : ''}
              aria-current={nav === item.key ? 'page' : undefined}
              onClick={() => setNav(item.key)}>
              <span className="ico" aria-hidden="true">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div>
            <span className={`status-dot${online ? '' : ' offline'}`} />
            {online ? 'Çevrimiçi' : 'Çevrimdışı çalışıyor'}
          </div>
          <div style={{ marginTop: 6 }}>v{APP_VERSION} · Veriler yalnızca bu cihazda</div>
          <div style={{ marginTop: 6 }}>Rapor yazarı: bilirkişi</div>
        </div>
      </aside>

      <main ref={mainRef} id="main-content" className="main" tabIndex={-1}>
        <header className="topbar">
          <div>
            <h1 aria-live="polite">{page.title}</h1>
            <p className="sub">{page.sub}</p>
          </div>
          <div className="topbar-actions">
            <span className="badge" title={projectName}>{projectName}</span>
            <span className="badge">{records.length} kayıt</span>
            {!online && <span className="badge warn">Çevrimdışı</span>}
          </div>
        </header>

        <div className="content">
          {nav === 'basla' && (
            <SimpleFlow
              profile={profile}
              setProfile={setProfile}
              caseInfo={caseInfo}
              setCaseInfo={setCaseInfo}
              records={records}
              evidence={evidence}
              onRemoveEvidence={handleRemoveEvidence}
              timezone={timezone}
              criteria={criteria}
              setCriteria={setCriteria}
              operators={operators}
              onImport={handleImport}
              onOpenFindings={() => setNav('bulgular')}
            />
          )}
          {nav === 'bulgular' && (
            <Findings
              profile={profile}
              caseInfo={caseInfo}
              records={records}
              evidence={evidence}
              criteria={criteria}
              timezone={timezone}
              operators={operators}
              setOperator={(file, operator) => setOperators((prev) => ({ ...prev, [file]: operator }))}
              onBack={() => setNav('basla')}
            />
          )}
          {nav === 'projeler' && (
            <ProjectsPanel
              currentId={projectId}
              currentName={projectName}
              recordCount={records.length}
              onRename={setProjectName}
              onSave={saveNow}
              onNew={handleNewProject}
              onOpen={handleOpenProject}
              onDelete={handleDeleteProject}
            />
          )}
          {nav === 'ayarlar' && (
            <SettingsPanel
              timezone={timezone}
              setTimezone={setTimezone}
              onSave={saveNow}
              onClear={handleClear}
              lastSaved={lastSaved}
              recordCount={records.length}
              evidenceCount={evidence.length}
            />
          )}
        </div>
      </main>
    </div>
  )
}
