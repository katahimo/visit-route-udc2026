import { z } from 'zod';
import { INDUSTRIES, TRANSIT_FALLBACKS, TRAVEL_MODES, WINDOW_KINDS } from './codes';
import { featuresSchema } from './features';
import { conditionSchema, traitsSchema } from './rules';
import { MAX_SLOTS, slotsError } from './slots';
import { LINE_TRAVEL_DEFAULT, lineTravelSchema, ROAD_TRAVEL_DEFAULT, roadTravelSchema } from './travelSettings';

/**
 * データ一式（DemoData）の中の1件ごとの形。PoC本体 packages/shared/src/contracts/documents.ts を元に、
 * ログイン・事業所の分離に関わるもの（email・uid・orgId）を除き、特性（traits）と条件を足した（ADR-0002）。
 * PoC本体の requiredGender は「性別」項目＋必要条件、ngStaffIds は相性 ×（-2）に移した。
 */

export const hhmmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, '時刻は HH:mm で入力してください');
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日付は YYYY-MM-DD です');
export const idSchema = z.string().min(1).max(100);

export const latLngSchema = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
export type LatLng = z.infer<typeof latLngSchema>;

export const placeSchema = z.object({
  address: z.string().max(200),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
});
export type Place = z.infer<typeof placeSchema>;

/**
 * メールアドレス（PRD D91。ADR-0017）：空か、緩い形（文字 ＠ 文字。空白・@・区切りの「,;<>"」と、mailto の URL を壊す「?&=%#/」は含まない）。
 * 細かい形は見ない（メールアプリが確かめる）。入力の全角・前後の空白は画面・Excel が lib/mailto の normalizeEmail で直してから入れる
 */
