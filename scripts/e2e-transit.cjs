// 移動の診断（PRD D453。ADR-0117）を本物のブラウザで確かめる：
// メニューの「移動の診断」から開く。京都市のデモデータは市営バス・地下鉄の表を持つ（ADR-0134）が、数字を決めて確かめるため、
// デモの地点からテスト用の表（所要は距離から作る・1人目の〈利用者さん〉は公共交通で行けない）に入れ替える。
// 数字の札4つ（公共交通で行き来できない組の割合・公共交通が車（駐車込み）より速い組・時刻表の所要 ÷ 直線距離の見積もり・公共交通ではほぼ行けない訪問先）・
// 車が要る訪問（PRD D499。今の担当表の区間の ◎△× の割合と地区ごとの内訳）・地図の凡例・地区ごとの表・〈利用者さん〉と〈スタッフ〉の自宅の表・出典（公共交通オープンデータセンターの利用者への通知）が出る。
// ［要約をコピー］の文に〈利用者さん〉の名前が入らない。［CSV を書き出す］で地区ごとの CSV（名前を含まない）を保存する。
// 表を消すと、管理者設定へのボタンだけの空の画面になる。390px で横にはみ出さない。
// 駐車許可の申請の下ごしらえ（PRD D456）：表を消しても出る。車で回る訪問を〈スタッフ〉×管轄の警察署（京都市の区 → 〈区〉警察署）で数え、
// 表が無いときは公共交通で行けない区間の車を数えていないと知らせる。Excel に控えのシートと警察署ごとの一覧表（別紙の形・名前なし）。期間の誤りで書き出せない。
//
// 使い方：npm run build && npx vite preview --port 4183 のあとで node scripts/e2e-transit.cjs
// 環境変数は scripts/lib/env.cjs（PLAYWRIGHT・CHROMIUM・BASE・OUT_DIR・FAKE_NOW）
const fs = require('node:fs');
const path = require('node:path');
const { OUT_DIR, STORAGE_KEY, check, runSteps, settle, stored } = require('./lib/env.cjs');
const { openContext, pagePerStep } = require('./lib/steps.cjs');
const { goTo } = require('./lib/ui.cjs');

/**
 * テスト用の公共交通の所要の表を入れて読み直す：地点は利用中の〈スタッフ〉の自宅と終了でない〈利用者さん〉の場所（小数5桁）。
 * 所要は 直線距離 × 1.3 ÷ 15km/h ＋ 待ち 10分、1人目の〈利用者さん〉の地点はどことも公共交通で行けない。フィードは公共交通オープンデータセンター
 */
async function injectTable(page) {
  await page.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k));
    const r5 = (x) => Number(x.toFixed(5));
    const pts = [];
    const add = (p) => {
      if (p.lat === null || p.lng === null) return;
      const q = { lat: r5(p.lat), lng: r5(p.lng) };
      if (!pts.some((x) => x.lat === q.lat && x.lng === q.lng)) pts.push(q);
    };
    for (const s of d.staff) add(s.home);
    const clients = d.clients.filter((c) => c.stage !== 'ended' && c.place.travelMinutes === undefined);
    for (const c of clients) add(c.place);
    const first = clients[0].place;
    const no = pts.findIndex((p) => p.lat === r5(first.lat) && p.lng === r5(first.lng));
    const dist = (a, b) => {
      const R = 6371000;
      const t = (x) => (x * Math.PI) / 180;
      const h =
        Math.sin(t(b.lat - a.lat) / 2) ** 2 +
        Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(t(b.lng - a.lng) / 2) ** 2;
      return 2 * R * Math.asin(Math.sqrt(h));
    };
    const marks = (js) => {
      if (js.length === 0) return '';
      const bytes = new Uint8Array(Math.ceil(pts.length / 8));
      for (const j of js) bytes[j >> 3] |= 1 << (j & 7);
      return btoa(String.fromCharCode(...bytes));
    };
    const near = [];
    const seconds = [];
    const unreachable = [];
    pts.forEach((a, i) => {
      const others = pts.map((_, j) => j).filter((j) => j !== i && j !== no && i !== no);
      others.sort((x, y) => dist(a, pts[x]) - dist(a, pts[y]));
      const keep = others.slice(0, 50);
      near.push(keep);
      seconds.push(keep.map((j) => Math.round(((dist(a, pts[j]) * 1.3) / 15000) * 3600 + 600)));
      unreachable.push(marks(i === no ? pts.map((_, j) => j).filter((j) => j !== i) : [no]));
    });
    d.transit = {
      at: 0,
      date: '2026-11-18',
      from: '09:00',
      to: '17:00',
      feeds: [
        {
          orgId: 'KyotoMunicipalTransportation',
          feedId: 'Kyoto_City_Bus_GTFS',
          orgName: '京都市交通局',
          feedName: '京都市営バス',
          license: '公共交通オープンデータ基本ライセンス',
          source: 'odpt',
        },
      ],
      points: pts,
      near,
      seconds,
      unreachable,
    };
    localStorage.setItem(k, JSON.stringify(d));
  }, STORAGE_KEY);
  await page.reload();
}

