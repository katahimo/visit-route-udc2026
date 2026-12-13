// 最初の2問とデモの更新の知らせ（PRD D379〜D381・D437。ADR-0073・ADR-0102）を本物のブラウザで確かめる：
// 最初の2問（初めて開く＝保存データも印「all」も無いと、1画面に2問と主ボタン「はじめる」だけ。答えるまでデータを書かない・
// 読み直してもまた2問・Tab は選んだ方だけ・矢印で選び直す）・デモ×訪問介護（今の初期データ・利用者さん／スタッフ・「定期＋勤務・契約」・最初は月。
// 作った直後に今日〜翌月末の要対応（担当なし・間に合わない・重なり・休みの人）を1回自動で組み、知らせ「N件の担当を組みました」と［元に戻す］。組む印（sessionStorage）は読み直しをまたいで起動で読む。PRD D409）・
// デモ×単発（架空の単発の予約が今日から2週間分・お客様／シッター・「単発のみ」・最初は週）・
// 自分のデータ（空のデータ＋3段の登録の案内：上に「1/3」・①②は名簿の欄をはじめから出す・下の段に「最初の設定をやり直す」・③は予定へ・
// 空のデータで月・週・日・一覧・設定などが壊れない。組まない）・印「all」（scripts/lib/startFeatures.cjs）があれば2問を出さず今の初期データ＋すべて入（組まない）・
// データの画面の「最初の設定をやり直す」（確認の文は元に戻す Ctrl+Z の対象外・先に書き出す案内 → 2問へ戻る → 答えでデータを作り直す・控えが残る）、
// 更新の知らせ（見た更新の印が古いと「デモを更新しました」・問1の上に「今のデータを使い続ける」を選んでおく・開くとデータはそのまま・デモを選ぶと作り直し控えが残る）、
// データの画面のファイル選択（すべて同じ部品・日本語のボタン「ファイルを選ぶ」と未選択の文・ブラウザ標準の input は見えない・
// input はボタンと同じ大きさ・入力欄の名前（何を読み込むか＋ファイルを選ぶ）・Tab で届きフォーカスの枠・Space で選ぶ画面・控え（JSON）を選ぶと確認と
// ファイル名・取り消してもデータはそのまま・確定で読み込む・Excel の壊れたファイルは誤りの文・名簿は一覧へのリンク）、
// 月の画面の日ごとの一覧（390px ははじめ一覧で横にはみ出さず土曜も見える・今日の行が画面に入る・「今日へ」・切り替えは操作の欄より上・行の読み上げ・押すとその日の訪問の下から出る欄（日の予定へは移らない）→ 欄の「この日の日の予定を開く」でその日の日の画面・
// カレンダーへ切り替えると URL の ?layout=calendar・読み直しても同じ・戻すと ?layout=list（押したら必ず書く）・1400px ははじめカレンダー・
// ?layout=list で一覧・「休みを追加」の行は押すと希望休を付け外し・印刷の画面は今のまま）、
// データを守る（PRD D227。ADR-0032）：初期状態に戻したあと「直前の状態に戻す」で戻る（確認の本文に控えの文・欄の文・もう一度戻せる）・
// 書き出すと「最後に書き出した日」が今日になる（download）・「古い案と記録を片づける」で古い記録が消え新しいものは残る・
// 保存していたデータが壊れていると起動時の知らせ（閉じられる）と「読めなかったデータを書き出す」（元の文字）・別のタブの変更の知らせ・控えの知らせ（トースト）。
//
// 使い方：npm run build && npx vite preview --port 4183 のあとで node scripts/e2e-tour.cjs
// 環境変数は scripts/lib/env.cjs（PLAYWRIGHT・CHROMIUM・BASE・OUT_DIR・FAKE_NOW）
// 終了コード：全部通れば 0、通らないものがあれば 1。ページのエラー（pageerror）も失敗に数える
const fs = require('node:fs');
const path = require('node:path');
const { startAll } = require('./lib/startFeatures.cjs');
const { skipTour } = require('./lib/tourSeen.cjs');
const { backupIfAsked, waitStartArranged } = require('./lib/firstRun.cjs');
const {
  launch,
  BASE,
  OUT_DIR,
  NOW,
  TODAY,
  STORAGE_KEY,
  check,
  hashOf,
  stored,
  pageErrors,
  runSteps,
  settle,
  until,
} = require('./lib/env.cjs');
const { guard } = require('./lib/steps.cjs');
const { visitsIn } = require('./lib/visits.cjs');
const { closeMore, goTo, openMore, pressTool } = require('./lib/ui.cjs');

const YM = TODAY.slice(0, 7);

/** ページのエラー（終わりに失敗に数える。env.cjs の pageErrors） */
const errors = pageErrors;
const native = [];
const visible = (loc) => loc.isVisible().catch(() => false);
const activeTestId = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? '');

/**
 * 新しいブラウザの文脈（localStorage は空）。human なら印を入れない（人が初めて開いたとき。最初の2問が出る。
 * start: 'all' なら印「all」だけ入れる＝2問を出さず今の初期データ＋すべて入）。そうでなければ skipTour（印「all」）
 */
async function newPage(b, { human, width = 1400, height = 1000, start }) {
  const ctx = await b.newContext({ viewport: { width, height } });
  if (!human) await skipTour(ctx);
  else if (start === 'all') await startAll(ctx);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  page.on('pageerror', (e) => {
    errors.push(String(e));
    console.log('ERR', String(e));
  });
  page.on('dialog', (d) => {
    if (d.type() === 'beforeunload') {
      d.accept();
      return;
    }
    native.push(`${d.type()}: ${d.message()}`);
    d.dismiss();
  });
  return { ctx, page };
}

// 画面を新しく開く（共通の手 goTo。待つ長さ・見出し・落ち着くまでの待ちはこの画面の e2e の既定）
const open = (page, hash, ready) => goTo(page, hash, { ready: ready, timeout: 30000, h1: false, settleMs: 0 });

// ---- 最初の2問（PRD D379〜D381。ADR-0073）----
const askingPage = (b, opts = {}) => newPage(b, { human: true, ...opts });
const answered = (page) => page.getByTestId('first-run').waitFor({ state: 'detached', timeout: 30000 });
const stored2 = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), STORAGE_KEY);
const FAIL_TEXT = /画面を表示できませんでした|画面を読み込めませんでした/;

/** 画面を開いて、見出しが出て、例外の画面にならないことを確かめる */
async function screenOk(page, hash, label) {
  await page.goto('about:blank');
  await page.goto(`${BASE}#${hash}`);
  await page.locator('.app-main h1').first().waitFor({ timeout: 30000 });
  await settle(page, 200);
  const body = await page.locator('body').innerText();
  check(!FAIL_TEXT.test(body), `${label}：空のデータでも例外の画面にならない`, hash);
}

