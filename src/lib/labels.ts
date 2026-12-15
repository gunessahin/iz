import type { Direction, RecordType } from '../types'

export const DIRECTION_LABELS: Record<Direction, string> = {
  MO: 'Giden',
  'SMS-MO': 'Giden',
  MT: 'Gelen',
  'SMS-MT': 'Gelen',
  DATA: 'Veri',
  UNKNOWN: 'Bilinmiyor'
}

export const TYPE_LABELS: Record<RecordType, string> = {
  VOICE: 'Arama',
  SMS: 'SMS',
  DATA: 'Veri',
  OTHER: 'Diğer'
}

/** Dosyaya yazılan ham tür adı; ekran/rapor diliyle aynı değildir. */
export const RAW_TYPE_LABELS: Record<RecordType, string> = {
  VOICE: 'Sesli',
  SMS: 'SMS',
  DATA: 'Veri',
  OTHER: 'Diğer'
}

export function directionLabel(direction: Direction): string {
  return DIRECTION_LABELS[direction] || DIRECTION_LABELS.UNKNOWN
}

export function typeLabel(type: RecordType): string {
  return TYPE_LABELS[type] || TYPE_LABELS.OTHER
}
