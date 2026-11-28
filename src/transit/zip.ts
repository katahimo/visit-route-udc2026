// 最小の zip 読み（GTFS の feed.zip を開く）。依存を足さず、ブラウザ・Node 22 標準の DecompressionStream('deflate-raw') で解く。
// 中央ディレクトリを読み、無圧縮（0）と deflate（8）だけを扱う（ZIP64・暗号化・分割は扱わない）。純粋な関数

/** zip を読めないとき（形が違う・知らない圧縮・壊れている） */
export class ZipError extends Error {}

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
/** 終わりの記録（EOCD）の大きさ（注釈を除く）と、注釈の最大 */
const EOCD_SIZE = 22;
const COMMENT_MAX = 0xffff;

/** deflate-raw を解く（DecompressionStream。書き込みは待たず、読み終わりを待つ＝詰まらない） */
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter();
  // 失敗は読む側（arrayBuffer）に出るので、ここでは握りつぶす
  w.write(data as Uint8Array<ArrayBuffer>).catch(() => {});
  w.close().catch(() => {});
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}

/** 終わりの記録の位置（末尾から署名を探す。無ければ -1） */
function findEocd(view: DataView): number {
  const min = Math.max(0, view.byteLength - EOCD_SIZE - COMMENT_MAX);
  for (let i = view.byteLength - EOCD_SIZE; i >= min; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) return i;
  }
  return -1;
}

/** 入れ物の中のファイル名（フォルダを除いた名前。GTFS はフォルダごと固めたものがある） */
const baseName = (name: string): string => name.slice(name.lastIndexOf('/') + 1);

/**
 * zip のバイト列 → ファイル名（フォルダを除いた名前）→ 中身。wanted を渡せば、その名前のものだけ解く。
 * フォルダ・同じ名前の2つ目は飛ばす。形が違えば ZipError
 */
export async function readZip(bytes: Uint8Array, wanted?: (name: string) => boolean): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = bytes.byteLength >= EOCD_SIZE ? findEocd(view) : -1;
  if (eocd < 0) throw new ZipError('zip の終わりの記録がありません');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const names = new TextDecoder();
  const out = new Map<string, Uint8Array>();
  for (let n = 0; n < count; n++) {
    if (p + 46 > bytes.byteLength || view.getUint32(p, true) !== CENTRAL_SIG)
      throw new ZipError('zip の目次が壊れています');
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = baseName(names.decode(bytes.subarray(p + 46, p + 46 + nameLen)));
    p += 46 + nameLen + extraLen + commentLen;
    if (name === '' || out.has(name) || (wanted && !wanted(name))) continue;
    if (local + 30 > bytes.byteLength || view.getUint32(local, true) !== LOCAL_SIG)
      throw new ZipError('zip のファイルの見出しが壊れています');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + compSize > bytes.byteLength) throw new ZipError('zip が途中で切れています');
    const raw = bytes.subarray(start, start + compSize);
    if (method === 0) out.set(name, raw.slice());
    else if (method === 8) {
      try {
        out.set(name, await inflateRaw(raw));
      } catch {
        throw new ZipError(`zip の ${name} を解けません`);
      }
    } else throw new ZipError(`zip の圧縮の形（${method}）は読めません`);
  }
  return out;
}
