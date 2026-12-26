// 入口（evaluate：手で入れた担当・AI の提案を同じ Problem で採点・説明・差分）
import {
  type HundredPart,
  type PlanDiff,
  type PlanScore,
  type Problem,
  type Reason,
  type RouteTiming,
  type RuleAchievement,
  SCORE_MAX,
  type ScoreScale,
  type StopTiming,
  type VisitExplain,
} from '../contracts/problem';
import { DROP_POINTS } from '../contracts/rules';
import {
  ALLOWED_STAFF_RULE_ID,
  balanceOff,
  balancePoints,
  blockedLegs,
  chainScore,
  EPS,
  FAR_TRIP_LABEL,
  FAR_TRIP_RULE_ID,
  NO_TRANSIT_LABEL,
  NO_TRANSIT_RULE_ID,
  naiveSeqs,
  PIN_RULE_ID,
  scheduleRoute,
  soloBroken,
  TRAVEL_TOO_FAR_RULE_ID,
  totalPoints,
  travelOf,
  travelTooFarLabel,
  VISIT_TYPE_RULE_ID,
} from '../matching';

const INF = Number.POSITIVE_INFINITY;
/** 説明に出す理由の数 */
const EXPLAIN_REASONS = 3;

type Placed = {
  /** staff 添字ごとの訪問添字の列（problem にない訪問・重複は除く） */
  seqs: number[][];
  /** visit 添字 → staff 添字（-1 は未割当） */
  staffOf: Int32Array;
  timings: RouteTiming[];
};

/** routes（staffId → 訪問ID）を添字にする。problem にない担当（'__none' など）の列は未割当とみなす */
function place(problem: Problem, routes: Record<string, string[]>): Placed {
  const vIndex = new Map(problem.visits.map((v, i) => [v.id, i]));
  const staffOf = new Int32Array(problem.visits.length).fill(-1);
  const seqs = problem.staff.map((s, si) => {
    const out: number[] = [];
    // 自分のキーだけを見る（スタッフID が constructor などでも Object の組み込みを拾わない）
    for (const id of Object.hasOwn(routes, s.id) ? (routes[s.id] ?? []) : []) {
      const v = vIndex.get(id);
      if (v === undefined || staffOf[v]! >= 0) continue;
      staffOf[v] = si;
      out.push(v);
    }
    return out;
  });
  const timings = seqs.map((seq, si) => scheduleRoute(problem, si, seq, 'lenient')!);
  return { seqs, staffOf, timings };
}

/** 可否で外れた原因の文言 */
function notAllowedLabel(reasons: Reason[]): string {
  const labels = reasons.filter((r) => r.points === INF).map((r) => r.label);
  return labels.length > 0 ? labels.join('・') : '担当できない組み合わせ';
}

/** perRule の負担の均等のキー（Problem に条件のIDがないので型の名前。初期データの条件のIDと同じ） */
export const BALANCE_RULE_KEY = 'balance';

const TIME_LABEL = { time: '時間の約束に間に合わない', slot: '働ける時間に収まらない' } as const;