/** 公共交通の所要の表を消して読み直す（デモデータは表を持つので、表が無いときの画面はこれで作る） */
async function dropTable(page) {
  await page.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k));
    delete d.transit;
    localStorage.setItem(k, JSON.stringify(d));
  }, STORAGE_KEY);
  await page.reload();
}

const open = (page, hash) =>
  goTo(page, hash, { ready: '[data-testid="transit-page"]', timeout: 30000, h1: false, settleMs: 400 });

// ---- メニューから開く・数字・表・出典 ----
async function view(page) {
  await goTo(page, '/month', { ready: '.app-main h1', timeout: 30000, h1: false, settleMs: 300 });
  await injectTable(page);
  await page.locator('.app-main h1').waitFor({ timeout: 30000 });
  await page.locator('.side-nav').getByText('移動の診断', { exact: true }).click();
  await page.getByTestId('transit-page').waitFor({ timeout: 30000 });
  check(/#\/transit/.test(page.url()), 'メニューの「移動の診断」で #/transit へ', page.url());
  const tiles = await page.getByTestId('transit-tiles').innerText();
  check(/公共交通で行き来できない組/.test(tiles) && /\d+%/.test(tiles), '札：公共交通で行き来できない組の割合', tiles);
  check(/約[\d.]+倍/.test(tiles), '札：時刻表の所要 ÷ 直線距離の見積もり', tiles);
  check(
    /公共交通が車より速い組/.test(tiles) && /駐車・玄関まで 12 分を含む/.test(tiles),
    '札：公共交通が車（駐車込み）より速い組（デモは駐車 12分）',
    tiles,
  );
  check(/\d+ \/ \d+/.test(tiles), '札：公共交通ではほぼ行けない訪問先の数', tiles);
  // 車が要る訪問（PRD D499）：今の担当表の区間を ◎△× に分けた数と割合・地区ごとの内訳・注記。全員車の合計は出さない
  const need = page.getByTestId('car-need');
  const levels = [];
  for (const l of ['bus', 'slow', 'none']) levels.push(await page.getByTestId(`car-need-${l}`).innerText());
  check(
    levels.every((t) => /\d+%/.test(t) && /\d+ 区間/.test(t)) && /◎/.test(levels[0]) && /×/.test(levels[2]),
    '車が要る訪問：◎△× の割合と区間の数',
    levels.join(' / '),
  );
  check(
    (await need.locator('[data-testid="car-need-areas"] tbody tr').count()) > 0,
    '車が要る訪問：地区ごとの内訳に行がある',
  );
  const needText = await need.innerText();
  check(
    /駐車許可を申請する・車で回る候補/.test(needText) && /比べの基準として使うだけ/.test(needText),
    '車が要る訪問：説明と、車は比べの基準だけの注記',
  );
  check(!/全員車/.test(needText), '車が要る訪問：全員車の合計の見せ方をしない');
  check(
    (await page.getByTestId('transit-bands').count()) === 0,
    '時間帯ごとの所要の無い表では時間帯ごとの公共交通を出さない',
  );
  const legend = await page.locator('.transit-legend').innerText();
  check(
    /公共交通で行きやすい/.test(legend) && /公共交通ではほぼ行けない/.test(legend),
    '凡例：段の名前を文字で出す',
    legend,
  );
  const areaRows = await page.locator('[data-testid="transit-areas"] tbody tr').count();
  check(areaRows > 0, '地区ごとの表に行がある', areaRows);
  const clientRows = await page.locator('[data-testid="transit-client-table"] tbody tr').count();
  const d = await stored(page);
  check(
    clientRows === d.clients.filter((c) => c.stage !== 'ended').length,
    '〈利用者さん〉の表は終了でない人の数',
    clientRows,
  );
  const first = await page.locator('[data-testid="transit-client-table"] tbody tr').first().innerText();
  check(/公共交通ではほぼ行けない/.test(first), '〈利用者さん〉の表は届きにくい順', first);
  check((await page.locator('[data-testid="transit-staff-table"] tbody tr').count()) > 0, '〈スタッフ〉の自宅の表');
  const src = await page.getByTestId('transit-source').innerText();
  check(
    /公共交通オープンデータセンター/.test(src) && /京都市営バス/.test(src),
    '出典（取り寄せ先と使った時刻表）',
    src,
  );
  const notice = await page.getByTestId('transit-odpt-notice').innerText();
  check(
    /保証されません/.test(notice) && /直接問い合わせないでください/.test(notice),
    '公共交通オープンデータセンターの利用者への通知',
    notice,
  );
  await page.screenshot({ path: path.join(OUT_DIR, 'transit-1280.png'), fullPage: true });
}

// ---- 時間帯ごとの公共交通（PRD D500）：デモの表（京都市営バス・地下鉄）は朝・日中・夕の所要を持つ ----
async function bands(page) {
  await open(page, '/transit');
  const card = page.getByTestId('transit-bands');
  await card.waitFor({ timeout: 30000 });
  const main = await card.getByTestId('transit-band-main').innerText();
  check(
    /担当表の計算/.test(main) && /09:00〜17:00/.test(main) && /\d+%/.test(main),
    '時間帯ごと：担当表の計算の行',
    main,
  );
  const rows = await card.getByTestId('transit-band').allInnerTexts();
  check(
    rows.length === 3 &&
      /朝/.test(rows[0]) &&
      /日中/.test(rows[1]) &&
      /夕/.test(rows[2]) &&
      rows.every((r) => /約[\d.]+倍/.test(r)),
    '時間帯ごと：朝・日中・夕の行と比',
    rows,
  );
}

// ---- 要約のコピー・CSV：名前を含めない ----
async function share(page) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, '/transit');
  await injectTable(page);
  await page.getByTestId('transit-copy').waitFor({ timeout: 30000 });
  await page.getByTestId('transit-copy').click();
  await settle(page, 300);
  const text = await page.evaluate(() => navigator.clipboard.readText());
  const d = await stored(page);
  check(/訪問のための移動の診断/.test(text) && /は公共交通で行き来できません/.test(text), '要約をコピーした', text);
  check(
    d.clients.every((c) => !text.includes(c.displayName)) && d.staff.every((s) => !text.includes(s.name)),
    '要約に名前を入れない',
  );
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('transit-csv').click()]);
  const file = path.join(OUT_DIR, download.suggestedFilename());
  await download.saveAs(file);
  const csv = fs.readFileSync(file, 'utf8');
  check(/^﻿?地区,訪問先の数/.test(csv), 'CSV の見出し', csv.slice(0, 80));
  check(
    d.clients.every((c) => !csv.includes(c.displayName)),
    'CSV に名前を入れない',
  );
}

