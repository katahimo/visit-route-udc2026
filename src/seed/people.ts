// 写した元：katahimo-dev/visit-route-poc @ a46e7db scripts/seedDemo.ts（スタッフ・訪問先の定義）
// スタッフ・訪問先は、京都市の公共施設を擬人化した架空の人物（位置は施設のおおよその場所）。
// 範囲は市バスの密な中心部（上京・中京・下京・東山・左京・北区の南部）。東山の山すそや北区・左京区の住宅地など、坂や細い道で車を停めにくい所も混ぜる。
// 実在の個人の情報は使わない。
import type { TransitFallback, TravelMode } from '../contracts/codes';
import type { Condition, Item, Rule, Traits } from '../contracts/rules';
import { QUALIFICATION_OPTIONS } from './qualifications';

/** 項目の ID（staff 側と client 側） */
export const ITEM_ID = {
  gender: 'gender',
  qualification: 'qualification',
  /** 研修（初期の項目には無い。職員台帳を読み込んで研修の列に値があれば足す。excel/staffLedgerItems） */
  training: 'training',
  experience: 'experience',
  specialty: 'specialty',
  smoker: 'smoker',
  petOk: 'petOk',
  pet: 'pet',
  smoking: 'smoking',
  target: 'target',
} as const;

export const INITIAL_ITEMS: Item[] = [
  { id: ITEM_ID.gender, name: '性別', target: 'staff', kind: 'choice', options: ['女性', '男性'] },
  {
    id: ITEM_ID.qualification,
    name: '資格',
    target: 'staff',
    kind: 'multi',
    options: [...QUALIFICATION_OPTIONS],
  },
  // 始めた年を持ち、条件は年数で比べる（ADR-0070）
  { id: ITEM_ID.experience, name: '経験年数', target: 'staff', kind: 'startYear', options: [] },
  {
    id: ITEM_ID.specialty,
    name: '得意',
    target: 'staff',
    kind: 'multi',
    options: ['高齢', '子ども', '障害', '家事', '料理', '話し相手'],
  },
  { id: ITEM_ID.smoker, name: '喫煙者', target: 'staff', kind: 'flag', options: [] },
  { id: ITEM_ID.petOk, name: 'ペット可', target: 'staff', kind: 'flag', options: [] },
  { id: ITEM_ID.pet, name: 'ペットあり', target: 'client', kind: 'flag', options: [] },
  { id: ITEM_ID.smoking, name: '喫煙環境', target: 'client', kind: 'flag', options: [] },
  { id: ITEM_ID.target, name: '対象', target: 'client', kind: 'choice', options: ['高齢', '子ども', '障害'] },
];

/** 初期の条件（design.md §5 の既定値。最後の sameClient は組み込みの条件で消せない。store の repair が無いデータに足す。ADR-0121） */
export const INITIAL_RULES: Rule[] = [
  { id: 'clientRequirement', type: 'clientRequirement', label: '必要条件', weight: 0, hard: true },
  { id: 'clientPreference', type: 'clientPreference', label: '訪問先の希望', weight: 3, hard: false },
  { id: 'staffRequirement', type: 'staffRequirement', label: 'スタッフの条件', weight: 0, hard: true },
  { id: 'staffPreference', type: 'staffPreference', label: 'スタッフの希望', weight: 2, hard: false },
  { id: 'compatibility', type: 'compatibility', label: '相性', weight: 3, hard: false },
  { id: 'continuity', type: 'continuity', label: 'いつもの担当', weight: 2, hard: false },
  { id: 'balance', type: 'balance', label: '負担の均等', weight: 3, hard: false },
  { id: 'wait', type: 'wait', label: '待ち時間', weight: 3, hard: false },
  { id: 'sameClient', type: 'sameClient', label: '続く訪問は同じ人', weight: 2, hard: false },
];

export type StaffSeed = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  workDays: number[];
  /** 移動手段（都市部らしく公共交通・自転車が多い。公共交通の人の自宅は市バスの停留所の近く） */
  travelMode: TravelMode;
  /** バスで行けないときの手段（公共交通の人だけ。PRD D452。無ければ なし） */
  transitFallback?: TransitFallback;
  shift: [string, string];
  traits: Traits;
  requirements: Condition[];
  preferences: Condition[];
};
const WEEKDAYS = [1, 2, 3, 4, 5];
const ALL = [0, 1, 2, 3, 4, 5, 6];
const std: [string, string] = ['08:00', '18:00'];