export const EMAIL_PATTERN = /^[^\s@,;<>"?&=%#/]+@[^\s@,;<>"?&=%#/]+$/;
export const emailSchema = z
  .string()
  .max(254)
  .refine((s) => s === '' || EMAIL_PATTERN.test(s), 'メールアドレスの形ではありません（例 name@example.com）');

/**
 * 〈スタッフ〉のアイコン（PRD D299。ADR-0050）：印（StaffMark）の中に出す1〜2文字（絵文字も可）。'' は未設定（既定＝苗字の最初の1文字）。
 * 文字の数は見た目の1文字（書記素。結合した絵文字も1文字）で数える。画像は持たない（localStorage を圧迫するため）
 */
export const STAFF_ICON_MAX = 2;
let segmenter: Intl.Segmenter | null | undefined;
/** 書記素の区切り（1つを使い回す。Intl.Segmenter が無ければ null） */
export function graphemeSegmenter(): Intl.Segmenter | null {
  if (segmenter === undefined)
    segmenter =
      typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null;
  return segmenter;
}
/** 見た目の文字の数（書記素。Intl.Segmenter が無ければコードポイントの数） */
export function graphemeCount(s: string): number {
  if (s.length <= 1) return s.length;
  const seg = graphemeSegmenter();
  if (!seg) return Array.from(s).length;
  let n = 0;
  for (const _ of seg.segment(s)) n++;
  return n;
}
/** アイコンのコード単位（UTF-16）の上限。結合した絵文字2つでも収まる長さ */
export const STAFF_ICON_MAX_UNITS = 32;
/**
 * 読み込みの検査は形だけ（文字列・前後の空白なし・32コード単位まで）。見た目で2文字までの検査は Intl.Segmenter に頼るので、
 * 入れる所（画面の lib/staffMark の staffIconError・Excel の readStaffIcon）で行い、保存データの読み込みでは見ない
 * （Segmenter の無い環境・数え方の違いで、保存データ全体が読めなくならないように）
 */
export const staffIconSchema = z
  .string()
  .max(STAFF_ICON_MAX_UNITS)
  .refine((s) => s === s.trim(), 'アイコンの前後に空白は入れられません');

/** 移動時間（片道・分）の上限（PRD D429。ADR-0096）。新幹線・飛行機の片道でも収まる長さ */
export const TRAVEL_MINUTES_MAX = 720;

/**
 * 〈利用者さん〉の場所（PRD D86。ADR-0016）：場所に郵便番号を足したもの。郵便番号は空か7桁の数字（ハイフンなし）。
 * 入力のハイフン・全角数字は画面・Excel が lib/geocode の normalizePostalCode で直してから入れる。無い古いデータは ''
 */
export const clientPlaceSchema = placeSchema.extend({
  postalCode: z
    .string()
    .regex(/^(\d{7})?$/, '郵便番号は7桁の数字で入れてください')
    .default(''),
  /**
   * 移動時間（片道・分。PRD D429。ADR-0096）：新幹線・飛行機など距離で見積もれないときに手で決める。
   * 入っていれば、この〈利用者さん〉への・からの移動は、どこから来ても（どこへ行っても）この分数とみる（距離は 0 m＝交通費に入れない）。
   * 無い＝距離から見積もる。無い古いデータも同じ
   */
  travelMinutes: z.number().int().min(1).max(TRAVEL_MINUTES_MAX).optional(),
  /**
   * 遠方（出張。PRD D429。ADR-0096）：true なら、この訪問の日は、その担当はこの〈利用者さん〉の訪問だけを回る
   * （前後にほかの〈利用者さん〉の訪問をつながない）。家を出る時刻は勤務の開始に縛らない。無い＝false
   */
  farTrip: z.boolean().optional(),
});
export type ClientPlace = z.infer<typeof clientPlaceSchema>;

/**
 * 期間つきの訪問先（住所2。PRD D439。ADR-0105）：契約者の住所（place）と違う所へ、決まった期間だけ訪ねるとき。
 * 訪問の日が from〜to（両端を含む。空は限らない）に入れば、その日の訪問先は住所2（domain/place2 の placeOn）。
 * 移動時間・遠方（place の travelMinutes・farTrip）は place の住所のものなので、住所2 の日は使わない。
 * 予約システムの顧客の CSV の「住所2」から読む（正本は予約システム。読み直すたびに置き換える）。無い＝住所2 なし
 */
export const clientPlace2Schema = placeSchema.extend({
  postalCode: z
    .string()
    .regex(/^(\d{7})?$/, '郵便番号は7桁の数字で入れてください')
    .default(''),
  /** 適用開始日（YYYY-MM-DD。空＝限らない） */
  from: z.union([dateSchema, z.literal('')]).default(''),
  /** 適用終了日（YYYY-MM-DD。空＝限らない） */
  to: z.union([dateSchema, z.literal('')]).default(''),
});
export type ClientPlace2 = z.infer<typeof clientPlace2Schema>;

export const termsSchema = z.object({ client: z.string().max(10), staff: z.string().max(10) });
export type Terms = z.infer<typeof termsSchema>;

/** 拘束の上限の既定（時間。ADR-0015） */
export const SPAN_LIMIT_DEFAULT_HOURS = 10;

/** 道路の所要の表に入れる地点の上限 */
export const ROAD_POINTS_MAX = 500;
/** 地点ごとに残す行き先の数（道路の所要の近い順。遠い組は直線距離から見積もる。ADR-0101） */
export const ROAD_NEAR_K = 50;

/**
 * 道路の所要の表（PRD D436。ADR-0101）：OSRM（OpenStreetMap の道路・車）から押したときに取った、地点どうしの所要（秒）と道のり（m）。
 * 全組を取り、地点ごとに所要の近い順に ROAD_NEAR_K 件だけ残す（保存を小さくする）。
 * near[i][k] は行き先の地点の番号、seconds[i][k]・meters[i][k] は points[i] → points[near[i][k]]。道が見つからない組は残さない。
 * 地点は緯度・経度（小数5桁）で重複なし
 */
export const roadTableSchema = z.object({
  /** 取った時刻（ms） */
  at: z.number(),
  points: z.array(latLngSchema).max(ROAD_POINTS_MAX),
  near: z.array(z.array(z.number().int().min(0)).max(ROAD_NEAR_K)),
  seconds: z.array(z.array(z.number().min(0)).max(ROAD_NEAR_K)),
  meters: z.array(z.array(z.number().min(0)).max(ROAD_NEAR_K)),
});
export type RoadTable = z.infer<typeof roadTableSchema>;

/** 公共交通の所要の表に入れる地点の上限（道路の表と同じ） */
export const TRANSIT_POINTS_MAX = ROAD_POINTS_MAX;
/** 地点ごとに残す行き先の数（公共交通の所要の近い順。遠い組は直線距離から見積もる。道路の表と同じ考え方） */
export const TRANSIT_NEAR_K = ROAD_NEAR_K;
/** 表に入れるフィードの数の上限 */
export const TRANSIT_FEEDS_MAX = 100;
/** 代表の時間帯の既定（この間の10分おきの出発の所要を平均する） */
export const TRANSIT_FROM_DEFAULT = '09:00';
export const TRANSIT_TO_DEFAULT = '17:00';
/** 歩きの上限（分）：時刻表の経路が無く直接歩くとこれを超える出発は「行けない」。出発の半分を超えて行けない組は「公共交通で行けない」（ADR-0116） */
export const TRANSIT_WALK_MAX_MIN = 20;

/** 時刻表の取り寄せ先（PRD D455。ADR-0118）：gtfsData＝GTFSデータリポジトリ（gtfs-data.jp）、odpt＝公共交通オープンデータセンター、kyotoCity＝京都市オープンデータ（ADR-0134） */
export const TRANSIT_SOURCES = ['gtfsData', 'odpt', 'kyotoCity'] as const;
export type TransitSource = (typeof TRANSIT_SOURCES)[number];

/**
 * 公共交通の所要の表に使った GTFS フィードの出典（GTFSデータリポジトリ gtfs-data.jp か公共交通オープンデータセンターの1件）。
 * 画面に出典とライセンスを出すために持つ（CC BY などの表示の義務）
 */
export const transitFeedSchema = z.object({
  /** 組織 ID（gtfs-data.jp の organization_id） */
  orgId: z.string().min(1).max(100),
  /** フィード ID（gtfs-data.jp の feed_id） */
  feedId: z.string().min(1).max(100),
  orgName: z.string().max(200),
  feedName: z.string().max(200),
  /** ライセンスの名前（例 CC BY 4.0） */
  license: z.string().max(200),
  licenseUrl: z.string().max(500).optional(),
  /** フィードの版（feed_info.txt の feed_version。無ければ無し） */
  feedVersion: z.string().max(200).optional(),
  /** 最終公開日（gtfs-data.jp の last_published_at。YYYY-MM-DD） */
  publishedAt: dateSchema.optional(),
  /**
   * 取り寄せ先（PRD D455。ADR-0118）。無い（古い表）＝gtfsData。odpt のフィードを使った表は、出典・保証しないこと・
   * 事業者へ問い合わせないこと・問い合わせ先を画面に出す（公共交通オープンデータ基本ライセンスの利用者への通知）。kyotoCity は加工したことも
   */
  source: z.enum(TRANSIT_SOURCES).optional(),
});
export type TransitFeed = z.infer<typeof transitFeedSchema>;

export const TRANSIT_BANDS_MAX = 6;
/**
 * 表の時間帯ごとの所要 bands（ADR-0132。無い古い表は差を出さない。移動の診断で見るだけで、移動の行列は本体の平均のまま）。
 * from〜to の10分おきの出発の平均。行き先は本体の near と共通で seconds[i][k] は points[i] → points[near[i][k]]（行けない組は 0）
 */
export const transitBandSchema = z.object({
  from: hhmmSchema,
  to: hhmmSchema,
  seconds: z.array(z.array(z.number().min(0)).max(TRANSIT_NEAR_K)).max(TRANSIT_POINTS_MAX),
  unreachable: z.array(z.string().max(84)).max(TRANSIT_POINTS_MAX),
});
export type TransitBand = z.infer<typeof transitBandSchema>;

/**
 * 公共交通の所要の表：GTFS（GTFSデータリポジトリの時刻表）から押したときに作った、地点どうしの所要（秒）。
 * 代表日 date の from〜to の10分おきの出発ごとに「着く時刻 − 出発時刻」（待ち・歩きを含む）を出し、その平均を所要とする
 * （全部歩くほうが早い出発は歩きの所要）。地点ごとに所要の近い順に TRANSIT_NEAR_K 件だけ残す。
 * near[i][k] は行き先の地点の番号、seconds[i][k] は points[i] → points[near[i][k]]。地点は緯度・経度（小数5桁）で重複なし。
 * 道のり（m）は持たない（交通費は直線距離からの見積もりのまま）。
 * 出発のうち「行けない」（TRANSIT_WALK_MAX_MIN）ものは平均に入れず、半分を超えて行けない組は「公共交通で行けない」として
 * near に入れず unreachable に印を付ける（ADR-0116）
 */
export const transitTableSchema = z.object({
  /** 作った時刻（ms） */
  at: z.number(),
  /** 代表日（この日に走る便で計算した） */
  date: dateSchema,
  /** 代表の時間帯（出発の最初と最後） */
  from: hhmmSchema,
  to: hhmmSchema,
  /** 使ったフィードの出典 */
  feeds: z.array(transitFeedSchema).max(TRANSIT_FEEDS_MAX),
  points: z.array(latLngSchema).max(TRANSIT_POINTS_MAX),
  near: z.array(z.array(z.number().int().min(0)).max(TRANSIT_NEAR_K)),
  seconds: z.array(z.array(z.number().min(0)).max(TRANSIT_NEAR_K)),
  /**
   * 公共交通で行けない組の印（ADR-0116）。[i] は points[i] から行けない行き先の番号を地点の数の bit の列（j は j>>3 バイト目の j&7 bit）
   * にした base64（無ければ ''）。near に無い組を「遠いが行ける」と「行けない」に正確に分ける。番号の配列でなく bit の列なのは、
   * 行けない組が大半の地方でも少ない都市でも大きさが地点の数で決まる（500 地点で1行 84 文字）ため。無い古い表は今までどおり
   */
  unreachable: z.array(z.string().max(84)).max(TRANSIT_POINTS_MAX).optional(),
  bands: z.array(transitBandSchema).max(TRANSIT_BANDS_MAX).optional(),
});
export type TransitTable = z.infer<typeof transitTableSchema>;

export const orgSchema = z.object({
  name: z.string().min(1).max(100),
  industry: z.enum(INDUSTRIES),
  terms: termsSchema,
  /** 交通費の単価（円/km）。稼働の見込み（PRD D72）の交通費に使う。0 なら交通費を出さない */
  fareYenPerKm: z.number().min(0).max(1000),
  /**
   * 拘束の上限（時間。0.5刻み。PRD D72。ADR-0015）。稼働の見込みで、拘束（最初の訪問の開始〜最後の訪問の終わり）が
   * これを超える日に注意を出す（AI案の条件には入れない。注意だけ）。0 なら注意しない。無い古いデータは 10
   */
  spanLimitHours: z.number().min(0).max(24).multipleOf(0.5).default(SPAN_LIMIT_DEFAULT_HOURS),
  /**
   * 機能の入り切り（PRD D216。ADR-0028）。機能の ID → 入・切。無い ID は入。無い古いデータ・初期データは {}（すべて入）。
   * 知らない ID は読むときに捨てる。Excel のブックには入れない
   */
  features: featuresSchema.default({}),
  /** 道路の移動時間の補正（PRD D436。ADR-0101）。無い古いデータは既定（駐車 5分・混雑係数 1.5）。Excel のブックには入れない */
  roadTravel: roadTravelSchema.default(ROAD_TRAVEL_DEFAULT),
  /** 直線距離からの見積もりの係数（PRD D436。ADR-0101）。無い古いデータは既定（1.3・25km/h）。Excel のブックには入れない */
  lineTravel: lineTravelSchema.default(LINE_TRAVEL_DEFAULT),
});
export type Org = z.infer<typeof orgSchema>;

export const staffSchema = z.object({
  id: idSchema,
  name: z.string().min(1).max(50),
  home: placeSchema,
  travelMode: z.enum(TRAVEL_MODES),
  /**
   * 公共交通で行けないときの手段（PRD D452。ADR-0116）。travelMode が TRANSIT のときだけ効き、公共交通の所要の表で「公共交通で行けない」組を
   * この手段で計る（NONE はその組をつながない）。無い（古いデータ・未設定）＝NONE
   */
  transitFallback: z.enum(TRANSIT_FALLBACKS).optional(),
  /** 0=日〜6=土 */
  workDays: z.array(z.number().int().min(0).max(6)).max(7),
  shiftStart: hhmmSchema,
  shiftEnd: hhmmSchema,
  active: z.boolean(),
  /** スタッフの特性（target='staff' の項目の値） */
  traits: traitsSchema,
  /** スタッフ側の必要条件（訪問先の特性に対して。例：ペットなし）。満たさない訪問先は rule 'staffRequirement' */
  requirements: z.array(conditionSchema).max(20),
  /** スタッフ側の希望（訪問先の特性に対して）。rule 'staffPreference' */
  preferences: z.array(conditionSchema).max(20),
  /**
   * 最終勤務日（PRD D71。ADR-0015）。null＝なし。この日の翌日からは勤務なし（domain/availability の availabilityOf が
   * 稼働時間帯を空にする。日ごとの上書きも見ない）。退職・担当替えで入れ、担当の振り直しは〈スタッフ〉の画面から。無い古いデータは null
   */
  lastDay: dateSchema.nullable().default(null),
  /** メールアドレス（任意。PRD D91。ADR-0017）。予定をメールアプリで開くときの宛先。無い古いデータは '' */
  email: emailSchema.default(''),
  /** 印（StaffMark）の中の1〜2文字（PRD D299。ADR-0050）。'' は未設定（苗字の最初の1文字）。無い古いデータは '' */
  icon: staffIconSchema.default(''),
  /** メモ（任意。PRD D497）。ほかのソフトの職員一覧から読んだ所属・電話・入社年月日などを残す。無い（古いデータ・空）は省く */
  note: z.string().max(500).optional(),
});
export type Staff = z.infer<typeof staffSchema>;

/**
 * 〈利用者さん〉の段階（PRD D73。ADR-0015）：相談受付 → 顔合わせ → 契約 → 利用中 → 終了。
 * 予定・AI案の対象（active）は「利用中」と、利用中の前で枠を仮押さえ（tentative）している人だけ（lib/clientStage の stageFlags）
 */
export const CLIENT_STAGES = ['inquiry', 'meeting', 'contract', 'active', 'ended'] as const;
export type ClientStage = (typeof CLIENT_STAGES)[number];

/** 紹介元（PRD D73）：名前・相談員・連絡先・メモ。呼び方は中立の「紹介元」（役割の名前を直書きしない） */
export const referrerSchema = z.object({
  name: z.string().max(50),
  contact: z.string().max(100),
  note: z.string().max(200),
  /** メールアドレス（任意。PRD D91。ADR-0017）。空き枠の案内文を BCC で送る宛先。無い古いデータは '' */
  email: emailSchema.default(''),
  /** 紹介元の相談員（担当者の名前。任意。PRD D467。ADR-0122）。無い（古いデータ・空）は省く */
  person: z.string().max(50).optional(),
});
export type Referrer = z.infer<typeof referrerSchema>;
export const EMPTY_REFERRER: Referrer = { name: '', contact: '', note: '', email: '' };

/**
 * 段階の無い古いデータの読み替え（ADR-0015）：active が false なら「終了」、仮押さえ（tentative）なら「相談受付」
 * （仮押さえのまま。予定に入るのは今までどおり）、それ以外は「利用中」
 */
export function stageOfLegacy(o: { active?: unknown; tentative?: unknown }): ClientStage {
  if (o.active === false) return 'ended';
  if (o.tentative === true) return 'inquiry';
  return 'active';
}

const clientObject = z.object({
  id: idSchema,
  displayName: z.string().min(1).max(50),
  /** よみ（ひらがな・任意。PRD D61）。検索に使う。無い古いデータは '' */
  kana: z.string().max(50).default(''),
  /** 場所（住所・位置・郵便番号。ADR-0016）。住所2 があれば契約者の住所 */
  place: clientPlaceSchema,
  /** 期間つきの訪問先（住所2。ADR-0105）。無い＝住所2 なし */
  place2: clientPlace2Schema.optional(),
  note: z.string().max(500),
  /** 色の丸の番号（0〜7） */
  color: z.number().int().min(0).max(7),
  active: z.boolean(),
  /** 訪問先の特性（target='client' の項目の値。例：ペットあり・対象=子ども） */
  traits: traitsSchema,
  /** 訪問先の必要条件（スタッフの特性に対して。例：性別=女性、資格に看護師）。rule 'clientRequirement' */
  requirements: z.array(conditionSchema).max(20),
  /** 訪問先の希望（スタッフの特性に対して。例：経験3年以上）。rule 'clientPreference' */
  preferences: z.array(conditionSchema).max(20),
  /** 仮押さえ（D47。問い合わせの試算から仮に押さえた〈利用者さん〉。ADR-0012）。無い古いデータは false */
  tentative: z.boolean().default(false),
  /** 訪問先の決まりごと（PRD D66。ADR-0013）：入り方（インターホン等）。無い古いデータは '' */
  entryNote: z.string().max(200).default(''),
  /** 訪問先の決まりごと：鍵 */
  keyNote: z.string().max(200).default(''),
  /** 訪問先の決まりごと：駐車場 */
  parkingNote: z.string().max(200).default(''),
  /** 訪問先の決まりごと：注意 */
  cautionNote: z.string().max(200).default(''),
  /**
   * 担当できる人（PRD D68。ADR-0014）：〈スタッフ〉の ID の並び。空＝限らない（だれでも）。社内の決まり（「この方は2人だけ」）を表し、
   * 限った人以外との組は matching が可否で外す（理由 ruleId 'allowedStaff'。常に必須）。休止中・いない人は数えず
   * （store の repair が除く）、限った人が全員いなくなったら限らない。無い古いデータは []
   */
  allowedStaffIds: z.array(idSchema).max(50).default([]),
  /** 段階（PRD D73。ADR-0015）。無い古いデータは stageOfLegacy で読み替える。active・tentative との食い違いは store の repair が段階に合わせる */
  stage: z.enum(CLIENT_STAGES),
  /** 紹介元（PRD D73）。無い古いデータは空 */
  referrer: referrerSchema.default(EMPTY_REFERRER),
});
export const clientSchema = z.preprocess((raw) => {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw;
  const o = raw as Record<string, unknown>;
  return o.stage === undefined ? { ...o, stage: stageOfLegacy(o) } : raw;
}, clientObject);
export type Client = z.infer<typeof clientSchema>;

/**
 * 訪問の種類（ADR-0012。利用者が足す。最大20）。担当に必要な条件（requirements。スタッフの特性に対して）は常に必須
 */
export const visitTypeSchema = z.object({
  id: idSchema,
  name: z.string().min(1).max(20),
  /** 色の丸の番号（〈利用者さん〉と同じ8色） */
  color: z.number().int().min(0).max(7),
  /** 標準の所要（新しい訪問・パターンの初期値だけ） */
  durationMinutes: z.number().int().min(5).max(720),
  /** 担当に必要な条件（スタッフの特性に対して）。常に必須 */
  requirements: z.array(conditionSchema).max(20),
  note: z.string().max(200),
});
export type VisitType = z.infer<typeof visitTypeSchema>;

/** 種類の上限（ADR-0012） */
export const MAX_VISIT_TYPES = 20;

/** 繰り返し方（ADR-0013）：'weekly'＝everyWeeks 週ごと、'monthly'＝毎月の第N週（monthWeeks） */
export const PATTERN_REPEATS = ['weekly', 'monthly'] as const;

/** 曜日ごとの開始（早）〜（遅）の上書き（ADR-0013） */
export const patternDayTimeSchema = z.object({
  /** 0=日〜6=土 */
  weekday: z.number().int().min(0).max(6),
  earliestStart: hhmmSchema,
  latestStart: hhmmSchema,
});

/** 曜日ごとのいつもの開始（繰り返しの欄で入れる。ADR-0062） */
export const patternUsualStartSchema = z.object({
  /** 0=日〜6=土 */
  weekday: z.number().int().min(0).max(6),
  start: hhmmSchema,
});

/** 定期パターン（ADR-0012。利用者さんごと。複数持てる） */
export const patternSchema = z
  .object({
    id: idSchema,
    clientId: idSchema,
    /** null＝種類を問わない */
    typeId: idSchema.nullable(),
    /** 0=日〜6=土 */
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    /** 1＝毎週、2＝隔週…。from を含む週（日曜はじまり）を1週目。repeat が 'monthly' のときは使わない */
    everyWeeks: z.number().int().min(1).max(4),
    /** 繰り返し方（ADR-0013）。無い古いデータは 'weekly' */
    repeat: z.enum(PATTERN_REPEATS).default('weekly'),
    /** 毎月の第N（1〜5。ADR-0013）。repeat が 'monthly' のとき1つ以上。第5の無い月は作らない。無い古いデータは [] */
    monthWeeks: z.array(z.number().int().min(1).max(5)).max(5).default([]),
    /** 曜日ごとの時刻の上書き（ADR-0013）。無い曜日は共通の時刻。無い古いデータは [] */
    dayTimes: z.array(patternDayTimeSchema).max(7).default([]),
    windowKind: z.enum(WINDOW_KINDS),
    earliestStart: hhmmSchema,
    latestStart: hhmmSchema,
    durationMinutes: z.number().int().min(5).max(720),
    from: dateSchema,
    /** null＝続く */
    to: dateSchema.nullable(),
    /**
     * 繰り返しの担当（いつもの担当。版2）。null＝担当なし。計算した回の担当の初期値で、rule 'continuity' の「いつもの担当」。
     * 〈利用者さん〉には担当を持たない（繰り返しの担当が1つだけ）
     */
    usualStaffId: idSchema.nullable(),
    /** 曜日ごとの標準の開始（ADR-0062）。計算した回の組んだ開始。無い曜日は null（開始（早）で並べる）。無い＝[] と同じ */
    usualStarts: z.array(patternUsualStartSchema).max(7).optional(),
    note: z.string().max(200),
  })
  .superRefine((p, ctx) => {
    if (p.to !== null && p.from > p.to) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: '終了日は開始日以降にしてください' });
    }
    if (p.earliestStart > p.latestStart) {
      ctx.addIssue({ code: 'custom', path: ['latestStart'], message: '開始（遅）は開始（早）以降にしてください' });
    }
    if (p.repeat === 'monthly' && p.monthWeeks.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['monthWeeks'], message: '毎月のときは第何週かを1つ以上選んでください' });
    }
    const seen = new Set<number>();
    for (const [i, t] of p.dayTimes.entries()) {
      if (seen.has(t.weekday)) {
        ctx.addIssue({ code: 'custom', path: ['dayTimes', i], message: '同じ曜日の時刻が2つあります' });
      }
      seen.add(t.weekday);
      if (t.earliestStart > t.latestStart) {
        ctx.addIssue({
          code: 'custom',
          path: ['dayTimes', i, 'latestStart'],
          message: '開始（遅）は開始（早）以降にしてください',
        });
      }
    }
  });
