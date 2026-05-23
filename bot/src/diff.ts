import { colIndexToLetter, parseA1Origin } from "./google/sheets.js";

export interface CellChange {
  a1: string;
  before: string;
  after: string;
}

export function diffGrids(
  prev: string[][],
  next: string[][],
  originA1?: string | null,
  maxChanges = 1000,
): CellChange[] {
  const origin = parseA1Origin(originA1);
  const out: CellChange[] = [];
  const rows = Math.max(prev.length, next.length);
  for (let r = 0; r < rows; r++) {
    const pr = prev[r] ?? [];
    const nr = next[r] ?? [];
    const cols = Math.max(pr.length, nr.length);
    if (cols === 0) continue;
    for (let c = 0; c < cols; c++) {
      const pv = pr[c] ?? "";
      const nv = nr[c] ?? "";
      if (pv === nv) continue;
      const absRow = origin.row + r + 1;
      const absCol = colIndexToLetter(origin.col + c);
      out.push({ a1: `${absCol}${absRow}`, before: pv, after: nv });
      if (out.length >= maxChanges) return out;
    }
  }
  return out;
}
