import Dexie, { type Table } from 'dexie'
import type { ProjectSnapshot, ReportPreset } from '../types'

interface SnapshotRow {
  id: string
  data: ProjectSnapshot
}

export interface ProjectRow {
  id: string
  name: string
  data: ProjectSnapshot
  updatedAt: string
}

export interface ProjectSummary {
  id: string
  name: string
  updatedAt: string
  recordCount: number
}

class HtsDb extends Dexie {
  snapshots!: Table<SnapshotRow, string>
  projects!: Table<ProjectRow, string>
  presets!: Table<ReportPreset, string>
  constructor() {
    super('bilirkisi-rapor')
    this.version(1).stores({ snapshots: 'id' })
    this.version(2).stores({ snapshots: 'id', projects: 'id, updatedAt' })
    this.version(3).stores({ snapshots: 'id', projects: 'id, updatedAt', presets: 'id, updatedAt' })
  }
}

export const db = new HtsDb()

/** Eski tek proje kaydı (v0.1–v0.3) — yalnızca geçiş için okunur. */
export async function loadSnapshot(): Promise<ProjectSnapshot | null> {
  const row = await db.snapshots.get('current')
  return row?.data ?? null
}

export async function saveProject(id: string, name: string, snapshot: ProjectSnapshot): Promise<void> {
  await db.projects.put({ id, name, data: snapshot, updatedAt: snapshot.savedAt })
}

export async function loadProject(id: string): Promise<ProjectRow | null> {
  return (await db.projects.get(id)) ?? null
}

export async function deleteProject(id: string): Promise<void> {
  await db.projects.delete(id)
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const rows = await db.projects.toArray()
  return rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      updatedAt: r.updatedAt,
      recordCount: r.data.records?.length ?? 0
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function listProjectRows(): Promise<ProjectRow[]> {
  const rows = await db.projects.toArray()
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function clearAllProjects(): Promise<void> {
  await db.projects.clear()
  await db.snapshots.clear()
}

export async function savePreset(preset: ReportPreset): Promise<void> {
  await db.presets.put(preset)
}

export async function listPresets(): Promise<ReportPreset[]> {
  const rows = await db.presets.toArray()
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function deletePreset(id: string): Promise<void> {
  await db.presets.delete(id)
}
