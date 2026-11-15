// 単発のデモデータ（PRD D380。ADR-0073）：ベビーシッター型の架空の事業所。今日から2週間分の単発の予約（繰り返しは無い）と、
// 架空のお客様・シッター。担当は seed の手作業らしい割当（generateDay）で決め、乱数・現在時刻は使わない（同じ日付なら同じデータ）。
// 位置は豊岡市（兵庫県）の公共施設のおおよその場所。実在の人・住所は使わない
import type { DemoData } from '../contracts/data';
import type { Client, Staff, Visit } from '../contracts/documents';
import { EMPTY_REFERRER } from '../contracts/documents';
import { DEFAULT_TERMS } from '../domain/terms';
import { hhmmToMinutes, minutesToHhmm } from '../domain/time';
import { createBlankData, ONE_OFF_VISIT_TYPES } from './blank';
import { datesFrom, generateDay } from './generate';

/** 単発のデモの日数（今日から） */
export const ONE_OFF_DEMO_DAYS = 14;
/** 単発のデモの事業所名 */
export const ONE_OFF_DEMO_NAME = 'デモのシッター事業所（架空）';

type SitterSeed = { id: string; name: string; address: string; lat: number; lng: number; workDays: number[] };
type FamilySeed = { id: string; name: string; kana: string; address: string; lat: number; lng: number; note: string };

const SITTERS: SitterSeed[] = [
  {
    id: 'b1',
    name: '豊岡駅 ひなた',
    address: '豊岡市大手町（豊岡駅）',
    lat: 35.5439,
    lng: 134.8133,
    workDays: [1, 2, 3, 4, 5],
  },
  {
    id: 'b2',
    name: '長寿園 こはる',
    address: '豊岡市幸町（長寿園）',
    lat: 35.549,
    lng: 134.8203,
    workDays: [0, 1, 2, 3, 6],
  },
  {
    id: 'b3',
    name: '港コミセン いるか',
    address: '豊岡市気比（港コミュニティセンター）',
    lat: 35.6347,
    lng: 134.84,
    workDays: [2, 3, 4, 5, 6],
  },
  {
    id: 'b4',
    name: '大学 まなぶ',
    address: '豊岡市山王町（芸術文化観光専門職大学）',
    lat: 35.5392,
    lng: 134.8166,
    workDays: [0, 1, 2, 4, 5, 6],
  },
];

const FAMILIES: FamilySeed[] = [
  {
    id: 'k1',
    name: '市民会館 そら',
    kana: 'しみんかいかん そら',
    address: '豊岡市立野町（豊岡市民会館の近く）',
    lat: 35.5411,
    lng: 134.826,
    note: '3歳。昼寝は13時ごろ',
  },
  {
    id: 'k2',
    name: '市役所 あおい',
    kana: 'しやくしょ あおい',
    address: '豊岡市中央町（豊岡市役所の近く）',
    lat: 35.5436,
    lng: 134.8205,
    note: '',
  },
  {
    id: 'k3',
    name: '八条小 りく',
    kana: 'はちじょうしょう りく',
    address: '豊岡市九日市下町（八条小学校の近く）',
    lat: 35.5292,
    lng: 134.8226,
    note: '食物アレルギーあり（卵）',
  },
  {
    id: 'k4',
    name: '妙楽寺 ひまり',
    kana: 'みょうらくじ ひまり',
    address: '豊岡市妙楽寺（妙楽寺の近く）',
    lat: 35.5347,
    lng: 134.816,
    note: '',
  },
  {
    id: 'k5',
    name: '地区センター かなた',
    kana: 'ちくせんたー かなた',
    address: '豊岡市立野町（豊岡地区コミュニティーセンターの近く）',
    lat: 35.5438,
    lng: 134.8262,
    note: '2歳と5歳の兄弟',
  },
  {
    id: 'k6',
    name: '郵便局 めい',
    kana: 'ゆうびんきょく めい',
    address: '豊岡市泉町（豊岡郵便局の近く）',
    lat: 35.5472,
    lng: 134.8193,
    note: '',
  },
];

