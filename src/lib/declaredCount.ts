const COUNT_LABEL =
  /(TESP[İI]T\s+ED[İI]LEN\s+KAYIT\s+SAYISI|TESB[İI]T\s+ED[İI]LEN\s+KAYIT\s+SAYISI|DOSYANIN\s+B[İI]LD[İI]RD[İI][ĞG][İI]\s+KAYIT\s+SAYISI|DOSYADA\s+B[İI]LD[İI]R[İI]LEN\s+KAYIT\s+SAYISI|B[İI]LD[İI]R[İI]LEN\s+KAYIT\s+SAYISI|TOPLAM\s+KAYIT\s+SAYISI|TOPLAM\s+KAYIT|KAYIT\s+SAYISI|KAYIT\s+ADED[İI])/i

function toCount(raw: string): number | undefined {
  const value = Number(raw.replace(/[.,]/g, ''))
  return Number.isFinite(value) ? value : undefined
}

function countAfterLabel(line: string): number | undefined {
  const label = COUNT_LABEL.exec(line)
  if (!label) return undefined
  const number = /(\d[\d.,]*)/.exec(line.slice(label.index + label[0].length))
  return number ? toCount(number[1]) : undefined
}

function pureNumber(line: string): number | undefined {
  const match = /^\s*(\d[\d.,]*)\s*$/.exec(line)
  return match ? toCount(match[1]) : undefined
}

/** Dosyanın kendi bildirdiği kayıt sayısını ("TESPİT EDİLEN KAYIT SAYISI" gibi) okur. */
export function extractDeclaredCountFromLines(lines: string[]): number | undefined {
  for (const line of lines) {
    const count = countAfterLabel(line)
    if (count !== undefined) return count
  }
  for (let index = 0; index < lines.length; index++) {
    if (!COUNT_LABEL.test(lines[index])) continue
    const count = pureNumber(lines[index + 1] || '')
    if (count !== undefined) return count
  }
  return undefined
}

export function extractDeclaredCountFromRows(rows: string[][]): number | undefined {
  return extractDeclaredCountFromLines(rows.map((row) => row.join(' ')))
}