export type Pattern = z.infer<typeof patternSchema>;

/**
 * 訪問の元の定期パターン（ADR-0012）。date は元の日（計算した回の ID `${date}_${パターンID}` の日）、
 * edited は「この回だけ変えた」（時刻・日付・所要・種類・メモ。担当・開始・ピンだけの違いは edited にしない）
 */
export const visitPatternRefSchema = z.object({ id: idSchema, date: dateSchema, edited: z.boolean() });

/** 取り消しの種類（PRD D74） */
export const CANCEL_KINDS = ['sameDay'] as const;

/**
 * 同行の種類（ADR-0125）：'pair'＝2人体制（同じ時刻にもう1人入る）、'trainee'＝研修同行（新人が同行する）。
 * 同行の訪問は元の訪問をコピーした単発の訪問で、同じ日・同じ〈利用者さん〉・同じ開始（早）の訪問と組になる（domain/companion）
 */
export const ACCOMPANY_KINDS = ['pair', 'trainee'] as const;
export type AccompanyKind = (typeof ACCOMPANY_KINDS)[number];
/** 同行の種類の呼び名（画面・連絡・Excel の「同行」の列で同じ言葉） */
export const ACCOMPANY_LABELS: Record<AccompanyKind, string> = { pair: '2人体制', trainee: '研修同行' };