// 初めて開く：2問の画面（データはまだ書かない）→ デモ・定期で始める
async function firstRun(b) {
  const { ctx, page } = await askingPage(b);
  await page.goto(`${BASE}#/`);
  await page.getByTestId('first-run').waitFor({ timeout: 30000 });
  check((await stored2(page)) === null, '2問に答えるまでデータを書かない');
  const text = await page.getByTestId('first-run').innerText();
  check(
    text.includes('デモで試す') &&
      text.includes('自分のデータで始める') &&
      text.includes('2. どの事業ですか') &&
      ['ベビーシッター', '家事代行', '訪問介護', '訪問看護'].every((x) => text.includes(x)) &&
      text.includes('ひな形：定期＋勤務・契約') &&
      (await page.locator('[data-testid^="first-run-use-"]').count()) === 4,
    '2問：問1（デモで試す／自分のデータで始める）・問2（業種の4つ。当てるひな形の名前つき。ADR-0130）の選択肢',
    text,
  );
  check((await page.getByTestId('first-run-cancel').count()) === 0, '初めて開いたときの2問に「閉じる」は出ない');
  const primary = await page.getByTestId('first-run').locator('.btn-primary').allInnerTexts();
  check(primary.length === 1 && primary[0].trim() === 'はじめる', '主ボタンは「はじめる」の1つだけ', primary);
  check(
    (await page.getByTestId('first-run-start-demo').isChecked()) &&
      (await page.getByTestId('first-run-use-care').isChecked()),
    '初めに選んである：デモで試す・訪問介護',
  );
  // ラジオは標準の radio group：Tab は選んだ方だけ、矢印で選び直す
  const stops = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    stops.push(await activeTestId(page));
  }
  check(
    stops.includes('first-run-start-demo') &&
      !stops.includes('first-run-start-own') &&
      stops.includes('first-run-use-care') &&
      !stops.includes('first-run-use-sitter'),
    '2問：Tab は選んでいる方だけに止まる',
    stops,
  );
  await page.getByTestId('first-run-start-demo').focus();
  await page.keyboard.press('ArrowDown');
  check(await page.getByTestId('first-run-start-own').isChecked(), '2問：矢印で選び直す');
  await page.screenshot({ path: path.join(OUT_DIR, 'first-run.png') });
  // 読み直しても、答えるまではまた2問
  await page.reload();
  await page.getByTestId('first-run').waitFor({ timeout: 30000 });
  check((await stored2(page)) === null, '読み直しても、答えるまではデータを書かず、また2問');
  // デモ・訪問介護：今の初期データ。呼び名は利用者さん／スタッフ・ひな形は定期＋勤務・契約・最初は月の予定
  await page.getByTestId('first-run-start-demo').check();
  await page.getByTestId('first-run-use-care').check();
  await page.getByTestId('first-run-submit').click();
  await answered(page);
  await page.locator('.app-main h1').first().waitFor({ timeout: 30000 });
  await until(async () => (await stored2(page)) !== null, 10000);
  check(/#\/month/.test(hashOf(page)), 'デモ・定期：最初に開く画面は月の予定', hashOf(page));
  // メニューの下に業種の取扱説明書（Web 版）へのリンク（別のタブ。ADR-0130）
  const manual = page.locator('.side-nav [data-testid="nav-manual"]');
  check(
    (await manual.getAttribute('href')) === './manual/care/' && (await manual.getAttribute('target')) === '_blank',
    'デモ・訪問介護：メニューの「取扱説明書」は訪問介護の説明書を別のタブで開く',
    await manual.getAttribute('href'),
  );
  // 作った直後に要対応を1回自動で組む（要対応の帯の［要対応を組む］と同じ知らせ・［元に戻す］。PRD D409）
  const arranged = await waitStartArranged(page);
  check(/^\d+件の担当を組みました/.test(arranged), 'デモ・定期：作った直後に担当なしを組み、知らせが出る', arranged);
  check((await page.getByTestId('toast-undo').count()) >= 1, 'デモ・定期：組んだ知らせに［元に戻す］');
  const d = await until(async () => {
    const x = await stored2(page);
    return x?.visits.some((v) => v.staffId) ? x : null;
  }, 10000);
  const f = d.org.features;
  check(
    d.org.terms.client === '利用者さん' && d.org.terms.staff === 'スタッフ',
    'デモ・定期：呼び名は利用者さん／スタッフ',
    d.org.terms,
  );
  check(
    f.patterns === true && f.expert === false && f.rules === false && f.compare === false && f.workload === true,
    'デモ・訪問介護：ひな形は「定期＋勤務・契約」（勤務の見込みが入・エキスパート機能は切）',
    f,
  );
  check(
    f.patternMonthly === true && f.visitNotes === true,
    'デモ・訪問介護：毎月の第N・決まりごとの機能が入（基本に足すひな形。ADR-0086）',
    f,
  );
  check(
    d.clients.length === 25 && d.patterns.some((p) => p.usualStaffId),
    'デモ・定期：今の初期データ（25人・繰り返しの担当あり）',
    { clients: d.clients.length },
  );
  check(
    d.visits.length > 0 && d.visits.every((v) => v.pinned === false) && d.visits.some((v) => v.staffId),
    'デモ・定期：組んだ回が担当つきで保存される（ピンは付けない）',
    d.visits.length,
  );
  // 繰り返しの担当がその日に担当できない回は担当なしで作ってあるので、組んだあとの要対応の帯に重なり・休みの人が残らない（PRD D322）
  const bandLeft = async () => {
    const el = page.getByTestId('attention-band-text');
    return (await el.count()) === 0 ? '' : (await el.innerText()).trim();
  };
  const noOverlap = await until(async () => !/重なり|間に合わない|休みの人/.test(await bandLeft()), 10000);
  check(!!noOverlap, 'デモ・定期：組んだあとの要対応の帯に重なり・休みの人が無い', await bandLeft());
  // 開くたびには組まない（読み直しても組みの知らせは出ない）
  await page.reload();
  await page.locator('.app-main h1').first().waitFor({ timeout: 30000 });
  // 組みの帯・知らせが出ないことを確かめる（固定の待ち）
  await page.waitForTimeout(1500);
  check((await page.getByTestId('auto-band').count()) === 0, '読み直しても組み直さない（組みの帯が出ない）');
  check(
    await page.evaluate(() => sessionStorage.getItem('vrdemo:arrange:pending') === null),
    '組んだあとは組む印（sessionStorage）が残らない',
  );
  // 例外の画面の「データを初期状態に戻す」は store が組む印を sessionStorage に書いてから読み直す。印は読み直しをまたぎ、
  // 起動した store が読んで組む（PRD D409）。ここでは担当を外したデータと印を置いて読み直し、起動で組むことを確かめる
  await page.evaluate(
    ([k, day]) => {
      const x = JSON.parse(localStorage.getItem(k));
      for (const v of x.visits) if (v.date >= day && !v.cancelled) v.staffId = null;
      localStorage.setItem(k, JSON.stringify(x));
      sessionStorage.setItem('vrdemo:arrange:pending', '1');
    },
    [STORAGE_KEY, TODAY],
  );
  await page.reload();
  await page.locator('.app-main h1').first().waitFor({ timeout: 30000 });
  const reArranged = await waitStartArranged(page);
  check(/^\d+件の担当を組みました/.test(reArranged), '組む印を置いて読み直すと、起動で要対応を組む', reArranged);
  check(
    await page.evaluate(() => sessionStorage.getItem('vrdemo:arrange:pending') === null),
    '起動で組んだら組む印を消す（もう一度読み直しても組まない）',
  );
  await page.reload();
  await page.locator('.app-main h1').first().waitFor({ timeout: 30000 });
  check((await page.getByTestId('first-run').count()) === 0, '答えたあとは、読み直しても2問を出さない');
  await ctx.close();
  // 印「all」（e2e の前準備）があれば2問を出さず、今の初期データ＋すべて入で始める
  const a = await newPage(b, { human: true, start: 'all' });
  await a.page.goto(`${BASE}#/home`);
  await a.page.getByTestId('sched-nav').waitFor({ timeout: 30000 });
  check(/^#\/month/.test(hashOf(a.page)), '印「all」：#/home は予定（月）へ移る', hashOf(a.page));
  const ad = await stored2(a.page);
  check(
    (await a.page.getByTestId('first-run').count()) === 0 &&
      Object.values(ad.org.features).length === 0 &&
      ad.clients.length === 25,
    '印「all」があれば2問を出さず、今の初期データ＋すべて入（features は {}）で始める',
    ad.org.features,
  );
  // 今日からの保存した回は初期データの「その日に担当できない回」の担当なしだけ（PRD D322）。過去の日は担当を入れて保存してある
  check(
    ad.visits.filter((v) => v.date >= TODAY).every((v) => v.staffId === null && v.start === null),
    '印「all」：組まない（今日からの担当の入った回が保存されない）',
    ad.visits.length,
  );
  await a.ctx.close();
}

// デモ・単発：架空の単発の予約（今日から2週間分・繰り返しなし）。お客様／シッター・単発のみ・最初は週の予定
async function firstRunOneOff(b) {
  const { ctx, page } = await askingPage(b);
  await page.goto(`${BASE}#/`);
  await page.getByTestId('first-run').waitFor({ timeout: 30000 });
  await page.getByTestId('first-run-start-demo').check();
  await page.getByTestId('first-run-use-sitter').check();
  await page.getByTestId('first-run-submit').click();
  await answered(page);
  await page.locator('.app-main h1').first().waitFor({ timeout: 30000 });
  await until(async () => (await stored2(page)) !== null, 10000);
  const d = await stored2(page);
  check(/#\/week/.test(hashOf(page)), 'デモ・単発：最初に開く画面は週の予定', hashOf(page));
  check(
    d.org.terms.client === 'お客様' && d.org.terms.staff === 'シッター',
    'デモ・単発：呼び名はお客様／シッター',
    d.org.terms,
  );
  check(
    d.org.features.patterns === false && d.org.features.expert === false,
    'デモ・単発：ひな形は「単発の予約」（繰り返しを切・エキスパート機能は切）',
    d.org.features,
  );
  const days = new Set(d.visits.map((v) => v.date));
  check(
    d.patterns.length === 0 && d.visits.length >= 14 && days.size === 14 && d.visits.every((v) => v.pattern === null),
    'デモ・単発：今日から2週間分の単発の予約（繰り返しなし）',
    { patterns: d.patterns.length, visits: d.visits.length, days: days.size },
  );
  check(
    d.visits.every((v) => v.date >= TODAY) && d.visits.some((v) => v.date === TODAY),
    'デモ・単発：予約は今日から（今日の予約がある）',
    [...days].sort().slice(0, 2),
  );
  check(
    (await page.locator('.app-main').innerText()).includes('お客様') || d.clients.length > 0,
    'デモ・単発：週の予定が出る',
  );
  for (const [hash, label] of [
    [`/plan?date=${TODAY}`, '日の予定'],
    ['/month', '月の予定'],
    ['/clients', 'お客様の一覧'],
    ['/staff', 'シッターの一覧'],
  ])
    await screenOk(page, hash, `デモ・単発の${label}`);
  check(
    (await page.locator('.side-nav [data-testid="nav-manual"]').getAttribute('href')) === './manual/sitter/',
    'デモ・単発：メニューの「取扱説明書」はベビーシッターの説明書',
  );
  const heading = await page.locator('.app-main h1').first().innerText();
  check(heading.includes('シッター'), '単発：〈スタッフ〉の一覧の見出しは呼び名に従う（シッター）', heading);
  await ctx.close();
}

// 問2の業種で、そのひな形で始まる（管理者設定の見出しの横が「いま：〈ひな形の名前〉」。ADR-0130）
async function firstRunUses(b) {
  for (const [use, name, key] of [
    ['housekeeping', '定期の訪問（基本）', 'visitNotes'],
    ['care', '定期＋勤務・契約', 'workload'],
    ['nursing', '定期＋月の予定・現場共有', 'monthPrint'],
  ]) {
    const { ctx, page } = await askingPage(b);
    await page.goto(`${BASE}#/`);
    await page.getByTestId('first-run').waitFor({ timeout: 30000 });
    await page.getByTestId('first-run-start-own').check();
    await page.getByTestId(`first-run-use-${use}`).check();
    await page.getByTestId('first-run-submit').click();
    await answered(page);
    await page.getByTestId('start-guide').waitFor({ timeout: 30000 });
    await until(async () => (await stored2(page)) !== null, 10000);
    const f = (await stored2(page)).org.features;
    check(f.patterns === true && f[key] === true && f.expert === false, `問2で${use}：「${name}」の機能が入る`, f);
    await page.goto('about:blank');
    await page.goto(`${BASE}#/settings`);
    await page.getByTestId('feature-template-current').waitFor({ timeout: 30000 });
    check(
      (await page.getByTestId('feature-template-current').innerText()).trim() === `いま：${name}`,
      `問2で「${name}」：管理者設定の見出しの横は「いま：${name}」`,
    );
    await ctx.close();
  }
}

// 自分のデータで始める：空のデータ＋3段の登録の案内（1/3・①②は読み込む・③は予定へ）。空の画面が壊れない
async function firstRunOwn(b) {
  const { ctx, page } = await askingPage(b);
  await page.goto(`${BASE}#/`);
  await page.getByTestId('first-run').waitFor({ timeout: 30000 });
  await page.getByTestId('first-run-start-own').check();
  await page.getByTestId('first-run-use-care').check();
  await page.getByTestId('first-run-submit').click();
  await answered(page);
  await page.getByTestId('start-guide').waitFor({ timeout: 30000 });
  await until(async () => (await stored2(page)) !== null, 10000);
  const d = await stored2(page);
  check(
    d.clients.length === 0 && d.staff.length === 0 && d.visits.length === 0 && d.patterns.length === 0,
    '自分のデータ：空のデータ（人・訪問・繰り返しは無い）',
  );
  check(
    !(await page.locator('.toast-layer .toast-text').allInnerTexts()).some((t) => /担当を組みました/.test(t)),
    '自分のデータ：組まない（組みの知らせが出ない）',
  );
  check(
    d.visitTypes.length > 0 && d.org.terms.client === '利用者さん' && d.org.features.patterns === true,
    '自分のデータ：訪問の種類と呼び名が入っている',
    d.visitTypes,
  );
  check(/#\/start/.test(hashOf(page)), '自分のデータ：最初は登録の案内', hashOf(page));
  const count = () => page.getByTestId('start-guide-count').innerText();
  const title = () => page.locator('.app-main h1').first().innerText();
  check(
    (await count()).trim() === '1/3' && (await title()).includes('① 利用者さんの名簿を読み込む'),
    '案内 1/3：① 利用者さん',
    {
      count: await count(),
      title: await title(),
    },
  );
  check((await page.getByTestId('start-guide').locator('.btn-primary').count()) === 1, '案内：主ボタンは1つ');
  // ① 名簿の欄を開け閉めせずに出す（テンプレートとファイルを選ぶ。見出し・閉じるは出さない）
  const roster = page.getByTestId('roster-card');
  check(
    (await roster.isVisible()) && (await roster.innerText()).includes('利用者さんの名簿'),
    '案内①：利用者さんの名簿の欄をはじめから出す',
  );
  check(
    (await page.getByTestId('start-guide-import').count()) === 0 &&
      (await page.getByTestId('roster-close').count()) === 0,
    '案内①：「CSV・Excel を読み込む」「閉じる」は無い',
  );
  check(
    (await page.getByTestId('roster-export-xlsx').isVisible()) && (await page.getByTestId('roster-file').count()) > 0,
    '案内①：テンプレートとファイルを選ぶがそのまま見える',
  );
  await page.screenshot({ path: path.join(OUT_DIR, 'start-guide-1.png') });
  check(
    (await page.getByTestId('start-guide-add').count()) === 0,
    '案内：「1人ずつ入れる」は無い（一覧の画面の追加から入れる）',
  );
  check((await page.getByTestId('start-guide-restart').count()) === 1, '案内：下の段に「最初の設定をやり直す」');
  // 上の帯の「戻る」で最初の設定へ戻る（やり直しの2問。「閉じる」と注意が出る）→ 進むで案内へ戻ると閉じる（PRD D381・D438）
  await page.getByTestId('history-back').click();
  await page.getByTestId('first-run').waitFor({ timeout: 30000 });
  check(
    (await page.getByTestId('first-run-cancel').count()) === 1 && (await visible(page.getByTestId('first-run-warn'))),
    '案内：上の帯の「戻る」で最初の設定へ戻る（「閉じる」・いまのデータは消えますの注意）',
  );
  await page.goForward();
  await page.getByTestId('start-guide-count').filter({ hasText: '1/3' }).waitFor({ timeout: 30000 });
  check((await page.getByTestId('first-run').count()) === 0, '案内：進むで案内へ戻ると最初の設定は閉じる');
  // ② スタッフ
  await page.getByTestId('start-guide-next').click();
  await page.waitForURL(/step=2/);
  await page.getByTestId('start-guide-count').filter({ hasText: '2/3' }).waitFor();
  check(
    (await count()).trim() === '2/3' && (await title()).includes('② スタッフの名簿を読み込む'),
    '案内 2/3：② スタッフ',
  );
  check(
    (await page.getByTestId('roster-card').innerText()).includes('スタッフの名簿'),
    '案内②：スタッフの名簿の欄をはじめから出す',
  );
  // ③ 予定
  await page.getByTestId('start-guide-next').click();
  await page.waitForURL(/step=3/);
  await page.getByTestId('start-guide-count').filter({ hasText: '3/3' }).waitFor();
  const btns = await page.getByTestId('start-guide').locator('.btn-primary').allInnerTexts();
  check(
    (await count()).trim() === '3/3' && (await title()).includes('③ 予定を登録する') && btns.join() === '予定の画面へ',
    '案内 3/3：③ 予定。主ボタンは「予定の画面へ」',
    btns,
  );
  // 予約の CSV のテンプレート（名簿と同じく「テンプレートをダウンロード」。予定の CSV の列名の行と記入例の3行。PRD D498）
  const tpl = await Promise.all([page.waitForEvent('download'), page.getByTestId('booking-template').click()]);
  const tplLines = fs
    .readFileSync(await tpl[0].path(), 'utf8')
    .replace(/^﻿/, '')
    .trim()
    .split(/\r?\n/);
  check(
    tplLines[0] === '訪問ID,日付,開始,開始の上限,所要(分),訪問先,メモ,取り消し,担当' &&
      tplLines.length === 4 &&
      tplLines.slice(1).every((l) => l.includes('記入例')),
    '案内③：予約の CSV のテンプレートをダウンロードできる（列名の行と記入例の3行）',
    tplLines,
  );
  await page.screenshot({ path: path.join(OUT_DIR, 'start-guide-3.png') });
  await page.getByTestId('start-guide-plan').click();
  await page.waitForURL(/#\/month/);
  check(true, '案内③：「予定の画面へ」で予定の画面（定期は月）へ');
  // 空のデータで各画面が壊れない
  for (const [hash, label] of [
    ['/month', '月の予定'],
    ['/week', '週の予定'],
    [`/plan?date=${TODAY}`, '日の予定'],
    ['/clients', '利用者さんの一覧'],
    ['/staff', 'スタッフの一覧'],
    ['/settings', '管理者設定'],
    ['/data', 'データ'],
    ['/types', '訪問の種類'],
    ['/vacancy', '空き状況'],
    ['/compat', '相性'],
    ['/availability', '勤務時間'],
    ['/start?step=2', '登録の案内'],
  ])
    await screenOk(page, hash, label);
  await page.goto('about:blank');
  await page.goto(`${BASE}#/clients`);
  await page.locator('.app-main h1').first().waitFor({ timeout: 30000 });
  check(
    (await page.locator('.app-main').innerText()).includes('いません'),
    '空の利用者さんの一覧に「当てはまる利用者さんがいません」の文が出る',
  );
  await ctx.close();
  // 単発で自分のデータ：呼び名はお客様／シッター・③は週の予定へ
  const o = await askingPage(b);
  await o.page.goto(`${BASE}#/`);
  await o.page.getByTestId('first-run').waitFor({ timeout: 30000 });
  await o.page.getByTestId('first-run-start-own').check();
  await o.page.getByTestId('first-run-use-sitter').check();
  await o.page.getByTestId('first-run-submit').click();
  await o.page.getByTestId('start-guide').waitFor({ timeout: 30000 });
  check(
    (await o.page.locator('.app-main h1').first().innerText()).includes('① お客様の名簿を読み込む'),
    '自分のデータ・単発：案内の呼び名はお客様',
  );
  await o.page.goto('about:blank');
  await o.page.goto(`${BASE}#/start?step=3`);
  await o.page.getByTestId('start-guide-plan').click();
  await o.page.waitForURL(/#\/week/);
  check(true, '自分のデータ・単発：③の「予定の画面へ」は週の予定へ');
  for (const [hash, label] of [
    ['/week', '週の予定'],
    ['/month', '月の予定'],
    [`/plan?date=${TODAY}`, '日の予定'],
    ['/clients', 'お客様の一覧'],
    ['/staff', 'シッターの一覧'],
  ])
    await screenOk(o.page, hash, `単発・${label}`);
  await o.ctx.close();
}

// データの画面の「最初の設定をやり直す」：確認（元に戻すの対象外・先に書き出す案内）→ 2問へ戻る → 選んだ答えでデータを作り直す
async function firstRunRestart(b) {
  const { ctx, page } = await newPage(b, { human: false });
  await page.goto(`${BASE}#/data`);
  await page.getByTestId('restart-first-run-button').waitFor({ timeout: 30000 });
  const before = await stored2(page);
  check(before.clients.length === 25, '前提：今の初期データ（25人）');
  // 取り消すとそのまま
  await page.getByTestId('restart-first-run-button').click();
  const body = await page.getByTestId('confirm-body').innerText();
  check(
    body.includes('「元に戻す」でも戻せません') && body.includes('書き出して'),
    '確認の文：元に戻すでも戻せないので、先に控えを書き出す案内',
    body,
  );
  await page.getByTestId('confirm-cancel').click();
  await settle(page, 300);
  check(
    (await page.getByTestId('first-run').count()) === 0 && (await stored2(page)).clients.length === 25,
    '取り消すと2問へ戻らず、データはそのまま',
  );
  // 2問へ戻る：答えるまではデータはそのまま・読み直すと元の画面
  await page.getByTestId('restart-first-run-button').click();
  await page.getByTestId('confirm-ok').click();
  await page.getByTestId('first-run').waitFor({ timeout: 30000 });
  check((await stored2(page)).clients.length === 25, '2問へ戻っても、答えるまではデータを作り直さない');
  // 抜ける道：やり直しのときだけ従のボタン「閉じる」（主ボタンは「はじめる」の1つのまま）。今のデータのまま戻る
  check(
    (await page.getByTestId('first-run-cancel').innerText()).trim() === '閉じる' &&
      (await page.getByTestId('first-run').locator('.btn-primary').count()) === 1,
    'やり直しの2問：従のボタン「閉じる」があり、主ボタンは「はじめる」の1つ',
  );
  await page.getByTestId('first-run-cancel').click();
  await page.getByTestId('restart-first-run-button').waitFor({ timeout: 30000 });
  check(
    (await page.getByTestId('first-run').count()) === 0 && (await stored2(page)).clients.length === 25,
    '「閉じる」で、今のデータのまま設定の画面へ戻る',
  );
  await page.getByTestId('restart-first-run-button').click();
  await page.getByTestId('confirm-ok').click();
  await page.getByTestId('first-run').waitFor({ timeout: 30000 });
  await page.reload();
  await page.locator('.app-main h1').first().waitFor({ timeout: 30000 });
  check(
    (await page.getByTestId('first-run').count()) === 0,
    '2問のまま読み直すと、元のデータで開く（作り直していない）',
  );
  // もう一度：単発・自分のデータで作り直す
  await page.goto('about:blank');
  await page.goto(`${BASE}#/data`);
  await page.getByTestId('restart-first-run-button').click();
  await page.getByTestId('confirm-ok').click();
  await page.getByTestId('first-run').waitFor({ timeout: 30000 });
  await page.getByTestId('first-run-start-own').check();
  await page.getByTestId('first-run-use-sitter').check();
  // 作り直す前の控え（PRD D448）：書き出すまで「はじめる」は押せない
  check(
    (await visible(page.getByTestId('first-run-backup'))) && (await page.getByTestId('first-run-submit').isDisabled()),
    'やり直しの2問：控えを書き出すまで「はじめる」を押せない',
  );
  const [saved] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('first-run-backup-button').click(),
  ]);
  check(
    /^visit-route-udc2026-.*\.json$/.test(saved.suggestedFilename()),
    '控えのファイルを保存する',
    saved.suggestedFilename(),
  );
  check(
    (await page.getByTestId('first-run-submit').isEnabled()) && (await stored2(page)).clients.length === 25,
    '控えを書き出すと「はじめる」を押せる（データはまだそのまま）',
  );
  await page.getByTestId('first-run-submit').click();
  await page.getByTestId('start-guide').waitFor({ timeout: 30000 });
  await until(async () => (await stored2(page)).clients.length === 0, 10000);
  const after = await stored2(page);
  check(
    after.org.terms.client === 'お客様' && after.org.features.patterns === false && after.staff.length === 0,
    '選んだ答えでデータを作り直す（単発・自分のデータ：お客様／シッター・単発の予約・空）',
    after.org,
  );
  check(
    /#\/start/.test(hashOf(page)),
    'やり直したあとは選んだ答えの最初の画面（自分のデータ＝登録の案内）',
    hashOf(page),
  );
  // 1世代の控えが残り、データの画面の「直前の状態に戻す」で戻れる
  await page.goto('about:blank');
  await page.goto(`${BASE}#/data`);
  await page.getByTestId('data-last-export').waitFor({ timeout: 30000 });
  check(
    (await page.getByRole('button', { name: /直前の状態に戻す/ }).count()) > 0,
    'やり直す前のデータは1世代の控えに残る（データの画面の「直前の状態に戻す」）',
  );
  await ctx.close();
}

// 最初の2問は 390px で収まる（人が初めて開く画面）
async function firstRunMobile(b) {
  const h = await askingPage(b, { width: 390, height: 844 });
  await h.page.goto(`${BASE}#/`);
  await h.page.getByTestId('first-run').waitFor({ timeout: 30000 });
  const fb = await h.page.locator('[data-testid="first-run"] form').boundingBox();
  const fsw = await h.page.evaluate(() => document.documentElement.scrollWidth);
  check(fb.x >= 0 && fb.x + fb.width <= 390 && fsw <= 390, '390px：最初の2問の画面が横にはみ出さない', { fb, fsw });
  await h.page.screenshot({ path: path.join(OUT_DIR, 'first-run-390.png') });
  await h.ctx.close();
}

// ---- データの画面のファイル選択 ----
async function filePick(b) {
  const { ctx, page } = await newPage(b, { human: false });
  // 選ぶ画面（filechooser）の受け口は先に付けておく。受け口を付けたときにブラウザへ横取りを頼む知らせは待たずに送られるので、
  // 押す直前に waitForEvent を付けるだけでは、横取りが入る前に Space が届いて取りこぼすことがある
  page.on('filechooser', () => {});
  await open(page, '/data', '[data-testid="backup-file"]');
  const counts = await page.evaluate(() => ({
    all: document.querySelectorAll('input[type="file"]').length,
    pick: document.querySelectorAll('.file-pick input[type="file"]').length,
  }));
  check(
    counts.all === 3 && counts.pick === 3,
    'ファイル選択は控え（JSON）・Excel・予約の CSV（ADR-0075）の3つで、どれも同じ部品',
    counts,
  );
  const shape = await page.evaluate(() =>
    [...document.querySelectorAll('.file-pick')].map((el) => {
      const input = el.querySelector('input[type="file"]');
      const r = input.getBoundingClientRect();
      return {
        btn: el.querySelector('label.file-pick-btn')?.textContent.trim(),
        name: el.querySelector('.file-pick-name')?.textContent.trim(),
        input: { w: Math.round(r.width), h: Math.round(r.height) },
        btnBox: (() => {
          const b = el.querySelector('label.file-pick-btn').getBoundingClientRect();
          return { w: Math.round(b.width), h: Math.round(b.height) };
        })(),
        opacity: getComputedStyle(input).opacity,
        display: getComputedStyle(input).display,
        label: (input.getAttribute('aria-labelledby') ?? '')
          .split(' ')
          .map((id) => document.getElementById(id)?.textContent.trim())
          .join(' '),
        desc: document.getElementById(input.getAttribute('aria-describedby'))?.textContent.trim(),
      };
    }),
  );
  check(
    shape.every((s) => s.btn === 'ファイルを選ぶ' && s.name === 'ファイルを選んでいません'),
    '日本語のボタン「ファイルを選ぶ」と未選択の文',
    shape,
  );
  check(
    shape.every(
      (s) => s.input.w === s.btnBox.w && s.input.h === s.btnBox.h && s.opacity === '0' && s.display !== 'none',
    ),
    'ブラウザ標準の input（Choose File）は見えないまま、見た目のボタンと同じ大きさで残す（VoiceOver で触れる）',
    shape.map((x) => [x.input, x.btnBox]),
  );
  check(
    shape[0].label === '読み込む控えのファイル ファイルを選ぶ' && shape[0].desc === 'ファイルを選んでいません',
    '入力欄の名前は「何を読み込むか＋ファイルを選ぶ」、説明は選んだファイルの文',
    shape[0],
  );
  check(/読み込む Excel/.test(shape[1].label), 'Excel の入力欄の名前', shape[1].label);
  check(/読み込む予約の CSV/.test(shape[2].label), '予約の CSV の入力欄の名前', shape[2].label);
  check(
    (await page.getByRole('button', { name: '読み込む控えのファイル ファイルを選ぶ', exact: true }).count()) === 1,
    '読み上げの木で入力欄が名前付きのボタン（「読み込む控えのファイル ファイルを選ぶ」）',
  );
  // キーボード：「ファイルに書き出す」から Tab で入力欄へ・枠が見える・Space で選ぶ画面
  await page.getByRole('button', { name: 'ファイルに書き出す' }).focus();
  await page.keyboard.press('Tab');
  check((await activeTestId(page)) === 'backup-file-input', 'Tab で控えの入力欄に届く');
  const outline = await page
    .locator('[data-testid="backup-file"] label.file-pick-btn')
    .evaluate((el) => getComputedStyle(el).outlineStyle);
  check(outline === 'solid', 'フォーカスしているときはボタンの見た目に枠', outline);
  // Space で選ぶ画面（filechooser）。待ち受けは押す前に始める
  const chooser = page.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null);
  await page.keyboard.press('Space');
  const chosen = await chooser;
  check(chosen !== null, 'Space でファイルを選ぶ画面が開く');
  // 控え（JSON）を選ぶ：確認 → 取り消すでデータはそのまま、文はファイル名
  const json = await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY);
  const before = json;
  await page
    .getByTestId('backup-file-input')
    .setInputFiles({ name: 'ひかえ.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await page.getByTestId('confirm-dialog').waitFor();
  const title = await page.getByTestId('confirm-title').innerText();
  check(title.includes('「ひかえ.json」'), '選ぶと確認（ファイル名入り）', title);
  await page.getByTestId('confirm-cancel').click();
  await settle(page, 400);
  check(
    (await page.getByTestId('backup-file-name').innerText()) === '選んだファイル：ひかえ.json',
    '選んだファイル名を出す',
  );
  check((await page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY)) === before, '取り消すとデータはそのまま');
  // 同じファイルをもう一度選べる（input の値は空に戻す）→ 確定で読み込む
  check((await page.getByTestId('backup-file-input').inputValue()) === '', '選んだあと input の値は空に戻す');
  await page
    .getByTestId('backup-file-input')
    .setInputFiles({ name: 'ひかえ.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await page.getByTestId('confirm-ok').click();
  await page.locator('.toast').filter({ hasText: '読み込みました' }).waitFor({ timeout: 5000 });
  check(true, '同じファイルをもう一度選んで確定すると読み込む');
  // Excel：壊れたファイルは誤りの文（データはそのまま）
  await page
    .getByTestId('excel-file-input')
    .setInputFiles({ name: 'こわれた.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('not a book') });
  await page.locator('.error').filter({ hasText: '読み込めませんでした' }).first().waitFor({ timeout: 10000 });
  check(
    (await page.getByTestId('excel-file-name').innerText()) === '選んだファイル：こわれた.xlsx',
    'Excel：選んだファイル名と誤りの文',
  );
  // 名簿は各一覧の「Excel・CSV」へ案内する（ADR-0068）
  check(
    (await page.locator('[data-testid="excel-file"] .file-pick-caption').innerText()) ===
      '読み込む Excel（全部のデータ）' && (await page.getByTestId('excel-roster-note').getByRole('link').count()) === 2,
    'Excel：全体だけを読み、名簿は一覧へのリンク',
  );
  await page.screenshot({ path: path.join(OUT_DIR, 'data-file-pick.png'), fullPage: true });
  // 390px：横にはみ出さない
  await page.setViewportSize({ width: 390, height: 844 });
  await settle(page, 300);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  const bb = await page.locator('[data-testid="backup-file"] label.file-pick-btn').boundingBox();
  check(sw <= 390 && bb.x >= 0 && bb.x + bb.width <= 390, '390px：ファイル選択が収まる', { sw, bb });
  await ctx.close();
}

// ---- 月の画面の日ごとの一覧 ----
async function monthList(b) {
  const { ctx, page } = await newPage(b, { human: false, width: 390, height: 844 });
  await open(page, `/month?ym=${YM}`, '[data-testid="month-more"]');
  await page.locator('[data-testid="month-list-day"]').first().waitFor({ timeout: 30000 });
  check(
    (await page.getByTestId('month-grid').count()) === 0,
    '390px：はじめは日ごとの一覧（カレンダーの表を出さない）',
  );
  // 今日の行が画面に入る（上の帯・下のタブに隠れない。今月で行き先が無いとき）。「その他 ▾」を押すとボタンへ巻いて
  // 一覧の位置が変わるので、開いた直後に測る
  const inView = async (loc) => {
    const r = await loc.boundingBox();
    const head = await page.locator('.app-header').boundingBox();
    const tb = await page.getByTestId('bottom-tabs').boundingBox();
    return {
      ok: r.y >= head.y + head.height - 1 && r.y + r.height <= tb.y + 1,
      r: r.y,
      head: head.y + head.height,
      tabs: tb.y,
    };
  };
  const today = page.getByTestId('month-list-day').filter({ has: page.locator('.month-today') });
  await settle(page, 400);
  const v1 = await inView(today);
  check(v1.ok, '390px：開くと今日の行が画面に入る（上の帯・下のタブに隠れない）', v1);
  // 見せ方の切り替えは操作の行の「その他 ▾」の中（PRD D402）。今の見せ方に aria-current
  const layoutList = await openMore(page);
  const pressed = await layoutList
    .locator('[data-testid^="month-layout-"]')
    .evaluateAll((els) =>
      els.map((e) => `${e.dataset.testid.replace('month-layout-', '')}:${e.getAttribute('aria-current') === 'true'}`),
    );
  check(pressed.join(',') === 'calendar:false,list:true', '切り替えの aria-current（その他 ▾ の中）', pressed);
  await closeMore(page);
  const rows = page.getByTestId('month-list-day');
  const n = await rows.count();
  const last = new Date(Date.UTC(Number(YM.slice(0, 4)), Number(YM.slice(5, 7)), 0)).getUTCDate();
  check(n === last, `一覧は月の日数（${last}日）の行`, n);
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  const widths = await rows.evaluateAll(
    (els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.left < 0 || r.right > 390).length,
  );
  check(sw <= 390 && widths === 0, '390px：一覧は横にはみ出さない', { sw, widths });
  const sat = await rows.filter({ hasText: '（土）' }).count();
  check(sat >= 4, '390px：土曜の行も見える', sat);
  // 「今日へ」：上へ巻いてから押すと、今日の行へ巻いてフォーカス
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page, 200);
  await page.getByTestId('month-list-today').click();
  // 巻く動き（smooth）は DOM を変えないので、今日の行が画面に入るまで待つ
  await until(async () => (await inView(today)).ok, 5000);
  const v2 = await inView(today);
  const focused = await today.evaluate((el) => document.activeElement === el);
  check(v2.ok && focused, '「今日へ」で今日の行へ巻いてフォーカス', { ...v2, focused });
  // 切り替えは操作の行のボタンにせず「その他 ▾」の中（操作の行は主ボタン1つ＋1つ。PRD D402）
  check((await page.getByTestId('month-layout').count()) === 0, '切り替えのボタンは操作の行に無い');
  // 行の読み上げ：日付・件数・状態
  const label = await today.getAttribute('aria-label');
  check(
    /今日/.test(label) &&
      /(訪問 \d+件|訪問なし)/.test(label) &&
      /(まだ伝えていない|確定済み|未連絡の変更あり|訪問なし)/.test(label),
    '行の読み上げ（日付・今日・件数・状態）',
    label,
  );
  await page.screenshot({ path: path.join(OUT_DIR, 'month-list-390.png') });
  // カレンダーへ切り替え：URL に ?layout=calendar、読み直しても同じ
  await pressTool(page, 'month-layout-calendar', { where: 'more' });
  await page.getByTestId('month-grid').waitFor();
  check(/layout=calendar/.test(hashOf(page)), 'カレンダーへ切り替えると URL に ?layout=calendar', hashOf(page));
  await page.reload();
  await page.getByTestId('month-grid').waitFor({ timeout: 30000 });
  check((await page.getByTestId('month-list').count()) === 0, '読み直してもカレンダーのまま');
  await pressTool(page, 'month-layout-list', { where: 'more' });
  await page.getByTestId('month-list').waitFor();
  check(/layout=list/.test(hashOf(page)), '一覧へ戻すと URL に ?layout=list（押したら幅の既定でも書く）', hashOf(page));
  // 行を押すとその日の訪問の下から出る欄（スマホ。PRD D343）、欄の「この日の日の予定を開く」でその日の日の画面
  const target = await rows.nth(Math.min(n - 1, 20)).getAttribute('data-date');
  await page.locator(`[data-testid="month-list-day"][data-date="${target}"]`).click();
  const sheet = page.getByTestId('month-day-sheet');
  await sheet.waitFor({ timeout: 10000 });
  check(
    (await sheet.getAttribute('data-date')) === target,
    '行を押すとその日の訪問の下から出る欄（日の予定へは移らない）',
    {
      date: await sheet.getAttribute('data-date'),
      hash: hashOf(page),
    },
  );
  await page.getByTestId('month-day-visits-plan').click();
  await page.waitForURL(/#\/plan/);
  const sel = await page.locator('.date-switch select').inputValue();
  check(sel === target, '欄の「この日の日の予定を開く」でその日の「日の予定」', { sel, target });
  // 「休みを追加」：〈スタッフ〉を選んで、勤務日の行を押すと希望休を付け外し。
  // 希望休を入れられる行（data-off="open"）がある〈スタッフ〉を探す。今月に1つも無ければ（月末で残りの日に働く人がいない）翌月で
  const nextYm = (() => {
    const [y, m] = YM.split('-').map(Number);
    return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  })();
  const openRow = page.locator('[data-testid="month-list-day"][data-off="open"]').first();
  let found = false;
  for (const ym of [YM, nextYm]) {
    await open(page, `/month?ym=${ym}`, '[data-testid="month-list"]');
    // 表示の選択は「その他 ▾」の「表示を選ぶ」で開く（PRD D327）
    await pressTool(page, 'month-more-pickers', { where: 'more' });
    await page.getByTestId('month-focus').waitFor();
    const staffOpts = await page
      .locator('[data-testid="month-focus"] option')
      .evaluateAll((els) => els.map((e) => e.value).filter((v) => v.startsWith('staff:')));
    for (const [i, v] of staffOpts.entries()) {
      await page.getByTestId('month-focus').selectOption(v);
      if (i === 0) await page.getByTestId('month-off-toggle').click();
      await page.locator('[data-testid="month-list-day"][data-off]').first().waitFor({ timeout: 10000 });
      if ((await openRow.count()) > 0) {
        found = true;
        break;
      }
    }
    if (found) break;
  }
  check(found, '「休みを追加」：希望休を入れられる行のある〈スタッフ〉がいる（今月に無ければ翌月）');
  await openRow.waitFor({ timeout: 10000 });
  const offDate = await openRow.getAttribute('data-date');
  await openRow.click();
  const row = page.locator(`[data-testid="month-list-day"][data-date="${offDate}"]`);
  await settle(page, 400);
  check(
    (await row.getAttribute('data-off')) === 'requested' && (await row.getAttribute('aria-pressed')) === 'true',
    '「休みを追加」：行を押すと希望休（マスと同じ動き）',
  );
  await row.click();
  await settle(page, 400);
  check((await row.getAttribute('data-off')) === 'open', '「休みを追加」：もう一度押すと外す');
  check(/#\/month/.test(hashOf(page)), '「休みを追加」の間は日の予定へ移らない');
  // 広い画面：はじめカレンダー、?layout=list で一覧
  await page.setViewportSize({ width: 1400, height: 1000 });
  await open(page, `/month?ym=${YM}`, '[data-testid="month-grid"]');
  check((await page.getByTestId('month-list').count()) === 0, '1400px：はじめはカレンダー');
  await open(page, `/month?ym=${YM}&layout=list`, '[data-testid="month-list"]');
  check((await page.getByTestId('month-grid').count()) === 0, '1400px：?layout=list で一覧');
  // 月の印刷の画面は今のまま（カレンダーの表）
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${BASE}#/month/print?ym=${YM}`);
  await page.locator('.mprint').first().waitFor({ timeout: 30000 });
  check(
    (await page.getByTestId('month-list').count()) === 0 && (await page.locator('.mprint table').count()) > 0,
    '月の印刷の画面は今のまま（一覧にしない）',
  );
  await open(page, `/month?ym=${YM}`, '[data-testid="month-more"]');
  await page.emulateMedia({ media: 'print' });
  check(!(await visible(page.getByTestId('month-more'))), '印刷では切り替え（その他 ▾）を出さない');
  await page.emulateMedia({ media: 'screen' });
  await ctx.close();
}

// ---- データを守る（PRD D227。ADR-0032）----
const PREV_KEY = 'vrdemo:data:prev';
const BACKUP_LAST_KEY = 'vrdemo:backup:last';
/** 日付を n か月ずらした月の d 日（YYYY-MM-DD） */
function monthsAgo(n, d) {
  const [y, m] = TODAY.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 - n, d));
  return t.toISOString().slice(0, 10);
}
/** 伝えた内容（形だけ。古い日付の片づけの確かめ用） */
const fakeSnap = (date) => ({ date, at: Date.parse(`${date}T09:00:00+09:00`), visits: [] });

/** 同じタブで localStorage のデータを書き換えて読み直す（storage イベントは出ない） */
async function writeData(page, fn, arg) {
  await page.evaluate(
    ({ k, src, a }) => {
      const d = JSON.parse(localStorage.getItem(k));
      // e2e の中だけ：関数の本文を文字で渡して作る
      const next = new Function(`return (${src})`)()(d, a);
      localStorage.setItem(k, JSON.stringify(next));
    },
    { k: STORAGE_KEY, src: fn.toString(), a: arg },
  );
  await page.reload();
}

async function dataProtect(b) {
  const { ctx, page } = await newPage(b, { human: false });
  await open(page, '/data', '[data-testid="data-last-export"]');
  await settle(page, 600);
  // 控えはまだ無い・最後に書き出した日もまだ
  check((await page.getByTestId('data-prev-card').count()) === 0, '控えが無いうちは「直前の状態に戻す」を出さない');
  check(
    (await page.getByTestId('data-last-export').innerText()).includes('まだ書き出していません'),
    '最後に書き出した日：まだ書き出していません',
  );
  // いまのデータに印（乱数の種）を付けてから、最初の設定をやり直す（デモで試す）
  await writeData(page, (d) => ({ ...d, seed: 424242 }));
  await page.getByTestId('data-last-export').waitFor();
  await settle(page, 400);
  await page.getByTestId('restart-first-run-button').click();
  await page.getByTestId('confirm-dialog').waitFor();
  const body = await page.getByTestId('confirm-body').innerText();
  check(
    /元に戻すときは、データの画面の［直前の状態に戻す］を押します/.test(body) && /直前の状態に戻す/.test(body),
    '最初の設定をやり直す：確認の本文に控えの文',
    body,
  );
  // 取り消すと控えは前の世代のまま（無い）
  await page.getByTestId('confirm-cancel').click();
  await settle(page, 300);
  check((await page.getByTestId('data-prev-card').count()) === 0, '取り消すと控えは残らない（前の世代に戻す）');
  check((await stored(page)).seed === 424242, '取り消すとデータはそのまま');
  await page.getByTestId('restart-first-run-button').click();
  await page.getByTestId('confirm-ok').click();
  await page.getByTestId('first-run').waitFor({ timeout: 30000 });
  await page.getByTestId('first-run-start-demo').check();
  await backupIfAsked(page);
  await page.getByTestId('first-run-submit').click();
  await page.waitForURL(/#\/month/);
  await settle(page, 800);
  check((await stored(page)).seed !== 424242, 'デモで作り直した（印が消えた）');
  // 戻るで最初の設定（データの画面の項目）→「閉じる」で印を外す → 別の画面へ移ってから戻っても2問は出ない（PRD D381・D438）
  await page.getByTestId('history-back').click();
  await page.getByTestId('first-run').waitFor({ timeout: 30000 });
  await page.getByTestId('first-run-cancel').click();
  await page.getByTestId('restart-first-run-button').waitFor({ timeout: 30000 });
  await page.goto(`${BASE}#/week`);
  await page.locator('.app-main h1').first().waitFor({ timeout: 30000 });
  await page.goBack();
  await page.getByTestId('restart-first-run-button').waitFor({ timeout: 30000 });
  await settle(page, 500);
  check(
    (await page.getByTestId('first-run').count()) === 0,
    '最初の設定を「閉じる」と、あとでその画面へ戻っても2問は出ない',
  );
  await page.goto(`${BASE}#/data`);
  await page.getByTestId('data-prev-text').waitFor({ timeout: 30000 });
  const prevText = await page.getByTestId('data-prev-text').innerText();
  check(
    /^\d{1,2}\/\d{1,2} \d{2}:\d{2} の『最初の設定をやり直す』の前の状態に戻せます$/.test(prevText),
    '「直前の状態に戻す」の欄の文',
    prevText,
  );
  check(await page.evaluate((k) => localStorage.getItem(k) !== null, PREV_KEY), '控えは別のキー（vrdemo:data:prev）');
  await page.getByTestId('data-prev-restore').click();
  await page.getByTestId('confirm-dialog').waitFor();
  check(/前の状態に戻せます/.test(await page.getByTestId('confirm-body').innerText()), '直前の状態に戻す：確認つき');
  await page.getByTestId('confirm-ok').click();
  await page.locator('.toast').filter({ hasText: '直前の状態に戻しました' }).waitFor();
  await settle(page, 500);
  check((await stored(page)).seed === 424242, '直前の状態に戻すと、作り直す前のデータになる');
  check(
    /『直前の状態に戻す』の前の状態に戻せます/.test(await page.getByTestId('data-prev-text').innerText()),
    '戻したあとは、戻す前のデータが控えに残る（もう一度戻せる）',
  );
  // 書き出すと「最後に書き出した日」が今日になる
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'ファイルに書き出す' }).click();
  const file = await dl;
  check(/\.json$/.test(file.suggestedFilename()), '控えを書き出す（download）', file.suggestedFilename());
  await settle(page, 300);
  const last = await page.getByTestId('data-last-export').innerText();
  const md = `${Number(TODAY.slice(5, 7))}/${Number(TODAY.slice(8, 10))}`;
  check(last.includes(`${md}（今日）`), '書き出すと最後に書き出した日が今日', last);
  check(
    (await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), BACKUP_LAST_KEY))?.date === TODAY,
    '最後に書き出した日は別のキー（vrdemo:backup:last）',
  );
  await page.reload();
  await page.getByTestId('data-last-export').waitFor();
  check(
    (await page.getByTestId('data-last-export').innerText()).includes('（今日）'),
    '読み直しても最後に書き出した日が残る',
  );
  // 古い訪問の記録を片づける：既定は3か月前の月より前。古い確定した内容だけ消え、新しいものは残る
  const old1 = monthsAgo(5, 10);
  const old2 = monthsAgo(4, 3);
  const recent = monthsAgo(1, 12);
  await writeData(
    page,
    (d, a) => ({
      ...d,
      snapshots: { ...d.snapshots, [a.old1]: a.s1, [a.old2]: a.s2, [a.recent]: a.s3 },
    }),
    { old1, old2, recent, s1: fakeSnap(old1), s2: fakeSnap(old2), s3: fakeSnap(recent) },
  );
  await page.getByTestId('data-tidy-card').waitFor();
  await settle(page, 400);
  const sel = await page.getByTestId('data-tidy-month').inputValue();
  check(sel === monthsAgo(3, 1).slice(0, 7), '片づけ：既定は3か月前の月', sel);
  const pv = await page.getByTestId('data-tidy-preview').innerText();
  check(/2日分の訪問 0件・確定した内容 2日分/.test(pv), '片づけ：件数と空く見込み', pv);
  await page.getByTestId('data-tidy-run').click();
  await page.getByTestId('confirm-dialog').waitFor();
  check(/確定した内容 2日分を消します/.test(await page.getByTestId('confirm-body').innerText()), '片づけ：確認つき');
  await page.getByTestId('confirm-ok').click();
  await page.locator('.toast').filter({ hasText: '訪問の記録を消しました' }).waitFor();
  await settle(page, 600);
  const after = await stored(page);
  check(
    !after.snapshots[old1] && !after.snapshots[old2],
    '片づけ：選んだ月より前の確定した内容が消える',
    Object.keys(after.snapshots),
  );
  check(!!after.snapshots[recent], '片づけ：新しい確定した内容は残る');
  check(after.seed === 424242, '片づけ：ほかのデータはそのまま');
  check(await page.getByTestId('data-tidy-run').isDisabled(), '片づけ：消せるものが無ければ押せない');
  await page.screenshot({ path: path.join(OUT_DIR, 'data-protect.png'), fullPage: true });
  // 別のタブで変わったら知らせる
  const other = await ctx.newPage();
  await other.clock.setFixedTime(NOW);
  await other.goto(`${BASE}#/data`);
  await other.locator('h1').waitFor();
  await other.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k));
    localStorage.setItem(k, JSON.stringify({ ...d, seed: 515151 }));
  }, STORAGE_KEY);
  await page.locator('.toast').filter({ hasText: '別のタブで変わったので読み直しました' }).waitFor({ timeout: 5000 });
  check(true, '別のタブで変わると「別のタブで変わったので読み直しました」');
  await other.close();
  await ctx.close();
}

