// 入口（実装は seed 担当）
// 写した元：katahimo-dev/visit-route-poc @ a46e7db scripts/seedDemo.ts

import type { DemoData } from '../contracts/data';
import { DATA_VERSION } from '../contracts/data';
import {
  type Client,
  EMPTY_REFERRER,
  LINE_TRAVEL_DEFAULT,
  ROAD_TRAVEL_DEFAULT,
  SPAN_LIMIT_DEFAULT_HOURS,
  type Staff,
  transitTableSchema,
} from '../contracts/documents';
import type { Compat } from '../contracts/rules';
import { DEFAULT_TERMS } from '../domain/terms';
import { addDays } from '../domain/time';
import { expandPattern } from '../patterns';
import { datesFrom, generateDay, UNASSIGNED_KEY } from './generate';
import { INITIAL_VISIT_TYPES, seedPatterns } from './patterns';
import {
  CLIENT_SEEDS,
  INITIAL_COMPAT,
  INITIAL_ITEMS,
  INITIAL_RULES,
  OUTSKIRT_CLIENT_IDS,
  REFERRER_SEEDS,
  STAFF_EMAIL_SEEDS,
  STAFF_SEEDS,
  VISIT_RULE_SEEDS,
} from './people';
import { INITIAL_PRESETS, initialPresets } from './presets';
import transitKyoto from './transitKyoto.json';
import { withUsualStaff } from './usualAssign';

/** 初期の日数（今日から） */
/** デモの車の駐車・玄関までの分（京都市の中心部。PRD D454。ADR-0118） */
export const DEMO_PARK_MINUTES = 12;
export const DEMO_DAYS = 14;

function initialStaff(): Staff[] {
  return STAFF_SEEDS.map((s) => ({
    id: s.id,
    name: s.name,
    home: { address: s.address, lat: s.lat, lng: s.lng },
    travelMode: s.travelMode,
    ...(s.transitFallback ? { transitFallback: s.transitFallback } : {}),
    workDays: s.workDays,
    shiftStart: s.shift[0],
    shiftEnd: s.shift[1],
    active: true,
    traits: s.traits,
    requirements: s.requirements,
    preferences: s.preferences,
    lastDay: null,
    email: STAFF_EMAIL_SEEDS[s.id] ?? '',
    icon: '',
  }));
}

function initialClients(): Client[] {
  return CLIENT_SEEDS.map((c, i) => ({
    id: c.id,
    displayName: c.name,
    kana: c.kana,
    place: { address: c.address, lat: c.lat, lng: c.lng, postalCode: '' },
    note: c.note ?? '',
    color: i % 8,
    active: true,
    traits: { pet: c.pet ?? false, smoking: c.smoking ?? false, target: c.target },
    requirements: c.requirements ?? [],
    preferences: c.preferences ?? [],
    tentative: false,
    entryNote: VISIT_RULE_SEEDS[c.id]?.entryNote ?? '',
    keyNote: VISIT_RULE_SEEDS[c.id]?.keyNote ?? '',
    parkingNote: VISIT_RULE_SEEDS[c.id]?.parkingNote ?? '',
    cautionNote: VISIT_RULE_SEEDS[c.id]?.cautionNote ?? '',
    allowedStaffIds: [],
    stage: 'active' as const,
    referrer: REFERRER_SEEDS[c.id] ?? { ...EMPTY_REFERRER },
  }));
}

/** 初期データの繰り返しの開始日：today の前の月の1日 */
export function seedPatternStart(today: string): string {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
  return `${py}-${String(pm).padStart(2, '0')}-01`;
}

