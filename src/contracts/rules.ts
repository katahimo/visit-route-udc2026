import { z } from 'zod';

/**
 * 項目と条件（ADR-0002・design.md §5）。ClassClassify の「列の種類・重み0〜5」にならう。
 * 費用はすべて「点」＝移動1分。重み1＝1件あたり移動10分ぶん（POINTS_PER_WEIGHT）。
 */

export const POINTS_PER_WEIGHT = 10;
/** 落とした訪問1件の点 */
export const DROP_POINTS = 10000;
/**
 * 案B（欠勤の振り直し。ADR-0011）で、案A に入っている訪問（Problem.stay.keep）を落とした1件の点（DROP_POINTS の10倍）。
 * 振り直す訪問を入れるために、案A に入っている訪問を落とす「入れ替え」をしないため。探索の途中で一時的に落とすのは許す
 */
export const KEEP_DROP_POINTS = DROP_POINTS * 10;

/**
 * あり/なし・選択肢から1つ・選択肢から複数・数値・開始年（ADR-0070）。
 * 開始年は始めた年（西暦）を持ち、条件はその日までの年数（その日の年 − 開始年。0 未満は 0）で比べる（例：経験年数）。
 * 持つ値が変わらないので、年が変わっても入れ直さずに年数が増える
 */