function scorePlaced(problem: Problem, p: Placed): PlanScore {
  let travel = 0;
  let wait = 0;
  let meters = 0;
  let assign = 0;
  const perRule: PlanScore['perRule'] = {};
  const hardViolations: PlanScore['hardViolations'] = [];
  const counts = new Int32Array(problem.staff.length);
  for (let s = 0; s < problem.staff.length; s++) {
    const staffId = problem.staff[s]!.id;
    const t = p.timings[s]!;
    travel += t.travelMinutes;
    wait += t.waitMinutes;
    meters += t.meters;
    for (const v of p.seqs[s]!) {
      // 手で入れた担当は可否で外れた組でも割当費用（有限の部分）を数える
      assign += problem.assignCost[v]![s]!;
      const rs = problem.reasons[v]![s]!;
      for (const r of rs) {
        const e = perRule[r.ruleId] ?? { hits: 0, misses: 0, points: 0 };
        if (r.points > 0) e.misses++;
        else e.hits++;
        if (r.points !== INF) e.points += r.points;
        perRule[r.ruleId] = e;
      }
      if (!problem.allowed[v]![s]) {
        hardViolations.push({
          visitId: problem.visits[v]!.id,
          staffId,
          kind: 'notAllowed',
          label: notAllowedLabel(rs),
        });
      }
    }
    for (const x of t.violations)
      hardViolations.push({ visitId: x.visitId, staffId, kind: x.kind, label: TIME_LABEL[x.kind] });
    // 公共交通で行けない区間（つながない組。ADR-0116）：その区間の行き先の訪問（自宅へ帰る区間は最後の訪問）を違反にする
    const seq = p.seqs[s]!;
    for (const k of new Set(blockedLegs(problem, s, seq).map((k) => Math.min(k, seq.length - 1))))
      hardViolations.push({
        visitId: problem.visits[seq[k]!]!.id,
        staffId,
        kind: 'notAllowed',
        label: NO_TRANSIT_LABEL,
      });
    // 遠方（出張）の訪問の日にほかの〈利用者さん〉の訪問を並べた（ADR-0096）：遠方の訪問を違反にする
    if (soloBroken(problem, p.seqs[s]!))
      for (const v of p.seqs[s]!)
        if (problem.visits[v]!.solo === true)
          hardViolations.push({ visitId: problem.visits[v]!.id, staffId, kind: 'notAllowed', label: FAR_TRIP_LABEL });
    counts[s] = p.seqs[s]!.length;
  }
  let dropped = 0;
  for (let v = 0; v < problem.visits.length; v++) if (p.staffOf[v]! < 0) dropped++;
  const balance = balancePoints(problem, counts);
  const b = problem.balance;
  if (b) {
    // 負担の均等：達成＝目安の帯に収まったスタッフ、違反＝外れたスタッフ（稼働のない人も帯 [0,0] で数える）
    const e = { hits: 0, misses: 0, points: balance };
    for (let s = 0; s < problem.staff.length; s++) {
      if (balanceOff(b, s, counts[s]!) > 0) e.misses++;
      else e.hits++;
      // 必須の均等：上限を超えた分（列のあとの方の訪問）を違反にする
      const cap = b.cap?.[s];
      if (cap !== undefined && counts[s]! > cap) {
        for (const v of p.seqs[s]!.slice(cap)) {
          hardViolations.push({
            visitId: problem.visits[v]!.id,
            staffId: problem.staff[s]!.id,
            kind: 'notAllowed',
            label: `件数の上限（${cap}件）を超える`,
          });
        }
      }
    }
    perRule[BALANCE_RULE_KEY] = e;
  }
  // 続く訪問（ADR-0121）：達成＝同じ人が続けて回る組、違反＝そうでない組
  const chain = chainScore(problem, p.seqs);
  if (chain.pairs > 0 && problem.chain)
    perRule[problem.chain.ruleId] = { hits: chain.kept, misses: chain.pairs - chain.kept, points: chain.points };
  return {
    total: totalPoints(problem, { travel, wait, assign, balance, chain: chain.points, dropped }),
    travelMinutes: travel,
    waitMinutes: wait,
    meters,
    assignPoints: assign,
    balancePoints: balance,
    chainPoints: chain.points,
    dropped,
    perRule,
    hardViolations,
  };
}

/** routes は staffId → 訪問ID（回る順）。problem にない訪問は無視、どの列にもない訪問は dropped */
export function score(problem: Problem, routes: Record<string, string[]>): PlanScore {
  return scorePlaced(problem, place(problem, routes));
}

