// 訪問看護の記録のソフト（訪問看護の事業所の試用）の職員一覧・利用者一覧を名簿として読む。値は架空
import { describe, expect, it } from 'vitest';
import type { ImportError, RosterImportResult } from '../contracts/data';
import { legacyEncoder } from '../lib/csv.testkit';
import { base } from './excel.testkit';
import { exportRosterWorkbook, importRoster } from './index';

const TODAY = '2026-12-08';
/** 書き出しのまま（「-」の先頭に ' を付けない。値にカンマ・引用符は無い） */
const sjis = (t: string[][]) => {
  const b = legacyEncoder('shift_jis')(t.map((r) => r.join(',')).join('\r\n'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const rok = (r: RosterImportResult | ImportError): RosterImportResult => {
  if ('code' in r) throw new Error(`読み込めなかった：${r.message}`);
  return r;
};

/** 職員一覧の1行目（37列。書き出しのまま） */
const STAFF_HEAD =
  '所属,社員番号,職員名,職員カナ,入社年月日,退社年月日,郵便番号,都道府県,市区町村,町名以下,建物名,職員電話番号,職員携帯電話番号,職員Eメールアドレス,雇用形態,在職状況,介護支援専門員,介護福祉士,ホームヘルパー1級,ホームヘルパー2級,看護師,准看護師,保健師,理学療法士,作業療法士,言語聴覚士,医師,薬剤師,管理栄養士,歯科衛生士,柔道整復師,あん摩マッサージ指圧師,社会福祉主事,社会福祉士,精神保健福祉士,義肢装具士,その他'.split(
    ',',
  );
const staffRow = (v: Record<string, string>) => STAFF_HEAD.map((h) => v[h] ?? '');

/** 利用者一覧の1行目（23列。書き出しのまま） */
const CLIENT_HEAD =
  '利用者名,利用者カナ,生年月日,年齢,電話番号,住所,介護度,被保険者番号,介護被保証適用期間(自),介護被保証適用期間(至),居宅介護支援事業所,担当ケアマネ,居宅電話番号,医療保険種類,被保険者等記号・番号,医療被保証適用期間(自),医療被保証適用期間(至),指示区分,指示書期間(自）,指示書期間(至）,医療機関名,主治医名,医療機関電話番号'.split(
    ',',
  );
const clientRow = (v: Record<string, string>) => CLIENT_HEAD.map((h) => v[h] ?? '-');

describe('職員一覧', () => {
  const table = [
    STAFF_HEAD,
    staffRow({
      所属: '架空訪問看護',
      社員番号: '1',
      職員カナ: 'カクウ イチコ',
      職員電話番号: '000-0000-0001',
      雇用形態: '常勤',
      職員名: '架空 一子',
      都道府県: '架空県',
      市区町村: '架空市',
      町名以下: '架空町1-2-3',
      建物名: 'サンプル荘101',
      職員Eメールアドレス: 'ichiko@example.com',
      看護師: '○',
      理学療法士: '1',
      介護支援専門員: '2020/4/1',
      その他: '見本の資格',
    }),
    staffRow({ 社員番号: '2', 職員名: '見本 次郎', 准看護師: 'あり', 看護師: '-' }),
    staffRow({ 社員番号: '3', 職員名: '例 三子' }),
  ];

  it('住所・メールと、資格の欄（その他を含む）に文字か数字のある資格を読む。「-」だけは持たない', async () => {
    const r = rok(await importRoster(sjis(table), base(), 'staff', 'merge', TODAY));
    expect(r.otherForm?.label).toBe('職員台帳');
    expect(r.otherForm?.skippedColumns).toEqual([]);
    const qual = r.data.items.find((it) => it.name === '資格');
    const of = (name: string) => r.data.staff.find((s) => s.name === name);
    expect(of('架空 一子')).toMatchObject({
      email: 'ichiko@example.com',
      home: { address: '架空県架空市架空町1-2-3サンプル荘101' },
      note: '所属：架空訪問看護\n社員番号：1\n職員カナ：カクウ イチコ\n職員電話番号：000-0000-0001\n雇用形態：常勤\nその他：見本の資格',
    });
    expect(qual && of('架空 一子')?.traits[qual.id]).toEqual(['看護師', '理学療法士', '介護支援専門員', 'その他']);
    expect(qual && of('見本 次郎')?.traits[qual.id]).toEqual(['准看護師']);
    expect(qual && of('例 三子')?.traits[qual.id]).toEqual([]);
  });
});

describe('利用者一覧', () => {
  const table = [
    CLIENT_HEAD,
    clientRow({
      利用者名: '架空　太郎',
      利用者カナ: 'カクウ　タロウ',
      生年月日: '昭和20年1月1日',
      住所: '架空県架空市1-1-1',
      電話番号: '000-0000-0000',
      介護度: '要介護１',
      居宅介護支援事業所: '架空ケアプランセンター',
      担当ケアマネ: '見本　ケア',
      居宅電話番号: '000-0000-0002',
      主治医名: '見本　医師',
    }),
    clientRow({ 利用者名: '見本　花子', 利用者カナ: 'ミホン　ハナコ', 住所: '架空県架空市2-2-2' }),
  ];

  it('顧客台帳と取り違えず、住所1列・電話を読んで利用中にする。ケアマネは紹介元、ほかの列はメモに残す。「-」は空', async () => {
    const r = rok(await importRoster(sjis(table), base(), 'client', 'merge', TODAY));
    expect(r.otherForm?.label).toBe('列名から読んだ名簿');
    expect(r.otherForm?.skippedColumns).toEqual([]);
    const taro = r.data.clients.find((c) => c.displayName === '架空　太郎');
    expect(taro).toMatchObject({
      kana: 'かくうたろう',
      place: { address: '架空県架空市1-1-1' },
      note: '電話 000-0000-0000\n生年月日：昭和20年1月1日\n介護度：要介護１\n主治医名：見本　医師',
      stage: 'active',
      referrer: { name: '架空ケアプランセンター', person: '見本　ケア', contact: '000-0000-0002' },
    });
    expect(r.data.clients.find((c) => c.displayName === '見本　花子')).toMatchObject({
      place: { address: '架空県架空市2-2-2' },
      note: '',
      stage: 'active',
    });
  });
});

describe('〈スタッフ〉のメモ（PRD D497）', () => {
  it('名簿のブックに書き出して読み直しても残る', async () => {
    const data = base();
    const first = data.staff[0];
    if (!first) throw new Error('スタッフがいない');
    data.staff = data.staff.map((s, i) => (i === 0 ? { ...s, note: '所属：架空\n雇用形態：常勤' } : s));
    const book = await (await exportRosterWorkbook(data, 'staff')).arrayBuffer();
    const r = rok(await importRoster(book, base(), 'staff', 'merge', TODAY));
    expect(r.data.staff.find((s) => s.id === first.id)?.note).toBe('所属：架空\n雇用形態：常勤');
  });
});