export const ITEM_KINDS = ['flag', 'choice', 'multi', 'number', 'startYear'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
/** その項目の値を持つのはスタッフか訪問先か */
export const ITEM_TARGETS = ['staff', 'client'] as const;
export type ItemTarget = (typeof ITEM_TARGETS)[number];

export const itemSchema = z.object({
  id: z.string().min(1).max(50),
  name: z.string().min(1).max(30),
  target: z.enum(ITEM_TARGETS),
  kind: z.enum(ITEM_KINDS),
  /** choice・multi の選択肢（flag・number では空） */
  options: z.array(z.string().min(1).max(30)).max(30),
});
export type Item = z.infer<typeof itemSchema>;

/** 開始年として受ける年（西暦の整数。画面と Excel で止める） */
export const START_YEAR_MIN = 1900;
export const START_YEAR_MAX = 2100;
/** 開始年として受ける年か（西暦の整数で START_YEAR_MIN〜START_YEAR_MAX） */
export const isStartYear = (n: number): boolean => Number.isInteger(n) && n >= START_YEAR_MIN && n <= START_YEAR_MAX;

/** 値。flag=boolean、choice=string、multi=string[]、number=number、startYear=number（西暦）、未入力=null */
export const traitValueSchema = z.union([z.boolean(), z.string(), z.array(z.string()), z.number(), z.null()]);
export type TraitValue = z.infer<typeof traitValueSchema>;
/** itemId → 値 */
export const traitsSchema = z.record(z.string(), traitValueSchema);
export type Traits = z.infer<typeof traitsSchema>;

/**
 * 相手の特性に対する条件。
 * is：flag/choice/number が value と等しい。not：等しくない（未入力は満たす）
 * in：choice が value（配列）のどれか。hasAny/hasAll：multi が value（配列）のどれか/すべてを含む
 * gte/lte：number が value 以上/以下。未入力（null）は is/in/hasAny/hasAll/gte/lte を満たさない
 * startYear の項目の is/not/gte/lte は、開始年でなく、その日までの年数を value（年数）と比べる（ADR-0070）
 */
export const OPS = ['is', 'not', 'in', 'hasAny', 'hasAll', 'gte', 'lte'] as const;
export type Op = (typeof OPS)[number];
export const conditionSchema = z.object({
  itemId: z.string().min(1),
  op: z.enum(OPS),
  value: traitValueSchema,
});
export type Condition = z.infer<typeof conditionSchema>;

/**
 * 条件（ルール）の型。重み1件あたり：
 * clientRequirement / staffRequirement：満たさない条件1つ＝重み×10点。hard なら可否で外す（既定 hard）
 * clientPreference / staffPreference：満たさない条件1つ＝重み×10点。hard も可
 * compatibility：◎(2)＝−重み×10、○(1)＝−重み×5、空(0)＝0、△(-1)＝＋重み×10。×(-2) は重み・hard にかかわらず外す
 *               hard なら △ も外す
 * continuity：いつもの担当（usualStaffId）がいる訪問先で、別の人＝重み×10点。hard なら可否で外す
 * balance：スタッフごとに、稼働時間に比例した件数の目安の帯 [floor, ceil] から外れた件数 e について 重み×10×e² 点。
 *          hard なら件数の上限＝ceil+1（超える割当はしない）
 * wait：待ち1分＝重み×0.1点（hard は使わない）
 * sameClient：同じ〈利用者さん〉の同じ日の続く訪問（前の訪問の終わりから次の開始まで 0〜SAME_CLIENT_GAP_MAX 分。開始（早）で見る）の
 *             組1つを、同じ人が続けて回らない（担当が違う・間に別の訪問を挟む・どちらかが担当なし）と 重み×10点（hard は使わない。ADR-0121）。
 *             組み込みの条件で、データにいつも1つある（store の repair が足す。足す・消すはできず、切るのは重み0）
 * homeNear：訪問の終わり（開始（早）＋所要）が、担当のその日の勤務の終わり（欠勤を引いた稼働の最後の終わり）の
 *           beforeEndMin 分前より後の訪問（帰りの前）で、その訪問から担当の自宅までの移動1分＝重み×HOME_NEAR_PER_MINUTE点
 *           （割当費用。hard は使わない。その日に稼働の無い人は対象外。ADR-0121・ADR-0126）
 * 同じ型の条件が複数あってもよい（重みは足し合わせる）。weight=0 かつ hard=false は無効
 */
export const RULE_TYPES = [
  'clientRequirement',
  'clientPreference',
  'staffRequirement',
  'staffPreference',
  'compatibility',
  'continuity',
  'balance',
  'wait',
  'sameClient',
  'homeNear',
] as const;
export type RuleType = (typeof RULE_TYPES)[number];
export const HARDABLE: ReadonlySet<RuleType> = new Set([
  'clientRequirement',
  'clientPreference',
  'staffRequirement',
  'staffPreference',
  'compatibility',
  'continuity',
  'balance',
]);

/** 続く訪問とみる間の上限（分。前の訪問の終わり〜次の訪問の開始。ADR-0121） */
export const SAME_CLIENT_GAP_MAX = 30;
/**
 * 続く訪問の条件（sameClient）の重みが無い古いプリセットの重み（ADR-0121）。初期のバランスと同じ。
 * 同じ〈利用者さん〉の続く訪問を別々の人に分けたい事業所はまれで、分けたいときは重み0にする
 */
export const SAME_CLIENT_WEIGHT_DEFAULT = 2;
/** 組み込みの条件の型（データにいつも1つ。足す・消すはできない。ADR-0121） */
export const BUILTIN_RULE_TYPES: ReadonlySet<RuleType> = new Set(['sameClient']);
/** 帰りの前は自宅に近い人（homeNear）：勤務の終わりの何分前から対象にするかの既定（欄の無い古いデータ・プリセット・Excel。ADR-0126） */
export const HOME_NEAR_BEFORE_END_DEFAULT = 60;
/** 勤務の終わりの何分前から（beforeEndMin）の上限（分） */
export const HOME_NEAR_BEFORE_END_MAX = 600;
/** 帰りの前は自宅に近い人（homeNear）：訪問から自宅までの移動1分・重み1あたりの点 */
export const HOME_NEAR_PER_MINUTE = 0.2;
/** 帰りの前は自宅に近い人（homeNear）を達成とみる、訪問から自宅までの移動の上限（分。条件ごとの達成の件数。ADR-0121） */
export const HOME_NEAR_MET_MINUTES = 15;
/**
 * 帰りの前は自宅に近い人（homeNear）の重みが無い古いプリセットの重み（ADR-0121）。条件は初期データに無く、
 * 利用者が足したときだけ効くので、足してすぐ効くよう0にしない
 */
export const HOME_NEAR_WEIGHT_DEFAULT = 2;

export const ruleSchema = z.object({
  id: z.string().min(1).max(50),
  type: z.enum(RULE_TYPES),
  label: z.string().min(1).max(40),
  /** 0〜5、0.5刻み */
  weight: z.number().min(0).max(5).multipleOf(0.5),
  hard: z.boolean(),
  /**
   * 帰りの前は自宅に近い人（homeNear）だけ：勤務の終わりの何分前から対象にするか（分。ADR-0126）。
   * 無い（古いデータ・ほかの型）なら HOME_NEAR_BEFORE_END_DEFAULT。ほかの型では読まない
   */
  beforeEndMin: z.number().int().min(0).max(HOME_NEAR_BEFORE_END_MAX).optional(),
});
export type Rule = z.infer<typeof ruleSchema>;

/** 帰りの前は自宅に近い人（homeNear）の「勤務の終わりの何分前から」（無ければ既定。ADR-0126） */
export const beforeEndOf = (r: Pick<Rule, 'beforeEndMin'>): number => r.beforeEndMin ?? HOME_NEAR_BEFORE_END_DEFAULT;

/** 相性。2=◎ 1=○ 0=未入力 -1=△ -2=×（NG） */
export const COMPAT_LEVELS = [2, 1, 0, -1, -2] as const;
export type CompatLevel = (typeof COMPAT_LEVELS)[number];
export const COMPAT_LABELS: Record<CompatLevel, string> = { 2: '◎', 1: '○', 0: '', [-1]: '△', [-2]: '×' };
export const compatSchema = z.record(
  z.string(),
  z.record(z.string(), z.union([z.literal(2), z.literal(1), z.literal(0), z.literal(-1), z.literal(-2)])),
);
/** clientId → staffId → 相性 */
export type Compat = z.infer<typeof compatSchema>;

/** プリセットの数の上限（初期の3つ＋利用者が足す3つ。ADR-0008） */
export const MAX_PRESETS = 6;

/** プリセットの型ごとの重み・必須。重みの範囲（0〜5・0.5刻み）は zod では止めず store の repair で直す */
const presetWeightSchema = z.object({ weight: z.number(), hard: z.boolean() });

/** プリセットの weights に無い型の重み（あとから足した型は既定の重み、ほかは0。ADR-0121） */
const missingWeight = (t: RuleType) => ({
  weight: t === 'sameClient' ? SAME_CLIENT_WEIGHT_DEFAULT : t === 'homeNear' ? HOME_NEAR_WEIGHT_DEFAULT : 0,
  hard: false,
});

/**
 * 条件のプリセット（ADR-0005・ADR-0008）。条件の型ごとに重み・必須を決め、その日の条件（rules）の同じ型に上書きする。
 * データ（DemoData.presets）に入り、利用者が編集・追加・削除できる。初期値は seed の INITIAL_PRESETS。
 * weights に無い型は 重み0・必須でない で補う（あとから足した続く訪問・帰りの前は自宅に近い人は既定の重み。ADR-0121）
 */
export const presetSchema = z.object({
  id: z.string().min(1).max(50),
  name: z.string().min(1).max(20),
  /** 画面に出す一言 */
  note: z.string().max(60),
  weights: z.preprocess(
    (raw) => {
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw;
      const o = raw as Record<string, unknown>;
      return Object.fromEntries(RULE_TYPES.map((t) => [t, Object.hasOwn(o, t) ? o[t] : missingWeight(t)]));
    },
    z.object(
      Object.fromEntries(RULE_TYPES.map((t) => [t, presetWeightSchema])) as Record<RuleType, typeof presetWeightSchema>,
    ),
  ),
});
export type Preset = z.infer<typeof presetSchema>;
