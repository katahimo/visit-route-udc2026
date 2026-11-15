// GTFS の CSV（UTF-8・BOM 付きもある）を読む。引用符の中のカンマ・改行・「""」に対応する（RFC 4180）。純粋な関数
// lib/csv の parseCsv は区切りの見分け・文字コードの判定までする画面向けのもので、計算の層からは使えないため、GTFS 用に小さく持つ

const QUOTE = 34;
const COMMA = 44;
const LF = 10;
const CR = 13;

/** CSV の文字 → 行と値。改行は CRLF・LF・CR。空行は落とす。先頭の BOM は外す */
export function parseCsvRows(text: string): string[][] {
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let i = 0;
  const n = s.length;
  const endRow = () => {
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
  };
  while (i <= n) {
    if (i === n) {
      if (row.length > 0) endRow();
      break;
    }
    if (s.charCodeAt(i) === QUOTE) {
      // 引用符の値：次の単独の「"」まで（「""」は「"」）
      let cell = '';
      let j = i + 1;
      for (;;) {
        const q = s.indexOf('"', j);
        if (q < 0) {
          cell += s.slice(j);
          j = n;
          break;
        }
        cell += s.slice(j, q);
        if (s.charCodeAt(q + 1) === QUOTE) {
          cell += '"';
          j = q + 2;
        } else {
          j = q + 1;
          break;
        }
      }
      // 閉じた引用符のあとの余りは値に足す（壊れた行でも読み進める）
      let k = j;
      while (k < n && s.charCodeAt(k) !== COMMA && s.charCodeAt(k) !== LF && s.charCodeAt(k) !== CR) k++;
      row.push(cell + s.slice(j, k));
      i = k;
    } else {
      let k = i;
      while (k < n && s.charCodeAt(k) !== COMMA && s.charCodeAt(k) !== LF && s.charCodeAt(k) !== CR) k++;
      row.push(s.slice(i, k));
      i = k;
    }
    const c = s.charCodeAt(i);
    if (c === COMMA) {
      i++;
      if (i === n) row.push('');
    } else if (c === CR || c === LF) {
      i += c === CR && s.charCodeAt(i + 1) === LF ? 2 : 1;
      endRow();
    }
  }
  return rows;
}

/** 見出しのある CSV：列の名前 → 番号を引く get と、見出しを除いた行 */
export type CsvTable = { rows: string[][]; col: (name: string) => number };

/** 見出しのある CSV を読む（列の名前は前後の空白を除く。無い列は -1） */
export function csvTable(text: string): CsvTable {
  const all = parseCsvRows(text);
  const header = (all[0] ?? []).map((h) => h.trim());
  return { rows: all.slice(1), col: (name) => header.indexOf(name) };
}

/** 行の値（列が無い・値が無いときは ''。前後の空白を除く） */
export const cellOf = (row: readonly string[], col: number): string => (col < 0 ? '' : (row[col] ?? '').trim());
