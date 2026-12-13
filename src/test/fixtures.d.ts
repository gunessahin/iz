declare module '*/fixtures.mjs' {
  export const PASSWORD: string
  export const ROW_COUNT: number
  export const PRIMARY: string
  export const TOP: string
  export const XLSX_NAME: string
  export const ENCRYPTED_NAME: string
  export const PDF_NAME: string
  export function ensureFixtures(): Promise<{ dir: string; xlsx: string; encrypted: string; pdf: string }>
}