export const STAFF_SEEDS: StaffSeed[] = [
  {
    id: 's1',
    name: '市役所 みやこ',
    address: '京都市中京区寺町通御池上る（京都市役所）',
    lat: 35.0117,
    lng: 135.7681,
    travelMode: 'TRANSIT',
    transitFallback: 'BICYCLE',
    workDays: WEEKDAYS,
    shift: std,
    traits: {
      gender: '女性',
      qualification: ['介護福祉士', '看護師', '保育士'],
      experience: 2014,
      specialty: ['高齢', '話し相手'],
      smoker: false,
      petOk: true,
    },
    requirements: [],
    preferences: [{ itemId: 'smoking', op: 'is', value: false }],
  },
  {
    id: 's2',
    name: '駅前 たびお',
    address: '京都市下京区東塩小路町（京都駅）',
    lat: 34.9853,
    lng: 135.7585,
    travelMode: 'BICYCLE',
    workDays: WEEKDAYS,
    shift: std,
    traits: {
      gender: '男性',
      qualification: ['初任者研修'],
      experience: 2024,
      specialty: ['障害', '家事'],
      smoker: true,
      petOk: true,
    },
    requirements: [],
    preferences: [],
  },
  {
    id: 's3',
    name: '気象 さくら',
    address: '京都市中京区西ノ京笠殿町（京都地方気象台）',
    lat: 35.0153,
    lng: 135.7329,
    travelMode: 'TRANSIT',
    workDays: ALL,
    shift: std,
    traits: {
      gender: '女性',
      qualification: ['保育士', '初任者研修'],
      experience: 2021,
      specialty: ['子ども', '家事', '料理'],
      smoker: false,
      petOk: true,
    },
    requirements: [],
    preferences: [{ itemId: 'target', op: 'in', value: ['子ども', '高齢'] }],
  },
  {
    id: 's4',
    name: '府庁 まもる',
    address: '京都市上京区下立売通新町西入（京都府庁）',
    lat: 35.0212,
    lng: 135.7556,
    travelMode: 'TRANSIT',
    transitFallback: 'BICYCLE',
    workDays: WEEKDAYS,
    shift: std,
    traits: {
      gender: '男性',
      // 理学療法士はリハビリの担当（ADR-0012）
      qualification: ['介護福祉士', '理学療法士'],
      experience: 2018,
      specialty: ['高齢', '障害'],
      smoker: false,
      petOk: false,
    },
    requirements: [{ itemId: 'pet', op: 'is', value: false }],
    preferences: [],
  },
  {
    id: 's5',
    name: '病院 つよし',
    address: '京都市中京区壬生東高田町（京都市立病院）',
    lat: 34.9969,
    lng: 135.7351,
    travelMode: 'TRANSIT',
    transitFallback: 'DRIVE',
    workDays: [1, 2, 3, 4, 6],
    shift: ['09:00', '17:00'],
    traits: {
      gender: '男性',
      qualification: ['保育士', '初任者研修'],
      experience: 2025,
      specialty: ['家事'],
      smoker: true,
      petOk: true,
    },
    requirements: [],
    preferences: [],
  },
  {
    id: 's6',
    name: '音楽 かなで',
    address: '京都市中京区油小路通御池下る（堀川音楽高校）',
    lat: 35.0121,
    lng: 135.7528,
    travelMode: 'WALK',
    workDays: [2, 3, 4, 5, 6],
    shift: std,
    traits: {
      gender: '女性',
      qualification: ['看護師', '保育士'],
      experience: 2020,
      specialty: ['子ども', '障害'],
      smoker: false,
      petOk: true,
    },
    requirements: [],
    preferences: [{ itemId: 'smoking', op: 'is', value: false }],
  },
  {
    id: 's7',
    name: '植物園 すみれ',
    address: '京都市左京区下鴨半木町（府立植物園）',
    lat: 35.0497,
    lng: 135.7637,
    travelMode: 'DRIVE',
    workDays: [0, 1, 3, 5],
    shift: ['08:30', '17:30'], // 日曜 16:00 の東山 やすら（女性が必須）に入れる（autoArrange.demo.test）
    traits: {
      gender: '女性',
      // 理学療法士はリハビリの担当（ADR-0012）
      qualification: ['介護福祉士', '初任者研修', '理学療法士'],
      experience: 2011,
      specialty: ['高齢', '家事', '料理', '話し相手'],
      smoker: false,
      petOk: false,
    },
    requirements: [{ itemId: 'pet', op: 'is', value: false }],
    preferences: [],
  },
  {
    id: 's8',
    name: '学校 はぎお',
    address: '京都市北区小山東大野町（紫明小学校）',
    lat: 35.0427,
    lng: 135.7568,
    travelMode: 'DRIVE',
    workDays: [0, 1, 2, 3, 4, 5],
    shift: std,
    traits: {
      gender: '男性',
      qualification: ['保育士', '初任者研修'],
      experience: 2023,
      specialty: ['障害', '話し相手'],
      smoker: true,
      petOk: true,
    },
    requirements: [],
    preferences: [],
  },
];

