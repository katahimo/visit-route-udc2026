// 初期データの〈利用者さん〉の元（seed/people・seed/outskirts で使う）
import type { Condition } from '../contracts/rules';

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
  /** 訪問する曜日（0=日〜6=土）。無ければ平日から休みの曜日を除いた4日（と土日。seed/patterns） */
  weekdays?: number[];
  /** 周辺部（移動の診断で地区の差を見せるために足した訪問先）。初期データの担当は、ほかの人を決めたあとに決める（seed/index・usualAssign） */
  outskirts?: boolean;
  /** 対象・ペットあり・喫煙環境 */
  target: '高齢' | '子ども' | '障害';
  pet?: boolean;
  smoking?: boolean;
  requirements?: Condition[];
  preferences?: Condition[];
};
