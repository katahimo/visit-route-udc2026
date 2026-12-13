// 住所から地区を取り出す（PRD D110。ADR-0021）
import { describe, expect, it } from 'vitest';
import { CLIENT_SEEDS, STAFF_SEEDS } from '../seed/people';
import { areaOf } from './area';

describe('areaOf：デモの初期データの住所', () => {
  it('〈利用者さん〉の住所はすべて 市と町名（町名を省いたものは空）に分かれる', () => {
    // 京都市の「通り名＋上る・下る・西入」の住所は、今の規則では交差点の言い方（「烏丸通丸太町上る」）が町名になる
    const expected: Record<string, [string, string]> = {
      '京都市左京区岡崎成勝寺町（府立図書館）': ['京都市左京区', '岡崎成勝寺町'],
      '京都市北区紫野北舟岡町（船岡山公園）': ['京都市北区', '紫野北舟岡町'],
      '京都市上京区烏丸通丸太町上る（京都御苑）': ['京都市上京区', '烏丸通丸太町上る'],
      '京都市中京区高倉通六角下る（高倉小学校）': ['京都市中京区', '高倉通六角下る'],
      '京都市下京区朱雀分木町（中央卸売市場）': ['京都市下京区', '朱雀分木町'],
      '京都市中京区烏丸通御池上る（国際マンガミュージアム）': ['京都市中京区', '烏丸通御池上る'],
      '京都市下京区下之町（京都市立芸術大学）': ['京都市下京区', '下之町'],
      '京都市下京区御幸町通仏光寺下る（学校歴史博物館）': ['京都市下京区', '御幸町通仏光寺下る'],
      '京都市中京区二条通堀川西入（二条城）': ['京都市中京区', '二条通堀川西入'],
      '京都市上京区今出川通室町西入（上京区役所）': ['京都市上京区', '今出川通室町西入'],
      '京都市下京区東塩小路町（京都中央郵便局）': ['京都市下京区', '東塩小路町'],
      '京都市東山区東小物座町（蹴上浄水場）': ['京都市東山区', '東小物座町'],
      '京都市左京区北白川上別当町（北白川小学校）': ['京都市左京区', '北白川上別当町'],
      '京都市東山区円山町（円山公園）': ['京都市東山区', '円山町'],
      '京都市北区紫竹上園生町（紫竹小学校）': ['京都市北区', '紫竹上園生町'],
      '京都市左京区下鴨宮崎町（下鴨小学校）': ['京都市左京区', '下鴨宮崎町'],
      '京都市下京区観喜寺町（梅小路公園）': ['京都市下京区', '観喜寺町'],
      '京都市東山区清水五丁目（東山区役所）': ['京都市東山区', '清水'],
      '京都市左京区岡崎最勝寺町（ロームシアター京都）': ['京都市左京区', '岡崎最勝寺町'],
      '京都市東山区泉涌寺山内町（東山泉小中学校）': ['京都市東山区', '泉涌寺山内町'],
      '京都市北区鷹峯光悦町（光悦寺の近く）': ['京都市北区', '鷹峯光悦町'],
      '京都市西京区大枝沓掛町（洛西ニュータウン）': ['京都市西京区', '大枝沓掛町'],
      '京都市伏見区向島二ノ丸町（向島ニュータウン）': ['京都市伏見区', '向島二ノ丸町'],
      '京都市左京区岩倉上蔵町（実相院の近く）': ['京都市左京区', '岩倉上蔵町'],
      '京都市伏見区醍醐東大路町（醍醐寺の近く）': ['京都市伏見区', '醍醐東大路町'],
    };
    expect(CLIENT_SEEDS).toHaveLength(Object.keys(expected).length);
    for (const c of CLIENT_SEEDS) {
      const e = expected[c.address];
      expect(e, c.address).toBeDefined();
      expect(areaOf(c.address), c.address).toEqual({ city: e![0], town: e![1] });
    }
  });
  it('〈スタッフ〉の自宅の住所も取り出せる（丁目の前で切る・町の付く町名はそのまま）', () => {
    for (const s of STAFF_SEEDS) expect(areaOf(s.address), s.address).not.toBeNull();
    expect(areaOf('京都市中京区西ノ京笠殿町（京都地方気象台）')).toEqual({
      city: '京都市中京区',
      town: '西ノ京笠殿町',
    });
    expect(areaOf('豊岡市中央町（豊岡市役所）')).toEqual({ city: '豊岡市', town: '中央町' });
    expect(areaOf('豊岡市城崎町湯島（城崎温泉駅）')).toEqual({ city: '豊岡市', town: '城崎町湯島' });
    expect(areaOf('仙台市青葉区国分町3丁目（仙台市役所）')).toEqual({ city: '仙台市青葉区', town: '国分町' });
  });
});

