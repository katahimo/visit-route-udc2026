// 単発のデモデータ（PRD D380。ADR-0073）：ベビーシッター型の架空の事業所。今日から2週間分の単発の予約（繰り返しは無い）と、
// 架空のお客様・シッター。担当は seed の手作業らしい割当（generateDay）で決め、乱数・現在時刻は使わない（同じ日付なら同じデータ）。
// 位置は京都市の公共施設のおおよその場所。実在の人・住所は使わない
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
    name: '動物園 ひなた',
    address: '京都市左京区岡崎法勝寺町（京都市動物園）',
    lat: 35.0132,
    lng: 135.785,
    workDays: [1, 2, 3, 4, 5],
  },
  {
    id: 'b2',
    name: '府立大 こはる',
    address: '京都市左京区下鴨半木町（京都府立大学）',
    lat: 35.0469,
    lng: 135.7669,
    workDays: [0, 1, 2, 3, 6],
  },
  {
    id: 'b3',
    name: '待鳳小 いるか',
    address: '京都市北区紫竹西北町（待鳳小学校）',
    lat: 35.0491,
    lng: 135.7466,
    workDays: [2, 3, 4, 5, 6],
  },
  {
    id: 'b4',
    name: '医大 まなぶ',
    address: '京都市上京区河原町通広小路上る（府立医科大学）',
    lat: 35.0243,
    lng: 135.7699,
    workDays: [0, 1, 2, 4, 5, 6],
  },
];

const FAMILIES: FamilySeed[] = [
  {
    id: 'k1',
    name: '堀川高 そら',
    kana: 'ほりかわこう そら',
    address: '京都市中京区四坊堀川町（堀川高校の近く）',
    lat: 35.0052,
    lng: 135.7527,
    note: '3歳。昼寝は13時ごろ',
  },
  {
    id: 'k2',
    name: '御所南小 あおい',
    kana: 'ごしょみなみしょう あおい',
    address: '京都市中京区菊屋町（御所南小学校の近く）',
    lat: 35.016,
    lng: 135.7645,
    note: '',
  },
  {
    id: 'k3',
    name: '養正小 りく',
    kana: 'ようせいしょう りく',
    address: '京都市左京区田中飛鳥井町（養正小学校の近く）',
    lat: 35.0327,
    lng: 135.7787,
    note: '食物アレルギーあり（卵）',
  },
  {
    id: 'k4',
    name: '梅小路小 ひまり',
    kana: 'うめこうじしょう ひまり',
    address: '京都市下京区観喜寺町（梅小路小学校の近く）',
    lat: 34.9884,
    lng: 135.7454,
    note: '',
  },
  {
    id: 'k5',
    name: '開睛小 かなた',
    kana: 'かいせいしょう かなた',
    address: '京都市東山区多門町（開睛小中学校の近く）',
    lat: 34.996,
    lng: 135.7741,
    note: '2歳と5歳の兄弟',
  },
  {
    id: 'k6',
    name: '烏丸中 めい',
    kana: 'からすまちゅう めい',
    address: '京都市上京区相国寺門前町（烏丸中学校の近く）',
    lat: 35.0347,
    lng: 135.76,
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