export type ClientSeed = {
  id: string;
  name: string;
  /** よみ（ひらがな。PRD D61） */
  kana: string;
  address: string;
  lat: number;
  lng: number;
  /**
   * 平日の約束：[時間の約束, 開始(最早), 開始(最遅), 分]。
   * デモでは全員が希望の時刻ちょうど（PoC本体の seed の「幅」の訪問は、幅の始まりの時刻ちょうどに変えた。2026-10-13 利用者の決定）
   */
  slot: ['fixed' | 'window', string, string, number];
  note?: string;
  /** 土日も訪問する */
  weekend?: boolean;
  /** 対象・ペットあり・喫煙環境 */
  target: '高齢' | '子ども' | '障害';
  pet?: boolean;
  smoking?: boolean;
  requirements?: Condition[];
  preferences?: Condition[];
};

const needChildcare: Condition = { itemId: 'qualification', op: 'hasAny', value: ['保育士'] };
const exp = (n: number): Condition => ({ itemId: 'experience', op: 'gte', value: n });
const talk: Condition = { itemId: 'specialty', op: 'hasAny', value: ['話し相手'] };
const female: Condition = { itemId: 'gender', op: 'is', value: '女性' };
const male: Condition = { itemId: 'gender', op: 'is', value: '男性' };