/**
 * 1回の訪問（版2。ADR-0053）。担当・開始・ピンを訪問が持ち、その日の割当は「その日の訪問の担当と開始の並び」から決まる。
 * 繰り返しの回は見るときに計算し（patterns の visitsOn）、変えた回（担当・開始・ピン・時刻・取り消し・メモ）だけをここに保存する。
 * 保存した回の ID は計算した回と同じ（`${元の日}_${パターンID}`）で、保存した回があれば計算した回は出さない
 */
export const visitSchema = z.object({
  id: idSchema,
  date: dateSchema,
  clientId: idSchema,
  windowKind: z.enum(WINDOW_KINDS),
  earliestStart: hhmmSchema,
  latestStart: hhmmSchema,
  durationMinutes: z.number().int().min(5).max(720),
  /** 担当（null＝担当なし） */
  staffId: idSchema.nullable(),
  /**
   * 組んだ開始（HH:mm。移動・待ちを入れた時刻）。その担当の訪問はこの順に回る（null は開始（早）で並べる）。
   * AI の提案を反映したとき・手で担当を替えたときにその日の担当の並びから書き直す（lib/dayPlan の writeRoutes）
   */
  start: hhmmSchema.nullable().default(null),
  /** ピン：AI で組み直しても担当を変えない（手で担当を替えた訪問は自動でピン） */
  pinned: z.boolean().default(false),
  cancelled: z.boolean(),
  note: z.string().max(200),
  /** 訪問の種類（VisitType.id。ADR-0012）。null＝種類なし */
  typeId: idSchema.nullable().default(null),
  /** 元の定期パターン（ADR-0012）。null＝単発 */
  pattern: visitPatternRefSchema.nullable().default(null),
  /**
   * 取り消しの種類（PRD D74。ADR-0015）：'sameDay'＝当日キャンセル、null＝ふつうの取り消し（取り消していない訪問も null）。
   * 回数を数えるだけで、請求はしない
   */
  cancelKind: z.enum(CANCEL_KINDS).nullable().default(null),
  /**
   * 同行（ADR-0125）：この訪問が2人体制の2人目か研修同行の分か。無い＝ふつうの訪問（今までのデータはそのまま読める。データの版は変えない）。
   * 1訪問1人のまま、同じ時刻の訪問をもう1件持つ形で表す
   */
  accompany: z.enum(ACCOMPANY_KINDS).optional(),
});
export type Visit = z.infer<typeof visitSchema>;

