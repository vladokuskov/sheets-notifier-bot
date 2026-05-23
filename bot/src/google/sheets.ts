export interface SheetTab {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetInfo {
  spreadsheetId: string;
  title: string;
  sheets: SheetTab[];
}

export async function getSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
): Promise<SpreadsheetInfo> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties(title),sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))`,
    { headers: { authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) throw new Error(`sheets.get failed: ${res.status} ${await res.text()}`);
  const j = (await res.json()) as {
    properties: { title: string };
    sheets: {
      properties: {
        sheetId: number;
        title: string;
        gridProperties?: { rowCount: number; columnCount: number };
      };
    }[];
  };
  return {
    spreadsheetId,
    title: j.properties.title,
    sheets: j.sheets.map((s) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
      rowCount: s.properties.gridProperties?.rowCount ?? 0,
      columnCount: s.properties.gridProperties?.columnCount ?? 0,
    })),
  };
}

export async function getValues(
  accessToken: string,
  spreadsheetId: string,
  a1Range: string,
): Promise<string[][]> {
  const url =
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/` +
    `${encodeURIComponent(a1Range)}?valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS`;
  const res = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`sheets.values.get failed: ${res.status} ${await res.text()}`);
  const j = (await res.json()) as { values?: string[][] };
  return j.values ?? [];
}

export function rangeForTab(sheetTitle: string, a1?: string | null): string {
  const q = sheetTitle.includes("'") ? sheetTitle.replace(/'/g, "''") : sheetTitle;
  const quoted = `'${q}'`;
  return a1 && a1.trim() ? `${quoted}!${a1.trim()}` : quoted;
}

export function isValidA1(s: string): boolean {
  return /^[A-Z]+\d+(:[A-Z]+\d+)?$/i.test(s.trim());
}

export function colIndexToLetter(n: number): string {
  let s = "";
  n = n + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function parseA1Origin(a1?: string | null): { row: number; col: number } {
  if (!a1) return { row: 0, col: 0 };
  const m = a1.match(/^([A-Z]+)(\d+)/i);
  if (!m) return { row: 0, col: 0 };
  const letters = m[1]!.toUpperCase();
  const row = Number(m[2]) - 1;
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return { row, col: col - 1 };
}