/** today（YYYY-MM-DD）から14日分。同じ日付なら同じデータ */
export function createDemoData(today: string): DemoData {
  const staff = initialStaff();
  const compat: Compat = JSON.parse(JSON.stringify(INITIAL_COMPAT));
  const base: DemoData = {
    version: DATA_VERSION,
    baseDate: today,
    seed: 1,
    org: {
      name: '鴨川訪問ケア（架空）',
      industry: 'care',
      terms: { client: DEFAULT_TERMS.care.client, staff: 'スタッフ' },
      fareYenPerKm: 10,
      spanLimitHours: SPAN_LIMIT_DEFAULT_HOURS,
      roadTravel: { ...ROAD_TRAVEL_DEFAULT },
      // 京都市の中心部は訪問先の近くに駐車場が無いことが多い：車は駐車場を探して玄関まで 12分を見込む（PRD D454。ADR-0118）
      lineTravel: { ...LINE_TRAVEL_DEFAULT, parkMinutes: DEMO_PARK_MINUTES },
      // 機能の入り切り（ADR-0028・ADR-0072）：初期データはエキスパート機能だけ切（ほかは入）
      features: { expert: false },
    },
    items: INITIAL_ITEMS.map((i) => ({ ...i, options: [...i.options] })),
    rules: INITIAL_RULES.map((r) => ({ ...r })),
    staff,
    clients: initialClients(),
    compat,
    visits: [],
    availability: [],
    absences: [],
    clientLeaves: [],
    visitTypes: INITIAL_VISIT_TYPES.map((t) => ({ ...t, requirements: t.requirements.map((c) => ({ ...c })) })),
    // 繰り返しは前の月の初めから（月の予定で過去の日の混み具合も見られるように。初期データの過去の日は伝えた状態。seed/plans）
    patterns: seedPatterns(seedPatternStart(today)),
    snapshots: {},
    reassigns: {},
    presets: initialPresets(),
    // 点数の基準は「バランス」（ADR-0010）
    scorePresetId: INITIAL_PRESETS[0]!.id,
    // 公共交通の所要の表（PRD D451・D455。ADR-0115・ADR-0118）：公共交通オープンデータセンターの京都市営バスと京都市オープンデータの地下鉄（ADR-0134）の時刻表から作ったもの
    // （scripts/build-seed-transit.ts。地点どうしの所要の平均だけで、時刻表は入っていない）
    transit: transitTableSchema.parse(transitKyoto),
  };
  const { availability, owners } = generateDays(base, today, DEMO_DAYS);
  return { ...base, availability, patterns: withUsualStaff(base, today, owners) };
}

/**
 * from から n 日分の稼働時間帯の上書きと、内部で作った手作業らしい割当（訪問ID → 〈利用者さん〉・担当。繰り返しの担当を決めるのに使う）。
 * 訪問は初期の繰り返し（seedPatterns(from)）の回（〈利用者さん〉の繰り返しだけ。リハビリは入れない）。元のデータは書き換えない
 */
function generateDays(
  data: DemoData,
  from: string,
  n: number,
): { availability: DemoData['availability']; owners: Map<string, { clientId: string; staffId: string }> } {
  const patterns = seedPatterns(from).filter((p) => p.id === p.clientId);
  const range = { from, to: addDays(from, n - 1) };
  const expanded = patterns.flatMap((p) => expandPattern(p, range));
  const availability = [...data.availability];
  const owners = new Map<string, { clientId: string; staffId: string }>();
  for (const date of datesFrom(from, n)) {
    const dayVisits = expanded
      .filter((v) => v.date === date)
      .map((v) => ({ ...v, staffId: null }))
      .sort(
        (a, b) =>
          Number(OUTSKIRT_CLIENT_IDS.has(a.clientId)) - Number(OUTSKIRT_CLIENT_IDS.has(b.clientId)) ||
          a.earliestStart.localeCompare(b.earliestStart) ||
          a.id.localeCompare(b.id),
      );
    const day = generateDay(date, dayVisits, data.staff, data.clients, data.compat);
    for (const v of day.visits) if (v.staffId) owners.set(v.id, { clientId: v.clientId, staffId: v.staffId });
    availability.push(
      ...day.availability.filter((a) => !data.availability.some((x) => x.staffId === a.staffId && x.date === date)),
    );
  }
  return { availability, owners };
}

export { UNASSIGNED_KEY };
export { INITIAL_VISIT_TYPES, REHAB_SEEDS, rehabPatternId, seedPatterns, VISIT_TYPE_ID } from './patterns';
export {
  applyPreset,
  INITIAL_PRESETS,
  initialPresets,
  matchesPreset,
  type Preset,
  presetOf,
  scorePresetOf,
  scoreRulesOf,
} from './presets';