/** 時間帯（30分単位、HH:mm） */
export const slotSchema = z.object({
  start: hhmmSchema.regex(/:[03]0$/, '時間は30分単位で選んでください'),
  end: hhmmSchema.regex(/:[03]0$/, '時間は30分単位で選んでください'),
});

/** その日の稼働時間帯の上書き。無ければ基本の曜日と時間、slots が空なら休み（PoC本体 ADR-0008） */
export const availabilitySchema = z
  .object({ staffId: idSchema, date: dateSchema, slots: z.array(slotSchema).max(MAX_SLOTS) })
  .superRefine((a, ctx) => {
    const e = slotsError(a.slots);
    if (e) ctx.addIssue({ code: 'custom', path: ['slots'], message: e });
  });
export type Availability = z.infer<typeof availabilitySchema>;

/** 30分単位の時刻（欠勤の始まり・終わり。ADR-0011） */
export const hhmm30Schema = hhmmSchema.regex(/:[03]0$/, '時間は30分単位で選んでください');

/**
 * 当日の急な欠勤（ADR-0011）。稼働時間の上書き（availability）とは別の記録で、その日の稼働時間帯から差し引く。
 * from が null＝始業から、to が null＝終業まで、両方 null＝終日。同じ人・同じ日は1件（store の repair は最後の1件）
 */
