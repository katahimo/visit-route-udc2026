// 地点ごとの「行き先の番号の集まり」を bit の列にして base64 の文字にする・戻す（公共交通の表の「公共交通で行けない」組の印。ADR-0116）。純粋な関数
// 1行は地点の数 N の bit（番号 j は j>>3 バイト目の j&7 bit）。N=500 でも1行 84 文字で、行けない組が多い地域でも少ない地域でも大きさが変わらない

/** 番号の集まり（0〜n−1）→ base64 の文字。空なら ''（長さ 0） */
export function encodeMarks(marked: Iterable<number>, n: number): string {
  const bytes = new Uint8Array(Math.ceil(n / 8));
  let any = false;
  for (const j of marked) {
    if (j < 0 || j >= n) continue;
    bytes[j >> 3]! |= 1 << (j & 7);
    any = true;
  }
  if (!any) return '';
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/** base64 の文字 → bit の列（読めない文字は空とみる。番号が列より先なら印なし） */
export function decodeMarks(code: string): Uint8Array {
  if (code === '') return new Uint8Array(0);
  try {
    const s = atob(code);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  } catch {
    return new Uint8Array(0);
  }
}

/** bit の列に番号 j の印があるか */
export function hasMark(bits: Uint8Array, j: number): boolean {
  const b = bits[j >> 3];
  return b !== undefined && (b & (1 << (j & 7))) !== 0;
}