/** その日の予約の数（日の番号を7で割った余りで決める。1〜3件） */
const PER_DAY = [2, 3, 2, 3, 2, 2, 1];
/** 1日の中の開始時刻（j 番目の予約）と所要（分）の並び */
const STARTS = ['09:00', '12:30', '15:00'];
const MINUTES = [90, 120, 150];
/** 開始（遅）は開始（早）の30分後（幅の中で開始する予約） */
const WINDOW_MINUTES = 30;

const sitters = (): Staff[] =>
  SITTERS.map((s) => ({
    id: s.id,
    name: s.name,
    home: { address: s.address, lat: s.lat, lng: s.lng },
    travelMode: 'DRIVE' as const,
    workDays: s.workDays,
    shiftStart: '08:00',
    shiftEnd: '18:00',
    active: true,
    traits: { qualification: ['保育士'], specialty: ['子ども'], smoker: false, petOk: true },
    requirements: [],
    preferences: [],
    lastDay: null,
    email: '',
    icon: '',
  }));

const families = (): Client[] =>
  FAMILIES.map((f, i) => ({
    id: f.id,
    displayName: f.name,
    kana: f.kana,
    place: { address: f.address, lat: f.lat, lng: f.lng, postalCode: '' },
    note: f.note,
    color: i % 8,
    active: true,
    traits: { pet: false, smoking: false, target: '子ども' },
    requirements: [],
    preferences: [],
    tentative: false,
    entryNote: '',
    keyNote: '',
    parkingNote: '',
    cautionNote: '',
    allowedStaffIds: [],
    stage: 'active' as const,
    referrer: { ...EMPTY_REFERRER },
  }));

/** 今日から14日分の単発の予約（担当はまだ無い）。i 日目の j 番目は 家族 (i + 2j) 番（同じ日に同じお客様は重ならない） */
function bookings(today: string): Visit[] {
  const typeId = ONE_OFF_VISIT_TYPES[0]!.id;
  return datesFrom(today, ONE_OFF_DEMO_DAYS).flatMap((date, i) =>
    Array.from({ length: PER_DAY[i % PER_DAY.length]! }, (_, j): Visit => {
      const start = STARTS[j]!;
      return {
        id: `${date}_o${j + 1}`,
        date,
        clientId: FAMILIES[(i + 2 * j) % FAMILIES.length]!.id,
        windowKind: 'window',
        earliestStart: start,
        latestStart: minutesToHhmm(hhmmToMinutes(start) + WINDOW_MINUTES),
        durationMinutes: MINUTES[(i + j) % MINUTES.length]!,
        staffId: null,
        start: null,
        pinned: false,
        cancelled: false,
        note: '',
        typeId,
        pattern: null,
        cancelKind: null,
      };
    }),
  );
}

/**
 * 単発のデモデータ（呼び名はお客様／シッター）。今日から14日分の単発の予約を、seed の割当で担当付きにしたもの。
 * 繰り返し・伝えた記録は無い。features は機能の入り切り（既定は呼ぶ側の「単発のみ」）
 */
export function createOneOffDemoData(today: string, features: DemoData['org']['features']): DemoData {
  const base = createBlankData(
    today,
    { industry: 'sitter', terms: DEFAULT_TERMS.sitter, features, name: ONE_OFF_DEMO_NAME },
    ONE_OFF_VISIT_TYPES,
  );
  const staff = sitters();
  const clients = families();
  const all = bookings(today);
  const visits = datesFrom(today, ONE_OFF_DEMO_DAYS).flatMap((date) => {
    const day = generateDay(
      date,
      all.filter((v) => v.date === date),
      staff,
      clients,
      base.compat,
    );
    return day.visits;
  });
  return { ...base, staff, clients, visits, availability: [] };
}