async function brokenData(b) {
  // 保存していたデータが壊れている：起動時に知らせと「読めなかったデータを書き出す」
  const ctx = await b.newContext({ viewport: { width: 1400, height: 1000 } });
  await skipTour(ctx);
  await ctx.addInitScript((k) => {
    if (sessionStorage.getItem('e2e-broken')) return;
    sessionStorage.setItem('e2e-broken', '1');
    localStorage.setItem(k, '{こわれた');
  }, STORAGE_KEY);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  page.on('pageerror', (e) => {
    errors.push(String(e));
    console.log('ERR', String(e));
  });
  await page.goto(`${BASE}#/home`);
  const notice = page.getByTestId('data-broken-notice');
  await notice.waitFor({ timeout: 30000 });
  check(
    /保存していたデータを読めなかったため、初期データで開きました/.test(await notice.innerText()),
    '壊れたデータ：起動時に知らせる',
  );
  await page.emulateMedia({ media: 'print' });
  check(!(await notice.isVisible()), '印刷では知らせを出さない');
  await page.emulateMedia({ media: 'screen' });
  const dl = page.waitForEvent('download');
  await page.getByTestId('data-broken-download').click();
  const file = await dl;
  const text = fs.readFileSync(await file.path(), 'utf8');
  check(text === '{こわれた', '「読めなかったデータを書き出す」は元の文字のまま', text);
  await page.screenshot({ path: path.join(OUT_DIR, 'data-broken.png') });
  await page.getByTestId('data-broken-close').click();
  await settle(page, 300);
  check((await notice.count()) === 0, '閉じると消える');
  check(await page.evaluate(() => document.activeElement?.tagName === 'H1'), '閉じるとフォーカスは画面の見出し');
  // 退避できたので初期データを書いた：読み直しても知らせは出ない（1回だけ）。元の文字は退避先に残る
  await page.reload();
  await page.locator('h1').waitFor();
  await settle(page, 500);
  check((await notice.count()) === 0, '退避して初期データを書いたので、読み直すと知らせは出ない（1回だけ）');
  check(
    (await page.evaluate(() => localStorage.getItem('vrdemo:data:broken'))) === '{こわれた',
    '元の文字は vrdemo:data:broken に残る',
  );
  await ctx.close();
}