describe('areaOf：県から始まる住所・郡・政令市でない市', () => {
  it('都道府県を外す', () => {
    expect(areaOf('宮城県仙台市青葉区国分町3-7-1')).toEqual({ city: '仙台市青葉区', town: '国分町' });
    expect(areaOf('宮城県 名取市増田1丁目')).toEqual({ city: '名取市', town: '増田' });
    expect(areaOf('神奈川県横浜市中区本町6丁目')).toEqual({ city: '横浜市中区', town: '本町' });
    expect(areaOf('東京都千代田区丸の内１丁目')).toEqual({ city: '千代田区', town: '丸の内' });
    expect(areaOf('鹿児島県鹿児島市山下町11-1')).toEqual({ city: '鹿児島市', town: '山下町' });
  });
  it('郡は 郡＋町村 を市区にする', () => {
    expect(areaOf('宮城県宮城郡七ヶ浜町汐見台1-2')).toEqual({ city: '宮城郡七ヶ浜町', town: '汐見台' });
    expect(areaOf('黒川郡大和町吉岡')).toEqual({ city: '黒川郡大和町', town: '吉岡' });
    expect(areaOf('宮城県加美郡色麻村四竈')).toEqual({ city: '加美郡色麻村', town: '四竈' });
  });
  it('名前に「郡」「市」を含む市を切り違えない', () => {
    expect(areaOf('奈良県大和郡山市北郡山町')).toEqual({ city: '大和郡山市', town: '北郡山町' });
    expect(areaOf('三重県四日市市諏訪町1-5')).toEqual({ city: '四日市市', town: '諏訪町' });
    expect(areaOf('千葉県市川市八幡1丁目')).toEqual({ city: '市川市', town: '八幡' });
  });
  it('町村・町名に「市」が入っても取り違えない', () => {
    expect(areaOf('北海道余市郡余市町黒川町1丁目')).toEqual({ city: '余市郡余市町', town: '黒川町' });
    expect(areaOf('富山県中新川郡上市町横法音寺40')).toEqual({ city: '中新川郡上市町', town: '横法音寺' });
    expect(areaOf('奈良県吉野郡下市町下市2770')).toEqual({ city: '吉野郡下市町', town: '下市' });
    expect(areaOf('栃木県芳賀郡市貝町市塙1280')).toEqual({ city: '芳賀郡市貝町', town: '市塙' });
    expect(areaOf('東京都新宿区市谷加賀町1丁目')).toEqual({ city: '新宿区', town: '市谷加賀町' });
    expect(areaOf('福岡県小郡市小郡255-1')).toEqual({ city: '小郡市', town: '小郡' });
  });
  it('市と区・郡と町村のあいだの空白は詰める', () => {
    expect(areaOf('仙台市 青葉区 国分町3丁目')).toEqual({ city: '仙台市青葉区', town: '国分町' });
    expect(areaOf('宮城郡 七ヶ浜町 汐見台')).toEqual({ city: '宮城郡七ヶ浜町', town: '汐見台' });
  });
  it('町名が無く丁目だけなら、その丁目を町名にする', () => {
    expect(areaOf('仙台市若林区六丁目')).toEqual({ city: '仙台市若林区', town: '六丁目' });
    expect(areaOf('仙台市若林区6丁目12-3')).toEqual({ city: '仙台市若林区', town: '6丁目' });
  });
  it('町名は 数字・丁目・番地・括弧・空白 の前まで（漢数字の丁目も）', () => {
    expect(areaOf('仙台市青葉区一番町4丁目')).toEqual({ city: '仙台市青葉区', town: '一番町' });
    expect(areaOf('仙台市青葉区国分町三丁目7-1')).toEqual({ city: '仙台市青葉区', town: '国分町' });
    expect(areaOf('仙台市青葉区国分町 3-7')).toEqual({ city: '仙台市青葉区', town: '国分町' });
    expect(areaOf('仙台市青葉区国分町１２３番地')).toEqual({ city: '仙台市青葉区', town: '国分町' });
    expect(areaOf('仙台市青葉区(仙台市役所)')).toEqual({ city: '仙台市青葉区', town: '' });
    expect(areaOf('名取市')).toEqual({ city: '名取市', town: '' });
  });
  it('頭の郵便番号と前後の空白を外す', () => {
    expect(areaOf('  〒980-8671 仙台市青葉区国分町3丁目  ')).toEqual({ city: '仙台市青葉区', town: '国分町' });
    expect(areaOf('9808671仙台市泉区泉中央1丁目')).toEqual({ city: '仙台市泉区', town: '泉中央' });
    // ハイフンが全角のマイナス・長音でも外す
    expect(areaOf('〒980−8671 仙台市青葉区国分町')).toEqual({ city: '仙台市青葉区', town: '国分町' });
    expect(areaOf('980ー8671 仙台市青葉区国分町')).toEqual({ city: '仙台市青葉区', town: '国分町' });
  });
});

describe('areaOf：空・形の崩れた住所', () => {
  it('空・空白だけ・null は null', () => {
    expect(areaOf('')).toBeNull();
    expect(areaOf('   ')).toBeNull();
    expect(areaOf(null)).toBeNull();
    expect(areaOf(undefined)).toBeNull();
  });
  it('市・区・町・村が見つからなければ null', () => {
    expect(areaOf('3丁目5-1')).toBeNull();
    expect(areaOf('（不明）')).toBeNull();
    expect(areaOf('あいうえお')).toBeNull();
    expect(areaOf('宮城県')).toBeNull();
    expect(areaOf('〒980-8671')).toBeNull();
  });
});