export const CLIENT_SEEDS: ClientSeed[] = [
  {
    id: 'c1',
    name: '図書館 ふみ',
    kana: 'としょかん ふみ',
    address: '京都市左京区岡崎成勝寺町（府立図書館）',
    lat: 35.0132,
    lng: 135.7815,
    slot: ['fixed', '09:00', '09:00', 60],
    note: '本の返却日を気にしています',
    weekend: true,
    target: '高齢',
    preferences: [exp(3)],
  },
  {
    id: 'c2',
    name: '船岡山 しばお',
    kana: 'ふなおかやま しばお',
    address: '京都市北区紫野北舟岡町（船岡山公園）',
    lat: 35.0391,
    lng: 135.7417,
    slot: ['fixed', '10:30', '10:30', 60],
    note: '坂の上です。冬は路面に注意',
    target: '高齢',
    pet: true,
  },
  {
    id: 'c3',
    name: '御苑 いやし',
    kana: 'ぎょえん いやし',
    address: '京都市上京区烏丸通丸太町上る（京都御苑）',
    lat: 35.0234,
    lng: 135.7632,
    slot: ['fixed', '13:00', '13:00', 90],
    target: '高齢',
    preferences: [talk],
  },
  {
    id: 'c4',
    name: '高倉小 わかば',
    kana: 'たかくらしょう わかば',
    address: '京都市中京区高倉通六角下る（高倉小学校）',
    lat: 35.0069,
    lng: 135.7623,
    slot: ['fixed', '10:30', '10:30', 60],
    note: 'かぎはポストへ',
    weekend: true,
    target: '子ども',
    requirements: [needChildcare],
  },
  {
    id: 'c5',
    name: '市場 あじこ',
    kana: 'いちば あじこ',
    address: '京都市下京区朱雀分木町（中央卸売市場）',
    lat: 34.9934,
    lng: 135.7421,
    slot: ['fixed', '11:00', '11:00', 60],
    note: 'うす味が好き',
    target: '高齢',
    smoking: true,
    preferences: [exp(5), talk],
  },
  {
    id: 'c6',
    name: 'マンガ館 ひかる',
    kana: 'まんがかん ひかる',
    address: '京都市中京区烏丸通御池上る（国際マンガミュージアム）',
    lat: 35.012,
    lng: 135.7594,
    slot: ['fixed', '14:00', '14:00', 60],
    note: '香りにびんかん',
    weekend: true,
    target: '障害',
    requirements: [female],
  },
  {
    id: 'c7',
    name: '大学 ほしみ',
    kana: 'だいがく ほしみ',
    address: '京都市下京区下之町（京都市立芸術大学）',
    lat: 34.9862,
    lng: 135.7637,
    slot: ['fixed', '10:00', '10:00', 45],
    note: '夜ふかしなので午前はゆっくり',
    target: '高齢',
  },
  {
    id: 'c8',
    name: '歴史館 しおり',
    kana: 'れきしかん しおり',
    address: '京都市下京区御幸町通仏光寺下る（学校歴史博物館）',
    lat: 35.0008,
    lng: 135.7657,
    slot: ['fixed', '13:30', '13:30', 60],
    target: '子ども',
    requirements: [needChildcare],
  },
  {
    id: 'c9',
    name: '二条城 まちお',
    kana: 'にじょうじょう まちお',
    address: '京都市中京区二条通堀川西入（二条城）',
    lat: 35.0139,
    lng: 135.7477,
    slot: ['fixed', '09:00', '09:00', 30],
    weekend: true,
    target: '障害',
    preferences: [{ itemId: 'specialty', op: 'hasAny', value: ['障害'] }],
  },
  {
    id: 'c10',
    name: '区役所 ひびき',
    kana: 'くやくしょ ひびき',
    address: '京都市上京区今出川通室町西入（上京区役所）',
    lat: 35.0296,
    lng: 135.7567,
    slot: ['fixed', '15:00', '15:00', 45],
    note: '音に敏感。チャイムは1回',
    target: '障害',
    preferences: [exp(3)],
  },
  {
    id: 'c11',
    name: '郵便局 あさお',
    kana: 'ゆうびんきょく あさお',
    address: '京都市下京区東塩小路町（京都中央郵便局）',
    lat: 34.9866,
    lng: 135.7568,
    slot: ['fixed', '08:30', '08:30', 30],
    note: '朝が早い',
    target: '高齢',
    smoking: true,
    requirements: [male],
  },
  {
    id: 'c12',
    name: '浄水場 なぎさ',
    kana: 'じょうすいじょう なぎさ',
    address: '京都市東山区東小物座町（蹴上浄水場）',
    lat: 35.0068,
    lng: 135.7905,
    slot: ['fixed', '10:00', '10:00', 60],
    weekend: true,
    target: '高齢',
  },
  {
    id: 'c13',
    name: '北白川 あかり',
    kana: 'きたしらかわ あかり',
    address: '京都市左京区北白川上別当町（北白川小学校）',
    lat: 35.032,
    lng: 135.7929,
    slot: ['fixed', '16:00', '16:00', 60],
    target: '子ども',
    pet: true,
    preferences: [exp(3)],
  },
  {
    id: 'c14',
    name: '円山 ほまれ',
    kana: 'まるやま ほまれ',
    address: '京都市東山区円山町（円山公園）',
    lat: 35.0037,
    lng: 135.7819,
    slot: ['fixed', '10:00', '10:00', 45],
    note: '階段が多い家',
    target: '高齢',
    preferences: [exp(3)],
  },
  {
    id: 'c15',
    name: '紫竹小 なおみ',
    kana: 'しちくしょう なおみ',
    address: '京都市北区紫竹上園生町（紫竹小学校）',
    lat: 35.0536,
    lng: 135.7505,
    slot: ['fixed', '15:30', '15:30', 60],
    weekend: true,
    target: '子ども',
    requirements: [needChildcare],
  },
  {
    id: 'c16',
    name: '下鴨小 かける',
    kana: 'しもがもしょう かける',
    address: '京都市左京区下鴨宮崎町（下鴨小学校）',
    lat: 35.0374,
    lng: 135.7684,
    slot: ['fixed', '13:00', '13:00', 30],
    target: '子ども',
    preferences: [{ itemId: 'specialty', op: 'hasAny', value: ['子ども'] }],
  },
  {
    id: 'c17',
    name: '梅小路 のりこ',
    kana: 'うめこうじ のりこ',
    address: '京都市下京区観喜寺町（梅小路公園）',
    lat: 34.9866,
    lng: 135.746,
    slot: ['fixed', '11:30', '11:30', 45],
    target: '高齢',
    pet: true,
  },
  {
    id: 'c18',
    name: '東山 やすら',
    kana: 'ひがしやま やすら',
    address: '京都市東山区清水五丁目（東山区役所）',
    lat: 34.9971,
    lng: 135.7764,
    slot: ['fixed', '16:00', '16:00', 60],
    weekend: true,
    target: '高齢',
    requirements: [female],
  },
  {
    id: 'c19',
    name: '劇場 うたお',
    kana: 'げきじょう うたお',
    address: '京都市左京区岡崎最勝寺町（ロームシアター京都）',
    lat: 35.0145,
    lng: 135.7837,
    slot: ['fixed', '10:30', '10:30', 60],
    note: '歌が好き',
    target: '障害',
    smoking: true,
  },
  {
    id: 'c20',
    name: '学舎 みのり',
    kana: 'がくしゃ みのり',
    address: '京都市東山区泉涌寺山内町（東山泉小中学校）',
    lat: 34.9794,
    lng: 135.7785,
    slot: ['fixed', '13:00', '13:00', 60],
    weekend: true,
    target: '高齢',
    pet: true,
    smoking: true,
  },
];