/** 訪問ごとの理由（点の絶対値の大きい順に3つまで。移動 'travel' と待ち 'wait' を含む）と時刻 */
export function explain(problem: Problem, routes: Record<string, string[]>): VisitExplain[] {
  const p = place(problem, routes);
  const stopOf = new Map<string, StopTiming>();
  for (const t of p.timings) for (const st of t.stops) stopOf.set(st.visitId, st);
  const infeasible = new Map(problem.infeasible.map((x) => [x.visit, x.reasons]));
  return problem.visits.map((pv, v) => {
    const s = p.staffOf[v]!;
    if (s < 0) {
      const own = infeasible.get(v);
      return {
        visitId: pv.id,
        staffId: null,
        reasons: own && own.length > 0 ? own.slice(0, EXPLAIN_REASONS) : whyUnassigned(problem, p, v),
        timing: null,
      };
    }
    const timing = stopOf.get(pv.id) ?? null;
    const list: Reason[] = [...problem.reasons[v]![s]!];
    if (timing) {
      list.push({ ruleId: 'travel', label: `移動${Math.round(timing.travelIn)}分`, points: timing.travelIn });
      if (timing.wait > 0 && problem.waitPerMinute > 0) {
        list.push({
          ruleId: 'wait',
          label: `待ち${Math.round(timing.wait)}分`,
          points: timing.wait * problem.waitPerMinute,
        });
      }
    }
    // 安定な並べ替え（同じ大きさなら元の順）
    list.sort((a, b) => Math.abs(b.points) - Math.abs(a.points) || 0);
    return { visitId: pv.id, staffId: problem.staff[s]!.id, reasons: list.slice(0, EXPLAIN_REASONS), timing };
  });
}

