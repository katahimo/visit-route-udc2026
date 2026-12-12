// 取扱説明書の Web 版（docs/manual/web/）。依存なし。
// 予約・記録のサンプル CSV は、押したときに今日（日本時間）から作る：予定は翌日から30日分、記録は前日までの30日分。
// 固定の日付だと、読み込んでも開いた予定の画面に出ず分かりにくいため。JavaScript が動かないときは samples/ の同じ名前のファイル（固定の日付）が落ちる
(() => {
  // 開始は 10:00 から（読み込んだスタッフの勤務は 9:00 からで、家を出て移動すると 9:00 台の訪問に間に合わず担当なしになる）。
  // サンプルの利用者さん（訪問看護_利用者_サンプル.csv と同じ名前）・カナ・曜日（0=日〜6=土）・開始・開始の上限・所要（分）・メモ・記録の職員
  const VISITS = [
    ['図書館 しずか', 'トショカン シズカ', [1, 4], '10:00', '', 60, '訪看Ⅰ２', '美術館 ゆり'],
    ['天文台 すばる', 'テンモンダイ スバル', [2], '11:00', '', 30, '訪看Ⅰ１', '歴彩館 あやめ'],
    ['伏見区役所 ひかり', 'フシミクヤクショ ヒカリ', [3, 5], '10:00', '', 60, '医療保険', '美術館 ゆり'],
    ['山科区役所 まさる', 'ヤマシナクヤクショ マサル', [1, 3], '13:00', '15:00', 60, 'リハビリ', '国際会館 かえで'],
    ['右京区役所 さくら', 'ウキョウクヤクショ サクラ', [2, 5], '13:30', '', 60, '訪看Ⅰ２', '水族館 ともこ'],
    ['南区役所 はるみ', 'ミナミクヤクショ ハルミ', [4], '14:00', '', 30, '爪切り・フットケア', '歴彩館 あやめ'],
    ['西京区役所 よしこ', 'ニシキョウクヤクショ ヨシコ', [1, 4], '11:00', '', 60, '訪看Ⅰ２', '水族館 ともこ'],
    ['北区役所 たける', 'キタクヤクショ タケル', [3], '10:30', '', 60, 'リハビリ', '科学センター けんじ'],
  ].map(([name, kana, days, start, latest, min, memo, staff]) => ({
    name,
    kana,
    days,
    start,
    latest,
    min,
    memo,
    staff,
  }));
  const DAYS = 30;
  /** 取り消しの例にする利用者さん（2週目の最初の訪問） */
  const CANCEL_NAME = '天文台 すばる';

  /** 日本時間の今日から n 日ずらした日（UTC の Date。年・月・日・曜日は getUTC* で読む） */
  const jstDay = (n) => {
    const d = new Date(Date.now() + 9 * 3600e3);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n));
  };
  const pad = (n) => String(n).padStart(2, '0');
  const isoDate = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const slashDate = (d) => `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
  const plus = (hm, min) => {
    const [h, m] = hm.split(':').map(Number);
    const t = h * 60 + m + min;
    return `${Math.floor(t / 60)}:${pad(t % 60)}`;
  };
  /** 今日から from 日目〜from+DAYS-1 日目の訪問（日付・一覧の順）。i は何日目か（0から） */
  const visitsFrom = (from) =>
    Array.from({ length: DAYS }, (_, i) => ({ d: jstDay(from + i), i })).flatMap(({ d, i }) =>
      VISITS.filter((v) => v.days.includes(d.getUTCDay())).map((v) => ({ d, i, v })),
    );

  /** 予約の CSV のテンプレートの形：翌日から30日分。8日目以降の最初の CANCEL_NAME の訪問は取り消し */
  function planCsv() {
    const visits = visitsFrom(1);
    const cancelAt = visits.findIndex(({ i, v }) => i >= 7 && v.name === CANCEL_NAME);
    const rows = visits.map(({ d, v }, k) => [
      '',
      isoDate(d),
      v.start,
      v.latest,
      v.min,
      v.name,
      v.memo,
      k === cancelAt ? '取り消し' : '',
      '',
    ]);
    return [['訪問ID', '日付', '開始', '開始の上限', '所要(分)', '訪問先', 'メモ', '取り消し', '担当'], ...rows];
  }

  /** 記録ソフトの記録の形（列の一部）：前日までの30日分。バイタルなどの記録の列は読まれないことを見せる */
  function recordCsv() {
    const head =
      '訪問日,利用者名,利用者カナ,緊急訪問,予定外訪問,訪問開始時刻,訪問終了時刻,サービス内容,精神科,職員名1,職員名2,職員名3,緊急訪問の理由,1回目：体温（℃）,1回目：血圧（高）（mmHg）,1回目：血圧（低）（mmHg）,1回目：脈拍（回/分）,1回目：SpO2（％）,意識状態';
    const vitals = ['36.5', '128', '76', '72', '97', '清明'];
    const rows = visitsFrom(-DAYS).map(({ d, v }) => {
      const head7 = [slashDate(d), v.name, v.kana, '', '', v.start, plus(v.start, v.min)];
      return [...head7, v.memo, '', v.staff, '', '', '', ...vitals];
    });
    return [head.split(','), ...rows];
  }

  /** 行の並び → BOM 付きの UTF-8 の CSV をダウンロードする（値にカンマ・引用符は無い） */
  function download(name, rows) {
    const text = `﻿${rows.map((r) => r.join(',')).join('\r\n')}\r\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const MAKE = { '訪問看護_予定_サンプル.csv': planCsv, '訪問看護_記録_サンプル.csv': recordCsv };
  for (const link of document.querySelectorAll('a.file')) {
    const name = decodeURIComponent(link.getAttribute('href') ?? '').replace(/^samples\//, '');
    const make = MAKE[name];
    if (!make) continue;
    link.addEventListener('click', (e) => {
      e.preventDefault();
      download(name, make());
    });
  }
})();