/** 相性の初期値（clientId → staffId → 2=◎ 1=○ -1=△ -2=×）。× は PoC本体の NG（c2→s2、c12→s7） */
export const INITIAL_COMPAT: Record<string, Record<string, 2 | 1 | -1 | -2>> = {
  c1: { s1: 2, s7: 1 },
  c2: { s2: -2 },
  c3: { s7: 2 },
  c4: { s3: 2, s6: 1 },
  c5: { s1: 1, s4: -1 },
  c6: { s6: 2, s3: 1 },
  c8: { s6: 2 },
  c9: { s8: 1 },
  c10: { s4: -1, s5: -1 },
  c12: { s7: -2 },
  c13: { s3: 2 },
  c14: { s4: 1 },
  c15: { s3: 1 },
  c16: { s5: 1 },
  c17: { s1: 2 },
  c19: { s8: 2 },
  c20: { s2: -1 },
};

/**
 * 訪問先の決まりごと（PRD D66。ADR-0013）の例。数人だけに入れる。どれも架空（実在の住所・鍵の番号ではない）
 */
export const VISIT_RULE_SEEDS: Record<
  string,
  { entryNote?: string; keyNote?: string; parkingNote?: string; cautionNote?: string }
> = {
  c2: {
    entryNote: 'インターホンを押してから玄関へ（犬がいます）',
    parkingNote: '坂の下の空き地に1台（家の前には停めない）',
    cautionNote: '冬は坂が凍るので歩いて上がる',
  },
  c4: {
    entryNote: 'チャイムは鳴らさずノック（お昼寝中のことがある）',
    keyNote: 'ポストの中のキーボックス（番号は事務所で確認）',
  },
  c9: {
    entryNote: 'オートロック。部屋番号のあと「呼出」',
    parkingNote: '近くのコインパーキング（領収書をもらう）',
  },
  c13: {
    keyNote: 'ご家族が開けます（9時より前は不在）',
    cautionNote: '玄関の段差が高い。手すりを使ってもらう',
  },
};

/**
 * 紹介元（PRD D73。ADR-0015）の例。数人だけに入れる。どれも架空の事業所・番号（実在しない）
 */
export const REFERRER_SEEDS: Record<string, { name: string; contact: string; note: string; email: string }> = {
  c1: {
    name: 'あおば相談室（架空）',
    contact: '075-000-0001',
    note: '担当の方は午前に連絡がつきやすい',
    email: 'aoba-soudan@example.com',
  },
  c5: { name: 'ひかり支援センター（架空）', contact: '075-000-0002', note: '', email: 'hikari-center@example.com' },
  c11: {
    name: 'あおば相談室（架空）',
    contact: '075-000-0001',
    note: '月末に実績の確認あり',
    email: 'aoba-soudan@example.com',
  },
};

/**
 * 〈スタッフ〉のメールアドレス（PRD D91。ADR-0017）：架空（example.com）。メールの無い人の「未登録」の見え方も試せるよう、
 * 何人かだけに入れる
 */
export const STAFF_EMAIL_SEEDS: Record<string, string> = {
  s1: 'miyako@example.com',
  s2: 'tabio@example.com',
  s3: 'sakura@example.com',
  s4: 'mamoru@example.com',
  s6: 'kanade@example.com',
};