export const absenceSchema = z
  .object({
    id: idSchema,
    staffId: idSchema,
    date: dateSchema,
    /** 欠勤の始まり（30分単位）。null＝始業から */
    from: hhmm30Schema.nullable(),
    /** 欠勤の終わり（30分単位）。null＝終業まで */
    to: hhmm30Schema.nullable(),
    /** メモ（例：病院の付き添い） */
    note: z.string().max(100),
  })
  .superRefine((a, ctx) => {
    if (a.from !== null && a.to !== null && a.from >= a.to) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: '終了は開始より後にしてください' });
    }
  });
export type Absence = z.infer<typeof absenceSchema>;

/**
 * 〈利用者さん〉の休み（入院・ショートステイなど。PRD D65。ADR-0013）。from〜to（両端を含む）の訪問は消さずに
 * 「休みのため無し」と派生で扱う（domain/leaves の leaveOn。compile が問題に入れない）
 */
export const clientLeaveSchema = z
  .object({
    id: idSchema,
    clientId: idSchema,
    from: dateSchema,
    to: dateSchema,
    /** 理由のメモ（例：入院） */
    note: z.string().max(100),
  })
  .superRefine((l, ctx) => {
    if (l.from > l.to) ctx.addIssue({ code: 'custom', path: ['to'], message: '終了日は開始日以降にしてください' });
  });
export type ClientLeave = z.infer<typeof clientLeaveSchema>;

export {
  LINE_DETOUR_DEFAULT,
  LINE_DETOUR_MAX,
  LINE_DETOUR_MIN,
  LINE_DRIVE_KMH_DEFAULT,
  LINE_DRIVE_KMH_MAX,
  LINE_DRIVE_KMH_MIN,
  LINE_PARK_MINUTES_DEFAULT,
  LINE_TRAVEL_DEFAULT,
  type LineTravel,
  lineTravelSchema,
  ROAD_PARK_MINUTES_DEFAULT,
  ROAD_PARK_MINUTES_MAX,
  ROAD_TRAFFIC_FACTOR_DEFAULT,
  ROAD_TRAFFIC_FACTOR_MAX,
  ROAD_TRAFFIC_FACTOR_MIN,
  ROAD_TRAVEL_DEFAULT,
  type RoadTravel,
  roadTravelSchema,
} from './travelSettings';