// ---- 表が無ければ空の画面 ----
async function empty(page) {
  await open(page, '/transit');
  await dropTable(page);
  await page.getByTestId('transit-empty').waitFor({ timeout: 30000 });
  check((await page.getByTestId('transit-tiles').count()) === 0, '表が無ければ数字を出さない');
  check((await page.getByTestId('car-need').count()) === 0, '表が無ければ車が要る訪問の札も出さない');
  await page.getByTestId('transit-empty').getByRole('link', { name: '管理者設定を開く' }).click();
  await page.getByTestId('transit-settings').waitFor({ timeout: 30000 });
  check(/#\/settings/.test(page.url()), '空の画面から管理者設定の時刻表のカードへ', page.url());
}

// ---- 駐車許可の申請の下ごしらえ ----
async function permit(page) {
  await open(page, '/transit');
  await dropTable(page);
  const card = page.getByTestId('permit-card');
  await card.waitFor({ timeout: 30000 });
  check((await page.getByTestId('transit-empty').count()) === 1, '表が無い画面にもカードが出る');
  const rows = await page.locator('[data-testid="permit-table"] tbody tr').allInnerTexts();
  check(rows.length > 0 && rows.every((r) => /警察署/.test(r)), '車で回る訪問を警察署ごとに数える', rows);
  check(
    rows.some((r) => /(中京|上京|下京|左京|北|東山)警察署/.test(r)),
    '京都市の区から警察署を決める',
    rows,
  );
  check(
    (await page.getByTestId('permit-no-table').count()) === 1,
    '表が無いとき、公共交通で行けない区間の車は数えていないと知らせる',
  );
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('permit-download').click()]);
  const file = path.join(OUT_DIR, download.suggestedFilename());
  await download.saveAs(file);
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const names = wb.worksheets.map((w) => w.name);
  check(
    names[0] === '申請の控え' && names.length > 1 && names.slice(1).every((n) => /警察署/.test(n)),
    'Excel：控えと警察署ごとの一覧表',
    names,
  );
  const list = wb.worksheets[1];
  const d = await stored(page);
  const cells = [];
  list.eachRow((r) => r.eachCell((c) => cells.push(String(c.value))));
  check(
    list.getCell('B3').value === '一覧表（許可を受けようとする場所）' &&
      /付近道路$/.test(String(list.getCell('C5').value)),
    'Excel：一覧表は府警の別紙の形',
    cells.slice(0, 4),
  );
  check(
    d.clients.every((c) => !cells.includes(c.displayName)),
    'Excel：提出する一覧表に名前を入れない',
  );
  await page.getByTestId('permit-to').fill('2026-01-01');
  check(
    (await card.getByRole('alert').innerText()).includes('終わりは始め以降') &&
      (await page.getByTestId('permit-download').isDisabled()),
    '期間の誤りでは書き出せない',
  );
}

// ---- 390px ----
async function narrow(page) {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, '/transit');
  await injectTable(page);
  await page.getByTestId('transit-tiles').waitFor({ timeout: 30000 });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(over <= 0, '390px：横にはみ出さない', over);
  await page.screenshot({ path: path.join(OUT_DIR, 'transit-390.png'), fullPage: true });
}

const steps = pagePerStep({
  open: (browser) => openContext(browser, { viewport: { width: 1280, height: 900 } }),
  steps: [view, bands, share, empty, permit, narrow],
  label: (name) => `${name}：途中で止まった`,
});

module.exports = { steps };
if (require.main === module) runSteps(steps);