async function backupRemind(b) {
  // 確定した日があり、2週間以上書き出していなければ起動時に1回トースト（1日1回）
  const { ctx, page } = await newPage(b, { human: false });
  await open(page, '/data', 'h1');
  // 今日の訪問（保存した訪問は空なので、計算した繰り返しの回）
  const first = visitsIn(
    await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), STORAGE_KEY),
    TODAY,
    TODAY,
  ).find((x) => !x.cancelled);
  await page.evaluate(
    ({ k, last, today, v }) => {
      const d = JSON.parse(localStorage.getItem(k));
      d.snapshots = {
        ...d.snapshots,
        [today]: {
          date: today,
          at: 1,
          visits: [{ id: v.id, clientId: v.clientId, staffId: d.staff[0].id, start: null }],
        },
      };
      localStorage.setItem(k, JSON.stringify(d));
      localStorage.setItem(last, JSON.stringify({ date: '2026-01-01', kind: 'json' }));
      localStorage.removeItem('vrdemo:backup:reminded');
    },
    { k: STORAGE_KEY, last: BACKUP_LAST_KEY, today: TODAY, v: first },
  );
  await page.reload();
  await page
    .locator('.toast')
    .filter({ hasText: '控え（バックアップ）を2週間以上書き出していません' })
    .waitFor({ timeout: 5000 });
  check(true, '控えの知らせ：確定した日があり2週間以上書き出していなければトースト');
  await page.reload();
  await page.locator('h1').waitFor();
  await settle(page, 800);
  check(
    (await page.locator('.toast').filter({ hasText: '控え（バックアップ）' }).count()) === 0,
    '控えの知らせ：1日1回まで',
  );
  await ctx.close();
}

