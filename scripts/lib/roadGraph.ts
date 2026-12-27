// 線のデータ（道路・バスの通る道・線路）を網にして、2か所の間のいちばん短い道を探す。
// build-seed-ride-paths.ts とテスト（src/transit/roadGraph.test.ts）が使う。画面では使わない
import type { LatLng } from '../../src/contracts/documents';
import { distanceMeters } from '../../src/domain/geo';

const M_PER_LAT = 111_320;

/** 点 p から線分 ab へ下ろした足と距離（m）。狭い範囲なので平面とみる */
function footOn(p: LatLng, a: LatLng, b: LatLng): { at: LatLng; meters: number } {
  const kx = M_PER_LAT * Math.cos((p.lat * Math.PI) / 180);
  const [ax, ay] = [(a.lng - p.lng) * kx, (a.lat - p.lat) * M_PER_LAT];
  const [dx, dy] = [(b.lng - a.lng) * kx, (b.lat - a.lat) * M_PER_LAT];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len));
  return {
    at: { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t },
    meters: Math.hypot(ax + dx * t, ay + dy * t),
  };
}

type Edge = { to: number; meters: number };

/** 小さい順に取り出す待ち行列 */
function heap() {
  const q: [number, number][] = [];
  const swap = (i: number, j: number) => {
    [q[i], q[j]] = [q[j]!, q[i]!];
  };
  return {
    push(cost: number, node: number) {
      let i = q.push([cost, node]) - 1;
      for (let up = (i - 1) >> 1; i > 0 && q[up]![0] > q[i]![0]; up = (i - 1) >> 1) {
        swap(i, up);
        i = up;
      }
    },
    pop(): [number, number] | undefined {
      const top = q[0];
      const last = q.pop();
      if (!top || !last || q.length === 0) return top;
      q[0] = last;
      for (let i = 0; ; ) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < q.length && q[l]![0] < q[m]![0]) m = l;
        if (r < q.length && q[r]![0] < q[m]![0]) m = r;
        if (m === i) return top;
        swap(i, m);
        i = m;
      }
    },
  };
}

/** 線の集まり → 網。同じ位置の点でつながる。離れた小さい網は捨て、いちばん大きい網だけを使う */
export class RoadGraph {
  readonly nodes: LatLng[] = [];
  private readonly edges: Edge[][] = [];
  private readonly segments: [number, number][] = [];

  constructor(lines: readonly (readonly LatLng[])[]) {
    const ids = new Map<string, number>();
    const idOf = (p: LatLng) => {
      const key = `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
      const id = ids.get(key) ?? this.add(p);
      ids.set(key, id);
      return id;
    };
    for (const line of lines)
      for (let i = 0; i + 1 < line.length; i++) {
        const [a, b] = [idOf(line[i]!), idOf(line[i + 1]!)];
        if (a === b) continue;
        this.link(a, b);
        this.segments.push([a, b]);
      }
    const main = this.mainPart();
    this.segments = this.segments.filter(([a]) => main.has(a));
  }

  private add(p: LatLng): number {
    this.edges.push([]);
    return this.nodes.push(p) - 1;
  }

  private link(a: number, b: number) {
    const meters = distanceMeters(this.nodes[a]!, this.nodes[b]!);
    this.edges[a]!.push({ to: b, meters });
    this.edges[b]!.push({ to: a, meters });
  }

  private mainPart(): Set<number> {
    const seen = new Set<number>();
    let best = new Set<number>();
    for (let s = 0; s < this.nodes.length; s++) {
      if (seen.has(s)) continue;
      const part = new Set([s]);
      for (const n of part) for (const e of this.edges[n]!) part.add(e.to);
      for (const n of part) seen.add(n);
      if (part.size > best.size) best = part;
    }
    return best;
  }

  /** いちばん近い線の上に点を足す。離れている距離も返す */
  snap(p: LatLng): { node: number; meters: number } {
    let best = { meters: Number.POSITIVE_INFINITY, at: p, i: -1 };
    this.segments.forEach(([a, b], i) => {
      const [x, y] = [this.nodes[a]!, this.nodes[b]!];
      const f = footOn(p, x, y);
      if (f.meters < best.meters) best = { ...f, i };
    });
    const [a, b] = this.segments[best.i]!;
    const node = this.add(best.at);
    this.link(a, node);
    this.link(node, b);
    // 線分を2つに分ける（同じ線分に2つ目の点を足しても、足した点を通る）
    this.segments[best.i] = [a, node];
    this.segments.push([node, b]);
    this.cut(a, b);
    return { node, meters: best.meters };
  }

  private cut(a: number, b: number) {
    for (const [x, y] of [
      [a, b],
      [b, a],
    ] as const) {
      const i = this.edges[x]!.findIndex((e) => e.to === y);
      this.edges[x]!.splice(i, 1);
    }
  }

  /** いちばん短い道。avoid の点を通るたびに、その分だけ長いとみる（m） */
  path(from: number, to: number, avoid?: ReadonlyMap<number, number>): LatLng[] | null {
    const cost = new Map([[from, 0]]);
    const back = new Map<number, number>();
    const done = new Set<number>();
    const q = heap();
    q.push(0, from);
    for (let top = q.pop(); top; top = q.pop()) {
      const [c, n] = top;
      if (done.has(n)) continue;
      done.add(n);
      if (n === to) break;
      for (const e of this.edges[n]!) {
        const next = c + e.meters + (e.to === to ? 0 : (avoid?.get(e.to) ?? 0));
        if (next >= (cost.get(e.to) ?? Number.POSITIVE_INFINITY)) continue;
        cost.set(e.to, next);
        back.set(e.to, n);
        q.push(next, e.to);
      }
    }
    if (!done.has(to)) return null;
    const out = [this.nodes[to]!];
    for (let n = back.get(to); n !== undefined; n = back.get(n)) out.push(this.nodes[n]!);
    return out.reverse();
  }
}

export const lineMeters = (line: readonly LatLng[]): number =>
  line.reduce((n, p, i) => (i === 0 ? 0 : n + distanceMeters(line[i - 1]!, p)), 0);

/** 形をほぼ変えずに点を減らす（元の線から max m より離れない。Douglas–Peucker） */
export function simplifyLine(line: readonly LatLng[], max: number): LatLng[] {
  if (line.length < 3) return [...line];
  const [a, b] = [line[0]!, line.at(-1)!];
  let far = { i: 0, meters: 0 };
  for (let i = 1; i + 1 < line.length; i++) {
    const { meters } = footOn(line[i]!, a, b);
    if (meters > far.meters) far = { i, meters };
  }
  if (far.meters <= max) return [a, b];
  return [...simplifyLine(line.slice(0, far.i + 1), max).slice(0, -1), ...simplifyLine(line.slice(far.i), max)];
}

const SCALE = 1e5;

/** 線を短い文字にする（Google の Encoded Polyline と同じ。小数5桁＝約1m） */
export function encodeLine(points: readonly LatLng[]): string {
  let out = '';
  let [lat, lng] = [0, 0];
  const put = (d: number) => {
    let v = d < 0 ? ~(d << 1) : d << 1;
    for (; v >= 0x20; v >>= 5) out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    out += String.fromCharCode(v + 63);
  };
  for (const p of points) {
    const [a, b] = [Math.round(p.lat * SCALE), Math.round(p.lng * SCALE)];
    put(a - lat);
    put(b - lng);
    [lat, lng] = [a, b];
  }
  return out;
}