const hm = (m: number) => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`;

/**
 * 担当の候補はいるのに入らなかった訪問の理由（どの担当も可にならない訪問は Problem.infeasible が持つ）。
 * 候補ごとに、今の担当のその人の列に strict で入るかを試し（staffCause）、入らなければ重なる訪問の時刻を出す。
 * 候補でない人は可否の原因ごとに人数をまとめる。例「さくら：14:00〜15:00・16:00〜16:45 と重なる」「必要条件：資格に保育士を含む ✗（6人）」
 */
function whyUnassigned(problem: Problem, p: Placed, v: number): Reason[] {
  const out: Reason[] = [];
  const blocked = new Map<string, number>();
  for (let s = 0; s < problem.staff.length; s++) {
    if (!problem.allowed[v]![s]) {
      const label = notAllowedLabel(problem.reasons[v]![s]!);
      blocked.set(label, (blocked.get(label) ?? 0) + 1);
      continue;
    }
    out.push(staffCause(problem, p, v, s));
  }
  for (const [label, n] of blocked) out.push({ ruleId: 'notAllowed', label: `${label}（${n}人）`, points: INF });
  return out;
}

/**
 * 可の担当 s の今の列に、入っていない訪問 v が入らない（入る）原因の1つ：遠方（出張）の日・公共交通で行けない・移動が間に合わない・件数の上限・
 * 入れられるが外れた（cost）・時間が合わない（time。重なる訪問の時刻）。文は「名前：…」
 */
function staffCause(problem: Problem, p: Placed, v: number, s: number): Reason {
  const pv = problem.visits[v]!;
  const st = problem.staff[s]!;
  const seq = p.seqs[s]!;
  let fits = false;
  for (let pos = 0; pos <= seq.length && !fits; pos++) {
    const t = [...seq];
    t.splice(pos, 0, v);
    fits = scheduleRoute(problem, s, t, 'strict') !== null;
  }
  const cap = problem.balance?.cap?.[s];
  if (!fits && farTripBlocks(problem, seq, v))
    return { ruleId: FAR_TRIP_RULE_ID, label: `${st.name}：${FAR_TRIP_LABEL}`, points: INF };
  if (!fits && noTransitBlocks(problem, s, seq, v))
    return { ruleId: NO_TRANSIT_RULE_ID, label: `${st.name}：${NO_TRANSIT_LABEL}`, points: INF };
  if (!fits && scheduleRoute(problem, s, [v], 'strict') === null) {
    // その訪問だけでも間に合わない：可否（稼働時間帯）は満たすので、家からの移動が原因（ADR-0096）
    const minutes = travelOf(problem, s).minutes[st.point]![pv.point]!;
    return { ruleId: TRAVEL_TOO_FAR_RULE_ID, label: `${st.name}：${travelTooFarLabel(minutes)}`, points: INF };
  }
  if (fits && cap !== undefined && seq.length + 1 > cap)
    return { ruleId: BALANCE_RULE_KEY, label: `${st.name}：件数の上限（${cap}件）`, points: INF };
  if (fits) return { ruleId: 'cost', label: `${st.name}：入れられるが、ほかの訪問との兼ね合いで外れた`, points: 0 };
  // 約束の幅の前後に作業が重なる訪問（移動も要るので少し広めに見る）
  const from = pv.earliest - 60;
  const to = pv.latest + pv.duration + 60;
  const near = p.timings[s]!.stops.filter((x) => x.end > from && x.start < to).map(
    (x) => `${hm(x.start)}〜${hm(x.end)}`,
  );
  return {
    ruleId: 'time',
    label: `${st.name}：${near.length > 0 ? `${near.join('・')} の訪問と時間が合わない` : '時間が合わない'}`,
    points: INF,
  };
}

/**
 * どの列にも入っていない訪問ごとの、担当1人ずつの原因（PRD D430。担当なしの理由の型を lib/unassignedReason が決める）：
 * 可の人は今の列に入れたときの原因（whyUnassigned と同じ staffCause の1件）、可でない人は null（原因は problem.reasons の Infinity の理由）。
 * routes に入っている訪問は返さない（担当を替える候補を見るときは、その訪問を除いた routes を渡す）。only を渡せば、それが真の訪問だけ
 */
export function unplacedCauses(
  problem: Problem,
  routes: Record<string, string[]>,
  only?: (v: number) => boolean,
): Map<number, (Reason | null)[]> {
  const p = place(problem, routes);
  const out = new Map<number, (Reason | null)[]>();
  for (let v = 0; v < problem.visits.length; v++) {
    if (p.staffOf[v]! >= 0 || (only && !only(v))) continue;
    out.set(
      v,
      problem.staff.map((_, s) => (problem.allowed[v]![s] ? staffCause(problem, p, v, s) : null)),
    );
  }
  return out;
}

/**
 * 列 seq のどの位置に訪問 v を入れても、v に来る区間か v から出る区間がつながない組（公共交通で行けない）になるか（ADR-0116）
 */
function noTransitBlocks(problem: Problem, s: number, seq: readonly number[], v: number): boolean {
  if (!travelOf(problem, s).blocked) return false;
  for (let pos = 0; pos <= seq.length; pos++) {
    const t = [...seq];
    t.splice(pos, 0, v);
    const legs = blockedLegs(problem, s, t);
    if (!legs.includes(pos) && !legs.includes(pos + 1)) return false;
  }
  return true;
}

/** 列 seq に訪問 v を足すと、遠方（出張）の訪問とほかの〈利用者さん〉の訪問が同じ列になるか（ADR-0096） */
function farTripBlocks(problem: Problem, seq: readonly number[], v: number): boolean {
  return seq.length > 0 && soloBroken(problem, [...seq, v]);
}

/** 担当が変わった訪問ID、移動分の差（to−from）、合計点の差（to−from） */
export function diff(problem: Problem, from: Record<string, string[]>, to: Record<string, string[]>): PlanDiff {
  const a = place(problem, from);
  const b = place(problem, to);
  const changedVisits: string[] = [];
  for (let v = 0; v < problem.visits.length; v++) {
    if (a.staffOf[v] !== b.staffOf[v]) changedVisits.push(problem.visits[v]!.id);
  }
  const sa = scorePlaced(problem, a);
  const sb = scorePlaced(problem, b);
  return { changedVisits, travelDelta: sb.travelMinutes - sa.travelMinutes, scoreDelta: sb.total - sa.total };
}

// ---- 点数（ADR-0007 案A。表示だけ。solver の費用は変えない。100 −（費用 − 下限）÷ 訪問の件数）----

/**
 * 素朴な案（staffId → 訪問ID。回る順）。solver の初期解の候補（AI の提案が素朴な案より悪くならない）。点数の基準には使わない。中身は matching の naiveSeqs：担当できる人の少ない順（同じなら開始の早い順）に、増える移動が最も少ない担当の、
 * その順番の中で最も安い位置（strict で入る位置）に挟む。入らない訪問だけ落とす。決定的
 */
export function naivePlan(problem: Problem): Record<string, string[]> {
  const seqs = naiveSeqs(problem);
  const routes: Record<string, string[]> = {};
  problem.staff.forEach((st, s) => {
    routes[st.id] = seqs[s]!.map((v) => problem.visits[v]!.id);
  });
  return routes;
}

/**
 * 同じ人のルートで u のすぐあとに v を置けうる担当の、その区間の移動（分）の最小（置けなければ Infinity）。緩めた判定：u と v の両方を
 * 担当できる人の行列で、u を最も早く始めて終え、移動して v の latest に間に合う（稼働時間帯は見ない）。つながない組は除く。
 * 下限に使うので、本当に置ける組を落とさないことだけが要る（人ごとの行列なので、担当できる人の最小をとる。ADR-0116）。
 * below より短くならない人は見ない（呼ぶ側の最小より短いときだけ確かめる）
 */
function precedeMinutes(problem: Problem, u: number, v: number, below: number): number {
  if (u === v) return below;
  const pu = problem.visits[u]!;
  const pv = problem.visits[v]!;
  const au = problem.allowed[u]!;
  const av = problem.allowed[v]!;
  let best = below;
  for (let s = 0; s < problem.staff.length; s++) {
    if (!au[s] || !av[s]) continue;
    const m = travelOf(problem, s);
    const t = m.minutes[pu.point]![pv.point]!;
    if (t >= best || m.blocked?.[pu.point]![pv.point]) continue;
    if (pu.earliest + pu.duration + t <= pv.latest + EPS) best = t;
  }
  return best;
}

/**
 * 100点満点の物差し。lowerBound（100点＝理想）＝どの案の費用もこれ以上になる下限：
 * - 割当：各訪問を、可否を満たす担当のうち割当費用が最小の人に
 * - 移動：ルートの移動＝各訪問に来る移動の和＋帰り＝各訪問から出る移動の和＋行き。よって
 *   max(Σ 来る移動の最小, Σ 出る移動の最小) 以上。来る元＝担当できる人の自宅か前に置けうる訪問、出る先＝担当できる人の自宅か後に置けうる訪問。
 *   移動は担当できる人それぞれの行列（ADR-0116）の最小（事業所の多数決の手段の行列では、速い手段の人の案が下限を下回りうるため）
 * - 1件ごとに（割当＋移動）の下限が落とした訪問の点を超えるなら、落とした訪問の点にする（落とす案もあるので）
 * - 待ち・負担の均等・続く訪問（ADR-0121）は0。担当の候補がいない訪問は落とした訪問の点
 * visits＝訪問の件数（点数は 1件あたりの超過で減点する）
 */
export function normalize(problem: Problem): ScoreScale {
  const nV = problem.visits.length;
  let lowerAssign = 0;
  let lowerDropped = 0;
  let sumIn = 0;
  let sumOut = 0;
  for (let v = 0; v < nV; v++) {
    const pv = problem.visits[v]!;
    let min = INF;
    let inMin = INF;
    let outMin = INF;
    for (let s = 0; s < problem.staff.length; s++) {
      if (!problem.allowed[v]![s]) continue;
      if (problem.assignCost[v]![s]! < min) min = problem.assignCost[v]![s]!;
      // その人の行列の自宅との区間（つながない組は除く）
      const home = problem.staff[s]!.point;
      const m = travelOf(problem, s);
      if (!m.blocked?.[home]![pv.point]) inMin = Math.min(inMin, m.minutes[home]![pv.point]!);
      if (!m.blocked?.[pv.point]![home]) outMin = Math.min(outMin, m.minutes[pv.point]![home]!);
    }
    if (min === INF) {
      lowerDropped++;
      continue;
    }
    for (let u = 0; u < nV; u++) {
      inMin = precedeMinutes(problem, u, v, inMin);
      outMin = precedeMinutes(problem, v, u, outMin);
    }
    lowerAssign += min;
    sumIn += Math.min(DROP_POINTS, min + inMin) - min;
    sumOut += Math.min(DROP_POINTS, min + outMin) - min;
  }
  const lowerTravel = Math.max(sumIn, sumOut);
  return {
    lowerBound: totalPoints(problem, {
      travel: lowerTravel,
      wait: 0,
      assign: lowerAssign,
      balance: 0,
      chain: 0,
      dropped: lowerDropped,
    }),
    visits: nV,
    lowerAssign,
    lowerTravel,
    lowerDropped,
  };
}

/**
 * 物差しの下限（normalize の lowerAssign）を条件（Reason.ruleId）ごとに分けたもの：各訪問で、normalize と同じく割当費用が最小の
 * 担当（同じなら先の人）の理由の点（有限のもの）を条件ごとに足す。点数の理由（PRD D173）で、条件ごとの点（PlanScore.perRule の points）
 * の下限からの超過を比べるのに使う（新しい採点ではなく、下限の内訳）
 */
export function ruleLowerBounds(problem: Problem): Record<string, number> {
  const out: Record<string, number> = {};
  for (let v = 0; v < problem.visits.length; v++) {
    let best = -1;
    let min = INF;
    for (let s = 0; s < problem.staff.length; s++) {
      if (!problem.allowed[v]![s]) continue;
      if (problem.assignCost[v]![s]! < min) {
        min = problem.assignCost[v]![s]!;
        best = s;
      }
    }
    if (best < 0) continue;
    for (const r of problem.reasons[v]![best]!) {
      if (r.points === INF) continue;
      out[r.ruleId] = (out[r.ruleId] ?? 0) + r.points;
    }
  }
  return out;
}

/**
 * 費用 → 点数（高いほど良い。費用について単調に減る。0〜SCORE_MAX（100）の整数）。
 * 100 −（費用 − 下限）÷ 訪問の件数（1件あたり、理想より余計にかかった分だけ減点。ADR-0007 案A）。訪問が0件なら100
 */
export function toHundred(cost: number, scale: ScoreScale): number {
  if (!(scale.visits > 0)) return SCORE_MAX;
  const p = Math.round(SCORE_MAX - (cost - scale.lowerBound) / scale.visits);
  return p < 0 ? 0 : p > SCORE_MAX ? SCORE_MAX : p;
}

/**
 * 減点の内訳：費用の成分ごとの下限からの超過 ÷ 訪問の件数（点数と同じ物差し）。大きい順。
 * 合計は 100−点数（丸めと 0〜100 に収めた分を除く。画面では 0 未満の成分を出さないので、表示の合計とは合わないことがある）。訪問が0件なら空
 */
export function hundredBreakdown(sc: PlanScore, scale: ScoreScale, problem: Problem): HundredPart[] {
  if (!(scale.visits > 0)) return [];
  const k = 1 / scale.visits;
  const parts: HundredPart[] = [
    { key: 'travel', label: '移動', points: (sc.travelMinutes - scale.lowerTravel) * k },
    { key: 'wait', label: '空き時間（待ち）', points: sc.waitMinutes * problem.waitPerMinute * k },
    { key: 'assign', label: '担当の条件', points: (sc.assignPoints - scale.lowerAssign) * k },
    { key: 'balance', label: '負担の均等', points: sc.balancePoints * k },
    { key: 'chain', label: '続く訪問が別の人', points: sc.chainPoints * k },
    { key: 'dropped', label: '入らない訪問', points: (sc.dropped - scale.lowerDropped) * DROP_POINTS * k },
  ];
  return parts.sort((a, b) => b.points - a.points);
}

// ---- 条件ごとの達成の件数（ADR-0008）----

/**
 * 条件（Rule.id）ごとの達成の件数。割当済みの訪問のうち、その条件の判定（理由）がある訪問を total、
 * その条件の理由がすべて点0以下（満たした・加点）の訪問を met にする。相性は ◎・○・△・× の件数も数える。
 * 負担の均等（BALANCE_RULE_KEY）は、稼働のある人か訪問のある人のうち、目安の帯に収まった人数（unit 'staff'）。
 * 続く訪問（キーは Problem.chain.ruleId＝sameClient の型の条件の ID。ADR-0121）は組の数のうち、同じ人が続けて回る組の数。
 * 並びは理由に初めて出た順（problem の訪問・担当の順。決定的）、負担の均等・続く訪問は最後
 */
/** 条件ごとの達成に数えない理由の ruleId（可否・固定・訪問の種類・担当を限る（ADR-0014）。条件 rules の ID ではない） */
const INTERNAL_RULE_IDS = new Set(['noPlace', 'slot', 'time', PIN_RULE_ID, VISIT_TYPE_RULE_ID, ALLOWED_STAFF_RULE_ID]);

export function achievements(problem: Problem, routes: Record<string, string[]>): RuleAchievement[] {
  const p = place(problem, routes);
  const by = new Map<string, RuleAchievement>();
  for (let v = 0; v < problem.visits.length; v++) {
    const s = p.staffOf[v]!;
    if (s < 0) continue;
    const ok = new Map<string, boolean>();
    for (const r of problem.reasons[v]![s]!) {
      // 可否・固定などの内部の原因は数えない（条件の ID だけ）。訪問の種類の判定（'visitType'）も条件ではないので
      // 数えない（design.md §5。ADR-0012）
      if (INTERNAL_RULE_IDS.has(r.ruleId)) continue;
      ok.set(r.ruleId, (ok.get(r.ruleId) ?? true) && (r.met ?? r.points <= 0));
      if (r.level !== undefined) {
        const e = entry(by, r.ruleId);
        e.compat ??= { great: 0, good: 0, poor: 0, ng: 0 };
        if (r.level === 2) e.compat.great++;
        else if (r.level === 1) e.compat.good++;
        else if (r.level === -1) e.compat.poor++;
        else e.compat.ng++;
      }
    }
    for (const [ruleId, met] of ok) {
      const e = entry(by, ruleId);
      e.total++;
      if (met) e.met++;
    }
  }
  const out = [...by.values()];
  const b = problem.balance;
  if (b) {
    const e: RuleAchievement = { ruleId: BALANCE_RULE_KEY, unit: 'staff', total: 0, met: 0, compat: null };
    for (let s = 0; s < problem.staff.length; s++) {
      const n = p.seqs[s]!.length;
      if (problem.staff[s]!.slots.length === 0 && n === 0) continue;
      e.total++;
      if (balanceOff(b, s, n) === 0) e.met++;
    }
    out.push(e);
  }
  // 続く訪問（ADR-0121）：組の数と、同じ人が続けて回る組の数
  const chain = chainScore(problem, p.seqs);
  if (chain.pairs > 0 && problem.chain)
    out.push({ ruleId: problem.chain.ruleId, unit: 'visit', total: chain.pairs, met: chain.kept, compat: null });
  return out;
}

function entry(by: Map<string, RuleAchievement>, ruleId: string): RuleAchievement {
  let e = by.get(ruleId);
  if (!e) {
    e = { ruleId, unit: 'visit', total: 0, met: 0, compat: null };
    by.set(ruleId, e);
  }
  return e;
}