// デモの更新の知らせ（PRD D437。ADR-0102）：2問に答えたあと、見た更新の印を古くして開き直すと、
// 「デモを更新しました」・変わったところ・問1の上に「今のデータを使い続ける」（選んでおく・問2は出さない・主ボタン「開く」）。
// 開くとデータはそのまま・もう出ない。印を古くしてデモを選ぶと、問2と注意が出て、答えると作り直し控えが残る
const SEEN_RELEASE_KEY = 'vrdemo:release:seen';
async function releaseNotice(b) {
  const { ctx, page } = await askingPage(b);
  await page.goto(`${BASE}#/`);
  await page.getByTestId('first-run').waitFor({ timeout: 30000 });
  await page.getByTestId('first-run-start-own').check();
  await page.getByTestId('first-run-submit').click();
  await answered(page);
  const seen = await page.evaluate((k) => localStorage.getItem(k), SEEN_RELEASE_KEY);
  check(!!seen, '2問に答えたら今の版を見たことにする', seen);
  // 目印のデータ（事業所名）を入れて、印を古くする
  await page.evaluate(
    ([k, sk]) => {
      const d = JSON.parse(localStorage.getItem(k));
      d.org.name = '更新前の事業所';
      localStorage.setItem(k, JSON.stringify(d));
      localStorage.setItem(sk, '2000-01-01');
    },
    [STORAGE_KEY, SEEN_RELEASE_KEY],
  );
  await page.goto('about:blank');
  await page.goto(`${BASE}#/data`);
  const gate = page.getByTestId('first-run');
  await gate.waitFor({ timeout: 30000 });
  check((await gate.locator('h1').innerText()) === 'デモを更新しました', '更新：見出し「デモを更新しました」');
  check(await visible(page.getByTestId('first-run-release')), '更新：変わったところを出す');
  check(
    !(await page.getByTestId('first-run-release').evaluate((e) => e.open)),
    '更新：変わったところは畳んで出す（場所を取らない）',
  );
  check(await page.getByTestId('first-run-start-keep').isChecked(), '更新：「今のデータを使い続ける」を選んでおく');
  const radios = await page
    .locator('[data-testid="first-run-start"] input[type="radio"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  check(radios[0] === 'first-run-start-keep', '更新：問1のいちばん上が「今のデータを使い続ける」', radios);
  check((await page.getByTestId('first-run-use').count()) === 0, '更新：今のデータのあいだは問2を出さない');
  check((await page.getByTestId('first-run-cancel').count()) === 0, '更新：「閉じる」は出さない');
  check((await page.getByTestId('first-run-submit').innerText()).trim() === '開く', '更新：主ボタンは「開く」');
  await page.getByTestId('first-run-start-demo').check();
  check(await visible(page.getByTestId('first-run-use')), '更新：デモを選ぶと問2を出す');
  check(await visible(page.getByTestId('first-run-warn')), '更新：デモを選ぶと「いまのデータは消えます」');
  check(
    (await visible(page.getByTestId('first-run-backup'))) && (await page.getByTestId('first-run-submit').isDisabled()),
    '更新：デモを選ぶと、控えを書き出すまで「はじめる」を押せない',
  );
  await page.getByTestId('first-run-start-keep').check();
  check(
    (await page.getByTestId('first-run-backup').count()) === 0 &&
      (await page.getByTestId('first-run-submit').isEnabled()),
    '更新：今のデータを使い続けるなら控えを求めない',
  );
  await page.getByTestId('first-run-submit').click();
  await answered(page);
  check(/#\/data/.test(hashOf(page)), '更新：「開く」で今の画面のまま', hashOf(page));
  check((await stored2(page))?.org?.name === '更新前の事業所', '更新：今のデータを使い続ける＝データはそのまま');
  await page.reload();
  await page.locator('.app-main h1').first().waitFor({ timeout: 30000 });
  check((await page.getByTestId('first-run').count()) === 0, '更新：見たあとは出さない');
  // もう一度古くして、デモで始め直す
  await page.evaluate((sk) => localStorage.setItem(sk, '2000-01-01'), SEEN_RELEASE_KEY);
  await page.reload();
  await gate.waitFor({ timeout: 30000 });
  await page.getByTestId('first-run-start-demo').check();
  await backupIfAsked(page);
  await page.getByTestId('first-run-submit').click();
  await answered(page);
  await waitStartArranged(page);
  check((await stored2(page))?.org?.name !== '更新前の事業所', '更新：デモを選ぶとデータを作り直す');
  // 作り直す前のデータは更新前の控え（開いたときに残した。別のキー）にある。同じデータなので1世代の控えには重ねない（ADR-0127）
  await open(page, '/data', '[data-testid="data-release-prev-card"]');
  check(await visible(page.getByTestId('data-release-prev-card')), '更新：作り直す前のデータは更新前の控えに残る');
  check((await page.getByTestId('data-prev-card').count()) === 0, '更新：同じデータを1世代の控えに重ねない');
  await ctx.close();
}

let b = null;
const steps = [
  [
    '準備',
    async () => {
      b = await launch();
    },
  ],
  ...[
    ['first-run', firstRun],
    ['first-run-one-off', firstRunOneOff],
    ['first-run-uses', firstRunUses],
    ['first-run-own', firstRunOwn],
    ['first-run-restart', firstRunRestart],
    ['first-run-mobile', firstRunMobile],
    ['release-notice', releaseNotice],
    ['file-pick', filePick],
    ['month-list', monthList],
    ['data-protect', dataProtect],
    ['broken-data', brokenData],
    ['backup-remind', backupRemind],
  ].map(([name, fn]) => [name, guard(() => fn(b), { label: name })]),
  ['後始末', () => check(native.length === 0, 'ブラウザのダイアログを出さない', native)],
];

module.exports = { steps };
if (require.main === module) runSteps(steps);
